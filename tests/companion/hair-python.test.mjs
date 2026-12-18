// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {
  hairPython,hairPythonDownloadBytes,hairPythonSupported,hairPythonUnsupportedReason,
  installHairPython,supportsHairCuda
} from '../../services/safe-hair-python.mjs'

test('Hair setup uses only the private environment and supported OS and CPU combinations',()=>{
  const home=join(tmpdir(),'Application Support','Anime Atelier Hair')
  assert.equal(hairPython(home,'darwin'),join(home,'env','.pixi','envs','default','bin','python'))
  assert.equal(hairPython(home,'win32'),join(home,'env','.pixi','envs','default','python.exe'))
  for(const arch of ['arm64','x64']){
    assert.equal(hairPythonUnsupportedReason('darwin',arch,'23.0.0'),'')
    assert.match(hairPythonUnsupportedReason('darwin',arch,'22.6.0'),/macOS 14/)
  }
  assert.equal(hairPythonUnsupportedReason('win32','x64','10.0.22631'),'')
  assert.match(hairPythonUnsupportedReason('win32','x64','6.3.9600'),/Windows 10/)
  assert.ok(hairPythonUnsupportedReason('win32','arm64','10.0.22000'))
  assert.equal(hairPythonUnsupportedReason('linux','x64','6.1'),'') // Linux x64 is now supported
  assert.ok(hairPythonUnsupportedReason('linux','arm64','6.1'))
  assert.equal(hairPythonSupported(),!hairPythonUnsupportedReason())
  if(hairPythonSupported())assert.ok(hairPythonDownloadBytes()>300e6)
})

test('CUDA is selected only for supported drivers and GPUs, per platform numbering',()=>{
  // Windows floor 572.61 (CUDA 12.8 Update 1), Turing and later (cap 7.5).
  for(const o of ['572.61, 7.5','591.44, 12.0\r\n591.44, 8.6\r\n'])assert.ok(supportsHairCuda(o,'win32'))
  for(const o of ['','N/A','572.60, 8.6','591.44, 6.1','591.44, 6.1\n591.44, 8.9','591.44, N/A'])
    assert.equal(supportsHairCuda(o,'win32'),false)
  // Linux has a lower floor (570.124) and reports three-part versions whose
  // minor is not fixed width, so 570.86 is older than 570.124.
  for(const o of ['570.124, 7.5','620.85.02, 8.9'])assert.ok(supportsHairCuda(o,'linux'))
  for(const o of ['570.123, 8.6','570.86.15, 8.9','535.230.02, 8.9','570.124, 6.1'])
    assert.equal(supportsHairCuda(o,'linux'),false)
  // One driver can clear the Linux floor yet fall short of the Windows one.
  assert.ok(supportsHairCuda('571.00, 8.6','linux'))
  assert.equal(supportsHairCuda('571.00, 8.6','win32'),false)
})

test('hair environments pin pixi manifests and conda+PyPI locks with wheels only',async()=>{
  const read=p=>readFile(new URL('../../services/hair-python/'+p,import.meta.url),'utf8')
  const def=await read('pixi.toml'),cudaToml=await read('cuda/pixi.toml')
  assert.match(def,/python = "==3\.12\.15"/)
  for(const plat of ['osx-arm64','osx-64','win-64','linux-64'])
    assert.ok(def.includes('[target.'+plat+'.pypi-dependencies]'),'default lacks '+plat)
  for(const plat of ['win-64','linux-64'])
    assert.ok(cudaToml.includes('[target.'+plat+'.pypi-dependencies]'),'cuda lacks '+plat)
  assert.match(cudaToml,/download\.pytorch\.org\/whl\/cu128/)
  // Both locks install published wheels only: every pypi package is a .whl with
  // a sha256, so no sdist is built and nothing needs a C toolchain.
  for(const lock of ['pixi.lock','cuda/pixi.lock']){
    const text=await read(lock)
    let wheels=0,url=null
    for(const raw of text.split(/\r?\n/)){
      const m=raw.match(/^- pypi:\s+(\S+)/)
      if(m){url=m[1];assert.ok(url.endsWith('.whl'),'non-wheel pypi source in '+lock+': '+url);wheels++}
      else if(/^- conda:/.test(raw))url=null
    }
    assert.ok(wheels>0,lock+' has no pypi wheels')
    assert.match(text,/sha256: [a-f0-9]{64}/)
  }
  // Only the CUDA lock carries a +cu128 torch build.
  assert.match(await read('cuda/pixi.lock'),/torch-[0-9.]+(?:%2B|\+)cu128/)
  assert.doesNotMatch(await read('pixi.lock'),/cu128/)
})

test('a truncated installer is rejected before execution and leaves existing data intact',async t=>{
  const home=await mkdtemp(join(tmpdir(),'hair bootstrap '))
  t.after(()=>rm(home,{recursive:true,force:true}))
  const fixture=join(home,'original')
  await writeFile(fixture,'keep')
  const calls=[]
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url)
    return new Response('truncated')
  })
  await assert.rejects(installHairPython(home),hairPythonSupported()?/integrity check/:/requires|needs/)
  assert.equal(await readFile(fixture,'utf8'),'keep')
  assert.equal(calls.length,hairPythonSupported()?1:0)
  if(hairPythonSupported()){
    assert.match(calls[0],/^https:\/\/github.com\/prefix-dev\/pixi\/releases\/download\//)
    assert.deepEqual(await readdir(join(home,'env')),[])
  }
})
