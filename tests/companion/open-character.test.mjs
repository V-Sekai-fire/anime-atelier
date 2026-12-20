// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import {mkdtemp,rm,truncate,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {characters} from '../../services/package-catalog.mjs'
import {downloadVerified} from '../../services/package-download.mjs'
import {availableMountedFiles} from '../../services/package-store.mjs'
import files from '../../services/pack-files.json' with {type:'json'}

test('the open character pack pins every file to the release and the pack manifest',()=>{
  assert.deepEqual(Object.keys(characters),['openBody','openSkin','openShade'])
  for(const item of Object.values(characters)){
    assert.match(item.url,/^https:\/\/github\.com\/V-Sekai-fire\/anime-atelier\/releases\/download\/open-character-v1\/momentum\.(fmr|skin|ao)$/)
    assert.equal(item.bytes,files[item.key].bytes)
    assert.equal(item.sha256,files[item.key].sha256)
    assert.equal(files[item.key].group,'momentum')
    assert.ok(item.direct&&!item.path.includes('/'))
  }
})

test('downloads follow GitHub release storage redirects only',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'open-pack-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const asset={url:characters.openSkin.url,bytes:4,sha256:'0'.repeat(64)}
  let target
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.redirect,'manual')
    if(url.host==='github.com')return Response.redirect(target)
    return new Response(new Uint8Array(4))
  })
  for(target of ['https://evil.example.com/x','https://release-assets.githubusercontent.com.example.com/x','http://release-assets.githubusercontent.com/x'])
    await assert.rejects(downloadVerified(join(dir,'a'),asset,()=>{},new AbortController().signal),/Unexpected publisher redirect/)
  target='https://release-assets.githubusercontent.com/x'
  // Reaches the storage host; then the digest check rejects the dummy bytes.
  await assert.rejects(downloadVerified(join(dir,'b'),asset,()=>{},new AbortController().signal),e=>!/redirect/.test(e.message))
})

test('installed open character files count as the momentum pack files',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'open-pack-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const empty=join(dir,'no-pack')
  const keys=async()=>(await availableMountedFiles(empty,dir)).filter(k=>files[k]?.group==='momentum').sort()
  assert.deepEqual(await keys(),[])
  for(const item of Object.values(characters)){
    const path=join(dir,item.path)
    await writeFile(path,'');await truncate(path,item.bytes-1)
  }
  assert.deepEqual(await keys(),[])
  for(const item of Object.values(characters))await truncate(join(dir,item.path),item.bytes)
  assert.deepEqual(await keys(),Object.values(characters).map(i=>i.key).sort())
})
