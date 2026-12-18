// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import {commands} from '../../src/automation/fit-protocol.js'
import {runEditorCommand} from '../../src/automation/editor.js'

test('MCP fit validates a single scan filename and bounded registration options',()=>{
  const input=commands.atelier_fit_mesh.inputSchema
  const file='Test mesh.obj'
  for(const args of [{file},{file:'test.GLB',axis:'y',heightCm:178},{file,axis:'z',units:'mm',turn:270,variant:'body',fitFace:false}])
    assert.deepEqual(input.parse(args),args)
  for(const args of [{},{file:'../scan.obj'},{file:'https://untrusted/mesh.glb'},{file:'data.atelier'},
    {file,apply:true},{file,variants:[]},{file,axis:'x'},{file,units:'in'},{file,heightCm:390},{file,turn:45}])
    assert.equal(input.safeParse(args).success,false)
  const apply=commands.atelier_apply_fit.inputSchema
  assert.equal(apply.safeParse({fitId:crypto.randomUUID()}).success,true)
  assert.equal(apply.safeParse({fitId:file}).success,false)
})

test('mesh preview and apply both require editor control and project file access',async t=>{
  const old=globalThis.document
  globalThis.document={querySelector:()=>null}
  t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document})
  const ctx={s:{engine:'epic',rig:{}}}
  for(const [command,args] of [['atelier_fit_mesh',{file:'mesh.obj'}],['atelier_apply_fit',{fitId:crypto.randomUUID()}]]){
    assert.throws(()=>runEditorCommand(ctx,'inspect',command,args,{files:true}),/Inspect only/)
    assert.throws(()=>runEditorCommand(ctx,'control',command,args),/project files/)
    await assert.rejects(runEditorCommand(ctx,'control',command,args,{files:true}),/Remove the animation rig/)
  }
})
