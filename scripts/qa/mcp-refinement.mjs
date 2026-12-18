// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Run against the local development editor with a verified character pack.
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

const url=new URL('?qa=1&preset=asian&motion=off',process.env.ANIME_ATELIER_URL||'http://127.0.0.1:5848/editor')
assert(['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Use a loopback development editor')
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const client=new Client({name:'refinement-qa',version:'1.0.0'})
const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'})
const call=(name,args={})=>client.callTool({name:'atelier_'+name,arguments:args})
async function run(name,args){
  const reply=await call(name,args)
  assert(!reply.isError,reply.content[0].text)
  return reply.structuredContent
}
const camera=()=>page.evaluate(()=>atelier.view.save())
const ids=['face.jawWidth','expression.smile']
const values=async()=> (await run('list_controls',{ids})).controls.map(c=>c.value)
const options={angle:'triptych',focus:'head',width:961,height:320}
async function capture(){
  const reply=await call('capture',options)
  assert(!reply.isError,reply.content[0].text)
  const image=reply.content.find(c=>c.type==='image')
  assert.equal(image.mimeType,'image/png')
  const bytes=Buffer.from(image.data,'base64')
  assert.equal(bytes.readUInt32BE(16),options.width)
  assert.equal(bytes.readUInt32BE(20),options.height)
  const tiles=await page.evaluate(async data=>{
    const png=new Image()
    png.src='data:image/png;base64,'+data
    await png.decode()
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=32
    const draw=canvas.getContext('2d')
    return [0,1,2].map(i=>{
      draw.drawImage(png,Math.round(i*png.width/3),0,320,320,0,0,32,32)
      return canvas.toDataURL()
    })
  },image.data)
  assert.equal(new Set(tiles).size,3)
  return tiles
}
try{
  await page.goto(url.href)
  await page.waitForFunction(()=>window.atelier&&!atelier.loading,null,{timeout:90000})
  assert.equal(new URL(page.url()).origin,url.origin)
  const script=fileURLToPath(new URL('../../mcp/server.mjs',import.meta.url))
  await client.connect(new StdioClientTransport({command:process.execPath,args:[script,url.origin]}))
  const code=await page.evaluate(()=>{
    atelier.assistant.enable(true)
    return atelier.assistant.pairingLine().match(/with code ([a-f0-9-]+)/)[1]
  })
  await run('pair',{code})
  assert.equal((await run('inspect')).access,'control')
  assert((await call('capture',options)).isError)
  await page.evaluate(()=>atelier.assistant.setPermission('capture',true))
  const initial=await values(),view=await camera(),before=await capture()
  const restored=await camera()
  for(const key of ['position','target'])for(const [i,n] of view[key].entries())
    assert(Math.abs(n-restored[key][i])<1e-7,'Camera moved during capture')
  const changes=ids.map((id,i)=>({id,expected:initial[i],value:[42,.7][i]}))
  await run('set_controls',{changes})
  assert.deepEqual(await values(),[42,.7])
  assert((await call('set_controls',{changes})).isError)
  const after=await capture()
  for(const [i,tile] of before.entries())assert.notEqual(tile,after[i])
  await page.evaluate(()=>atelier.travel(-1))
  assert.deepEqual(await values(),initial)
  await page.evaluate(()=>atelier.assistant.setPermission('capture',false))
  assert((await call('capture',options)).isError)
  console.log('Refinement passed')
}finally{
  await client.close()
  await browser.close()
}
