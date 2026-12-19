// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Lip sync: the LAM-A2E speech model from the package catalog plus a small
// private Python runtime (NumPy and the CPU ONNX Runtime). The model and the
// runtime live in the user's data directory, never in the release.
import {existsSync} from 'node:fs'
import {stat} from 'node:fs/promises'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {installManagedPython,managedPython} from './managed-python.mjs'
import {managed} from './package-catalog.mjs'
import {dataHome} from './paths.mjs'
import {companionPaths} from './companion-install.mjs'
import {modelRoot} from './epic-paths.mjs'

const here=dirname(fileURLToPath(import.meta.url))
export const lipsyncRunner=resolve(here,'../scripts/speech/lam.py')
export const lipsyncModel=managed.lipsync

export function lipsyncRoot(env=process.env,platform=process.platform){
  return env.ANIME_ATELIER_VOICE_HOME?resolve(env.ANIME_ATELIER_VOICE_HOME):join(dataHome(env,platform),'voice')
}
export function lipsyncPython(env=process.env,platform=process.platform){
  return managedPython(lipsyncRoot(env,platform),platform)
}
// Companion and the source editor install packages into different stores.
export function lipsyncModelCandidates(home,env=process.env){
  const roots=[companionPaths(home,env).root,env.ANIME_ATELIER_PACKAGES_ROOT||modelRoot]
  return [...new Set(roots)].map(root=>join(root,lipsyncModel.path))
}
// Presence is cheap: size only. The runner checks SHA-256 before every load.
export async function lipsyncModelPath(home,env=process.env){
  for(const path of lipsyncModelCandidates(home,env)){
    try{if((await stat(path)).size===lipsyncModel.bytes)return path}catch{}
  }
  return null
}
export const lipsyncArgs=(mode,model)=>['-B',lipsyncRunner,mode,'--model',model,'--sha256',lipsyncModel.sha256]

export function lipsyncProject(){
  return {manifest:join(here,'voice-python','pixi.toml'),lock:join(here,'voice-python','pixi.lock'),
    message:'Installing the voice runtime'}
}
// Runs after the model download in the same Download action.
export async function installLipsyncRuntime(model,{progress=()=>{},signal,env=process.env}={}){
  const home=lipsyncRoot(env)
  return installManagedPython(home,{progress,signal,project:lipsyncProject,async check({python,run}){
    const report=JSON.parse((await run(python,lipsyncArgs('--probe',model),120000)).split('\n').at(-1))
    if(report.backend!=='cpu')throw Error('The voice runtime failed its self-test.')
    return report.backend
  }})
}
export const lipsyncRuntimeReady=(env=process.env)=>existsSync(lipsyncPython(env))
