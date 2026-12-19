// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import http from 'node:http'
import {mkdtemp,mkdir,rm,truncate,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {nativeRuntime} from '../../companion/native.mjs'
import {packageHandler} from '../../services/package-service.mjs'
import {managed,modelRoute,packageBase} from '../../services/package-catalog.mjs'
import {lipsyncModelPath} from '../../services/lipsync.mjs'

const item=managed.lipsync
// Synthetic stand-ins only: a sparse file of the catalog size and an empty
// interpreter path. No model data is read or shipped.
async function fixture(){
  const dir=await mkdtemp(join(tmpdir(),'lipsync-'))
  const env={ANIME_ATELIER_PACKAGES_ROOT:join(dir,'packages'),ANIME_ATELIER_VOICE_HOME:join(dir,'voice'),
    PATH:'/usr/bin',GEMINI_API_KEY:'private'}
  await mkdir(env.ANIME_ATELIER_PACKAGES_ROOT,{recursive:true})
  const model=join(env.ANIME_ATELIER_PACKAGES_ROOT,item.path)
  const python=join(env.ANIME_ATELIER_VOICE_HOME,'env/.pixi/envs/default/bin/python')
  return {dir,env,model,python,
    async addModel(bytes=item.bytes){await writeFile(model,'');await truncate(model,bytes)},
    async addPython(){await mkdir(join(python,'..'),{recursive:true});await writeFile(python,'')}}
}

test('the catalog pins a local-only Apache 2.0 model with its revision and digest',()=>{
  assert.equal(item.local,true)
  assert.equal(item.license,'Apache 2.0')
  assert.match(item.url,/^https:\/\/huggingface\.co\/chibifire\/lam-a2e-onnx\/resolve\/[0-9a-f]{40}\//)
  assert.match(item.sha256,/^[0-9a-f]{64}$/)
  assert.ok(item.url.includes(item.revision.slice('lam-a2e-'.length)))
})

test('missing, wrong-size and installed lip sync packages probe as expected',async()=>{
  const f=await fixture()
  try{
    const calls=[]
    const runtime=()=>nativeRuntime({platform:'linux',env:f.env,home:f.dir,probe:async command=>{
      calls.push(command);return Buffer.from('{"backend":"cpu"}\n')}})
    assert.equal((await runtime().nativeCapabilities('lipsync')).lipsync.available,false)
    await f.addPython()
    await f.addModel(item.bytes-1)
    assert.equal(await lipsyncModelPath(f.dir,f.env),null)
    assert.equal((await runtime().nativeCapabilities('lipsync')).lipsync.available,false)
    assert.equal(calls.length,0)
    await f.addModel()
    assert.deepEqual((await runtime().nativeCapabilities('lipsync')).lipsync,{available:true,backend:'cpu'})
    const [command]=calls
    assert.equal(command.program,f.python)
    assert.deepEqual(command.args.slice(2),['--probe','--model',f.model,'--sha256',item.sha256])
    assert.equal(command.options.env.GEMINI_API_KEY,undefined)
  }finally{await rm(f.dir,{recursive:true,force:true})}
})

test('Settings lists lip sync only with its model and runtime, and never serves the model',async()=>{
  const f=await fixture()
  let ready=false
  const handle=packageHandler({root:f.env.ANIME_ATELIER_PACKAGES_ROOT,runtimeReady:()=>ready})
  const server=http.createServer((req,res)=>handle(req,res,()=>res.writeHead(404).end())).listen(0,'127.0.0.1')
  try{
    await new Promise(r=>server.once('listening',r))
    const base='http://127.0.0.1:'+server.address().port
    const installed=async()=>(await (await fetch(base+packageBase)).json()).installed.includes('lipsync')
    assert.equal(await installed(),false)
    await f.addModel(item.bytes+1)
    ready=true
    assert.equal(await installed(),false)
    await f.addModel()
    ready=false
    assert.equal(await installed(),false)
    ready=true
    assert.equal(await installed(),true)
    assert.equal((await fetch(base+modelRoute('lipsync'))).status,404)
  }finally{server.close();await rm(f.dir,{recursive:true,force:true})}
})
