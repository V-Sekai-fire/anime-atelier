// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// The update feed: the release files Squirrel.Windows and Squirrel.Mac read, served
// from the directory the packer wrote into out/.
//
//   node deploy/updates/server.mjs
//
// Two things the clients need that a plain static server does not give.
// Range requests, because Squirrel.Mac resumes an interrupted download and
// discards the update if the server refuses. And a content type the clients
// accept: Squirrel.Mac asks for application/zip and rejects anything else.
import {createReadStream} from 'node:fs'
import {createServer} from 'node:http'
import {stat} from 'node:fs/promises'
import {extname,join,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=resolve(fileURLToPath(new URL('../../out/',import.meta.url)))
const types={
  '.zip':'application/zip','.nupkg':'application/zip','.deb':'application/vnd.debian.binary-package',
  '.exe':'application/vnd.microsoft.portable-executable','.json':'application/json',
  '.msi':'application/x-msi',
  '.rpm':'application/x-rpm'
}
// RELEASES carries no extension, so it is named rather than guessed.
const named={ RELEASES:'text/plain; charset=utf-8'}

const send=async(response,path,range)=>{
  let file
  try{file=await stat(join(root,path))}catch{file=null}
  if(!file||!file.isFile()){
    response.writeHead(404,{'content-type':'text/plain'}).end('Not found')
    return
  }
  const type=types[extname(path)]||named[path.slice(path.lastIndexOf('/')+1)]||'application/octet-stream'
  const headers={'content-type':type,'accept-ranges':'bytes','cache-control':'public, max-age=300'}
  if(range){
    const [start,end]=range.replace('bytes=','').split('-')
    const from=start?Number(start):0
    const to=end&&end!==''?Math.min(Number(end),file.size-1):file.size-1
    if(from>file.size){
      response.writeHead(416,{'content-range':`bytes */${file.size}`}).end()
      return
    }
    response.writeHead(206,{...headers,'content-range':`bytes ${from}-${to}/${file.size}`,
      'content-length':to-from+1})
    createReadStream(join(root,path),{start:from,end:to}).pipe(response)
    return
  }
  response.writeHead(200,{...headers,'content-length':file.size})
  createReadStream(join(root,path)).pipe(response)
}

const server=createServer(async(request,response)=>{
  const url=new URL(request.url,'http://localhost')
  // A client may ask for the feed root; the files live beside it.
  const path=decodeURIComponent(url.pathname).replace(/^\/+/,'')
  if(!path||path.includes('..')){
    response.writeHead(404).end()
    return
  }
  await send(response,path,request.headers.range)
})

const port=Number(process.env.PORT||8080)
server.listen(port,process.env.HOST||'0.0.0.0',()=>{
  console.log(`Update feed on http://0.0.0.0:${port} serving ${root}`)
})
