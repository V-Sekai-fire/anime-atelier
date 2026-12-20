// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {packFetch,workerPack,pageTables} from '../platform/pack-reader.js'
import {inheritedTables} from './worker-tables.js'

// Workers and the editor share the same data contract. Never import a local
// asset directly into a browser bundle.
const url='/api/atelier/epic-tables'
async function readTables(){
  if(typeof window==='undefined'&&globalThis.process?.versions?.node){
    const loader='../../services/epic-data.mjs'
    return (await import(/* @vite-ignore */ loader)).loadTables()
  }
  if(pageTables())return pageTables()
  const response=await packFetch(url,{credentials:'same-origin',cache:'no-store'})
  if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Local character data unavailable')
  return response.json()
}

// A dedicated worker can receive its first message while module evaluation
// is suspended at an await, before the importing module installs onmessage.
// Finish the local read during worker startup. The UI thread stays async.
function workerTables(){
  const request=new XMLHttpRequest()
  request.open('GET',url,false)
  request.send()
  if(request.status!==200||!request.getResponseHeader('Content-Type')?.includes('application/json'))
    throw Error('Local character data unavailable')
  return JSON.parse(request.responseText)
}

const inWorker=typeof DedicatedWorkerGlobalScope!=='undefined'&&globalThis instanceof DedicatedWorkerGlobalScope
// Momentum characters run from the open character pack. Without the licensed
// Epic data the page gets an empty table set and epicAvailable is false.
let available=true
const loaded=inWorker?(inheritedTables??(workerPack&&await workerPack)??workerTables()):
  await readTables().catch(()=>{available=false;return {}})
export const epicAvailable=available&&Object.keys(loaded).length>0
export default loaded
