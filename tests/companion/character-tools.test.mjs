// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {release,tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import test from 'node:test'
import {managedPython,pythonTargets} from '../../services/managed-python.mjs'
import {setupCharacterTools,checkCharacterTools} from '../../services/character-tools/setup.mjs'
import {installCharacter} from '../../services/character-install.mjs'

const run=promisify(execFile)
const cli=fileURLToPath(new URL('../../services/character-tools/setup.mjs',import.meta.url))
async function sandbox(t){
  const dir=await mkdtemp(join(tmpdir(),'character tools '))
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}))
  return dir
}

test('character tools pin the pixi installer and a conda-forge lock for CPython 3.12 with NumPy and SciPy on every platform',async()=>{
  for(const platform of ['darwin-arm64','darwin-x64','win32-x64','linux-x64']){
    const target=pythonTargets[platform]
    assert.match(target.sha256,/^[a-f0-9]{64}$/)
    assert.ok(target.size>0)
    assert.match(target.archive,/^pixi-.+\.(tar\.gz|zip)$/)
  }
  const lock=await readFile(new URL('../../services/character-tools/pixi.lock',import.meta.url),'utf8')
  for(const subdir of ['linux-64','osx-64','osx-arm64','win-64'])
    for(const [name,semver] of [['python','3.12.15'],['numpy','2.5.5'],['scipy','1.18.1']])
      assert.ok(new RegExp('/conda-forge/'+subdir+'/'+name+'-'+semver.replace(/\./g,'\\.')+'-').test(lock),
        'lock is missing '+name+' '+semver+' for '+subdir)
  // Every pinned package comes from conda-forge and carries a sha256. The
  // conversion tools never pull a PyPI wheel, CUDA, or the hair environment.
  const urls=[...new Set(lock.match(/https:\/\/\S+\.(conda|tar\.bz2)/g)||[])]
  assert.ok(urls.length>0)
  for(const url of urls)assert.ok(url.startsWith('https://conda.anaconda.org/conda-forge/'),'unexpected host '+url)
  assert.ok((lock.match(/sha256: [a-f0-9]{64}/g)||[]).length>=urls.length)
  assert.doesNotMatch(lock,/pypi:|cuda|pytorch/i)
})

test('CLI diagnostics stay offline and reject invalid commands and bad overrides without writing',async t=>{
  const home=await sandbox(t)
  const env={HOME:home,USERPROFILE:home,SystemRoot:process.env.SystemRoot,PATH:process.env.PATH}
  await assert.rejects(run(process.execPath,[cli,'--check'],{env}),/missing or incomplete|Automatic Python setup/)
  await assert.rejects(run(process.execPath,[cli,'--install','--other'],{env}),/Use setup.mjs/)
  await assert.rejects(run(process.execPath,[cli,'--install','--with-decoder'],{env}),/Use setup.mjs/)
  env.ANIME_ATELIER_CHARACTER_PYTHON='relative'
  await assert.rejects(run(process.execPath,[cli,'--install'],{env}),/absolute Python path/)
  assert.deepEqual(await readdir(home),[])
})

// The synthetic Python probe below is a POSIX script.
const previous={'darwin-arm64':'3f9bde0f0ba1e2da','darwin-x64':'eda2e13886f99047','linux-x64':'92c7e43a4bbc8a47'}
const revision=previous[process.platform+'-'+process.arch]
test('offline checks reuse the previous environment only if it still passes the Python probe',{
  skip:!revision||process.platform==='darwin'&&parseInt(release())<23
},async t=>{
  const root=await sandbox(t),folder=join(root,'character-tools-'+revision)
  const python=managedPython(join(folder,'py-abcdef'))
  await mkdir(dirname(python),{recursive:true})
  await writeFile(join(folder,'current'),'py-abcdef')
  const env={ANIME_ATELIER_PACKAGES_ROOT:root,HOME:root}
  await writeFile(python,'#!/bin/sh\n[ "$1" = "-IB" ] && [ "$2" = "-c" ] && [ -n "$3" ]\n',{mode:0o700})
  const {stdout}=await run(process.execPath,[cli,'--check'],{env})
  assert.ok(stdout.includes(python))
  await writeFile(python,'#!/bin/sh\nexit 1\n')
  await assert.rejects(run(process.execPath,[cli,'--check'],{env}),/missing or incomplete/)
  assert.deepEqual(await readdir(root),['character-tools-'+revision])
})

test('tool checks and setup respect cancellation before any filesystem or network operation',async()=>{
  const signal=AbortSignal.abort()
  for(const call of [setupCharacterTools,checkCharacterTools]){
    await assert.rejects(call({signal}),{name:'AbortError'})
  }
})

test('failed converter prerequisite stops a reviewed setup before the first character download',async t=>{
  const root=await sandbox(t),events=[]
  await assert.rejects(installCharacter('body',{
    root,pack:root,signal:new AbortController().signal,progress:event=>events.push(event),
    receivePack:()=>assert.fail('must not download'),
    async prepareTools({progress}){
      progress({message:'Checking character conversion tools'})
      throw Error('prerequisite failure')
    }
  }),/prerequisite failure/)
  assert.deepEqual(events.at(-1),{message:'Checking character conversion tools',bytes:0})
  assert.deepEqual(await readdir(root),[])
})

test('truncated installer cannot publish an interpreter',async t=>{
  const root=await sandbox(t)
  const code=`
    import {setupCharacterTools} from './services/character-tools/setup.mjs'
    globalThis.fetch=async url=>{
      if(!url.startsWith('https://github.com/prefix-dev/pixi/'))throw Error('Unexpected request')
      return new Response('truncated')
    }
    await setupCharacterTools()
  `
  await assert.rejects(run(process.execPath,['--input-type=module','--eval',code],{
    cwd:fileURLToPath(new URL('../..',import.meta.url)),env:{
      HOME:root,USERPROFILE:root,SystemRoot:process.env.SystemRoot,ANIME_ATELIER_PACKAGES_ROOT:root
    }
  }),/integrity check|Automatic Python setup/)
  for(const folder of await readdir(root)){
    assert.match(folder,/^character-tools-[a-f0-9]{16}$/)
    assert.deepEqual(await readdir(join(root,folder)),[])
  }
})
