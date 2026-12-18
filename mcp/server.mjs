// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {readFile} from 'node:fs/promises'
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {commands,pairInput,state} from '../src/automation/protocol.js'
import {createBridge} from './bridge.mjs'

const bridge=createBridge(process.argv[2])
const guide=await readFile(new URL('./SKILL.md',import.meta.url),'utf8')
const server=new McpServer({name:'atelier',version:'0.1.0'},{instructions:guide})
server.registerResource('guide','atelier://guide',{mimeType:'text/markdown'},async uri=>({
  contents:[{uri:uri.href,mimeType:'text/markdown',text:guide}]
}))
server.registerPrompt('atelier',{description:'How to work with a paired editor'},()=>({
  messages:[{role:'user',content:{type:'text',text:guide}}]
}))

function register(name,config,run){
  server.registerTool(name,config,async(input,{signal,_meta,sendNotification})=>{
    if(process.env.ANIME_ATELIER_MCP_DEBUG==='1')console.error('[atelier]',name)
    try{
      const progressToken=_meta?.progressToken
      let progress=0
      const notify=message=>{
        if(progressToken!==undefined&&!signal.aborted)
          sendNotification({method:'notifications/progress',params:{progressToken,progress:++progress,message}}).catch(()=>{})
      }
      const {image,...result}=await run(input,signal,notify)
      const content=[{type:'text',text:JSON.stringify(result)}]
      if(image)content.push({type:'image',...image})
      return {content,structuredContent:result}
    }catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
  })
}
register('atelier_pair',{description:'Pair this MCP client with one enabled Anime Atelier tab using its short-lived code.',inputSchema:pairInput},
  async({code,port},signal)=>{await bridge.pair(code,signal,port);return {connected:true}})
for(const [name,{description,inputSchema,outputSchema=state,readOnly=false}] of Object.entries(commands)){
  // Return PNG bytes once as native MCP image content, separate from metadata.
  const schema=name==='atelier_capture'?outputSchema.omit({image:true}):outputSchema
  const annotations={readOnlyHint:readOnly,destructiveHint:name==='atelier_save_project',openWorldHint:false}
  register(name,{description,inputSchema,outputSchema:schema,annotations},
    (args,signal,notify)=>bridge.call(name,args,signal,notify))
}
process.stdin.once('end',()=>bridge.close())
server.server.onclose=()=>bridge.close()
await server.connect(new StdioServerTransport())
