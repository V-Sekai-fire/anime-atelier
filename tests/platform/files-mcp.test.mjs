// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {commands} from '../../src/automation/files-protocol.js'
import {run} from '../../src/automation/files.js'
import {projectStore} from '../../src/app/project-catalog.js'

const accepts=(tool,args)=>commands['atelier_'+tool].inputSchema.safeParse(args).success
test('project tools only accept workspace filenames and supported GLB options',()=>{
  for(const bad of ['.hidden','../outside','a/b','a\\b','/private','CON',' spaced','a\0b','a:b','a?b','']){
    assert(!accepts('open_project',{name:bad+'.atelier'}))
    assert(!accepts('save_project',{name:bad}))
    assert(!accepts('export',{name:bad,preset:'game'}))
  }
  for(const ext of ['atelier','forma','ultrahuman'])assert(accepts('open_project',{name:'Arpi 01.'+ext}))
  assert(!accepts('open_project',{name:'metadata.json'}))
  assert(accepts('save_project',{name:'Arpi 02'}))
  assert(accepts('save_project',{}))
  assert(!accepts('save_project',{name:'copy.atelier'}))
  assert(!accepts('export',{preset:'game',acceptTerms:true}))
  assert(!accepts('export',{preset:'game',textureSize:999}))
  for(const preset of ['rigged','animation','game'])assert(accepts('export',{preset,textureSize:512}))
})
test('project commands route only through the active editor and suppress unrelated metadata',async t=>{
  const options={signal:new AbortController().signal,progress:()=>{}}
  const ctx={origin:{},s:{engine:'epic'},files:{
    async open({file},signal){assert.equal(signal,options.signal);ctx.origin={file,version:'hash'};return true},
    async saveProject(name,signal){assert.equal(signal,options.signal);if(name)ctx.origin.file=name+'.atelier'}
  }}
  t.mock.method(projectStore,'list',async()=>Array.from({length:101},(_,i)=>({file:'P'+(100+i)+'.atelier',version:'private'})))
  const call=(tool,args={})=>run(ctx,'atelier_'+tool,args,options)
  await assert.rejects(call('save_project'),/new name/)
  await assert.rejects(call('export',{preset:'animation'}),/Build/)
  assert.deepEqual(await call('open_project',{name:'P100.atelier'}),{file:'P100.atelier'})
  assert.deepEqual(await call('save_project'),{file:'P100.atelier'})
  const list=await call('list_projects')
  assert.equal(list.nextOffset,100)
  assert.equal(list.files.length,100)
  assert.deepEqual(await call('list_projects',{offset:100}),{files:['P200.atelier'],current:'P100.atelier',nextOffset:null})
  assert.deepEqual(await call('save_project',{name:'New'}),{file:'New.atelier'})
  ctx.origin.folderId='other'
  await assert.rejects(call('save_project'),/new name/)
  options.signal=AbortSignal.abort()
  await assert.rejects(call('open_project',{name:'P100.atelier'}),{name:'AbortError'})
})
