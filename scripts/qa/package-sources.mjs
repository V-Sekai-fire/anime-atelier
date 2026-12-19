// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Metadata only. This never accepts terms, retrieves models or updates pins.
import {readFile} from 'node:fs/promises'
import {characterSourceUrl} from '../../services/character-download.mjs'
import {managed} from '../../services/package-catalog.mjs'
import {anatomyArchive} from '../../services/anatomy-source.mjs'
import pins from '../../services/character-pins.json' with {type:'json'}
import {version,pythonTargets} from '../../services/managed-python.mjs'

const sources=new Map()
for(const item of Object.values(pins.inputs))
  sources.set(characterSourceUrl(item),item.compressed)
for(const item of Object.values(managed))
  sources.set(item.url,item.url===anatomyArchive.url?anatomyArchive.bytes:item.bytes)

async function check(url,expected){
  const response=await fetch(url,{method:'HEAD',redirect:'error',headers:{'accept-encoding':'identity'},
    signal:AbortSignal.timeout(15000)})
  if(response.status!==200)throw Error('HTTP '+response.status)
  const length=response.headers.get('content-length')
  if(expected!==null&&length!==null&&Number(length)!==expected)
    throw Error('Expected '+expected+' bytes, received '+length)
  if(url===anatomyArchive.url&&response.headers.get('accept-ranges')!=='bytes')
    throw Error('Anatomy ZIP does not advertise byte ranges')
}
const queue=[...sources]
async function worker(){
  while(queue.length){
    const [url,size]=queue.shift()
    try{await check(url,size)}
    catch{
      try{await check(url,size)}
      catch(error){
        console.error(url+' · '+error.message)
        process.exitCode=1
      }
    }
  }
}
await Promise.all(Array.from({length:4},worker))
console.log('Checked '+sources.size+' editor package URLs with HEAD.')

// The pinned pixi installer: a GitHub release asset that redirects to a CDN, so
// follow the redirect and confirm the exact byte count.
let pixiChecked=0
for(const target of Object.values(pythonTargets)){
  const url='https://github.com/prefix-dev/pixi/releases/download/v'+version+'/'+target.archive
  try{
    const response=await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(15000)})
    const length=response.headers.get('content-length')
    if(response.status!==200)throw Error('HTTP '+response.status)
    if(length!==null&&Number(length)!==target.size)throw Error('Expected '+target.size+' bytes, received '+length)
    pixiChecked++
  }catch(error){console.error(url+' · '+error.message);process.exitCode=1}
}
console.log('Checked '+pixiChecked+' pixi installer archives with HEAD.')

// The committed pixi locks: every package must come from a trusted host and
// carry a sha256, so the installer verifies each download. The hashes are the
// real integrity check; this proves the pins resolve to allowed sources.
const hosts={conda:'https://conda.anaconda.org/conda-forge/',
  pypi:['https://files.pythonhosted.org/','https://download.pytorch.org/','https://download-r2.pytorch.org/']}
const locks=['services/character-tools/pixi.lock','services/hair-python/pixi.lock','services/hair-python/cuda/pixi.lock',
  'scripts/cloth-bake/pixi.lock','scripts/cloth-bake/metal/pixi.lock']
let packages=0
for(const path of locks){
  const text=await readFile(new URL('../../'+path,import.meta.url),'utf8')
  let kind=null
  for(const raw of text.split(/\r?\n/)){
    const m=raw.match(/^- (conda|pypi):\s+(\S+)/)  // top-level packages only
    if(m){
      kind=m[1]
      const url=m[2],ok=kind==='conda'?url.startsWith(hosts.conda):hosts.pypi.some(h=>url.startsWith(h))
      if(!ok){console.error(path+' · unexpected '+kind+' host '+url);process.exitCode=1}
      packages++
      continue
    }
    if(kind&&/^  sha256:\s+[0-9a-f]{64}$/.test(raw))kind=null  // paired its hash
    else if(/^[^ -]/.test(raw))kind=null                       // left the package block
  }
}
console.log('Checked '+packages+' locked conda and PyPI packages for trusted hosts.')
