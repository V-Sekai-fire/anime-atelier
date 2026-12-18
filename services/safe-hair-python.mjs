// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {release} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {version,pythonVersion,pythonTargets,installManagedPython,managedPython} from './managed-python.mjs'

export const hairPython=managedPython
const execute=promisify(execFile)
// Approximate download shown before setup: the conda Python plus the wheels.
// CUDA environments add the PyTorch CUDA runtime and are several GB larger.
const targets={
  'darwin-arm64':{...pythonTargets['darwin-arm64'],download:1100e6},
  'darwin-x64':{...pythonTargets['darwin-x64'],download:1200e6},
  'win32-x64':{...pythonTargets['win32-x64'],download:1200e6,cuda:3500e6},
  'linux-x64':{...pythonTargets['linux-x64'],download:1200e6,cuda:3500e6},
}

// The committed manifest+lock pair for the chosen variant. CUDA is a separate
// pair so the installed environment path stays a pure function of `home`.
function hairProject(cuda){
  const base='./hair-python/'+(cuda?'cuda/':'')
  return {
    manifest:fileURLToPath(new URL(base+'pixi.toml',import.meta.url)),
    lock:fileURLToPath(new URL(base+'pixi.lock',import.meta.url)),
  }
}

// Windows and Linux can install the CUDA variant; Mac is always Metal or CPU.
const cudaCapable=platform=>platform==='win32'||platform==='linux'

export function hairPythonRevision(){
  const target=targets[process.platform+'-'+process.arch]
  if(!target)return null
  // Both locks that could be installed on this platform go into the revision,
  // so a change to either forces a fresh reviewed environment.
  const names=cudaCapable(process.platform)?['pixi.lock','cuda/pixi.lock']:['pixi.lock']
  const locks=names.map(name=>createHash('sha256')
    .update(readFileSync(new URL('./hair-python/'+name,import.meta.url))).digest('hex'))
  return {version,pythonVersion,target,locks}
}

export function hairPythonUnsupportedReason(platform=process.platform,arch=process.arch,os=release()){
  if(!targets[platform+'-'+arch])return 'Hair generation needs a Mac, a 64-bit Windows PC, or 64-bit Linux (x64).'
  if(platform==='darwin'&&parseInt(os)<23)return 'Hair generation requires macOS 14 or later.'
  if(platform==='win32'&&parseInt(os)<10)return 'Hair generation requires Windows 10 or later.'
  return ''
}

export function hairPythonSupported(){
  return !hairPythonUnsupportedReason()
}

export function hairPythonDownloadBytes(){
  return targets[process.platform+'-'+process.arch]?.download??0
}

// Compare dotted driver versions component by component. A plain Number()
// cannot: Linux reports three parts (620.85.02 parses to NaN) and its minor
// is not fixed width (570.124 is newer than 570.86, but 570.124 < 570.86 as
// floats).
function driverAtLeast(driver,floor){
  const d=driver.trim().split('.').map(Number),f=floor.split('.').map(Number)
  for(let i=0;i<Math.max(d.length,f.length);i++){
    const a=d[i]??0,b=f[i]??0
    if(Number.isNaN(a))return false
    if(a!==b)return a>b
  }
  return true
}
// Use the default adapter only. The packaged PyTorch build targets CUDA 12.8
// Update 1 (Turing and later), which needs driver 572.61 on Windows and
// 570.124 on Linux; the two product lines are numbered separately.
const cudaDriverFloor={win32:'572.61',linux:'570.124'}
export function supportsHairCuda(output,platform=process.platform){
  const first=output.trim().split(/\r?\n/)[0]??''
  const [driver,cap]=first.split(',').map(field=>field.trim())
  const floor=cudaDriverFloor[platform]
  return Boolean(floor)&&driverAtLeast(driver,floor)&&parseFloat(cap)>=7.5
}

async function cudaAvailable(system){
  const smi=process.platform==='win32'?join(system,'nvidia-smi.exe'):'nvidia-smi'
  try{
    const {stdout}=await execute(smi,[
      '--query-gpu=driver_version,compute_cap','--format=csv,noheader,nounits',
    ],{timeout:5000,windowsHide:true})
    return supportsHairCuda(stdout,process.platform)
  }catch{return false}
}

export async function installHairPython(home,{progress,signal}={}){
  const reason=hairPythonUnsupportedReason()
  if(reason)throw Error(reason)
  return installManagedPython(home,{progress,signal,
    async project(target,system){
      const cuda=cudaCapable(process.platform)&&await cudaAvailable(system)
      return {...hairProject(cuda),
        message:cuda?'Installing NVIDIA CUDA and local hair packages':'Installing local hair packages'}
    },
    async check({python,run}){
      // conda-forge Python carries the Microsoft Visual C runtime on Windows,
      // so PyTorch loads without copying DLLs into the environment by hand.
      const backend=await run(python,['-IBu','-c',
        "import platform, torch; print('cuda' if torch.cuda.is_available() else 'metal' if platform.machine() == 'arm64' and torch.backends.mps.is_available() else 'cpu')"])
      if(!['cuda','metal','cpu'].includes(backend))throw Error('Unable to identify the local compute backend.')
      return {backend}
    }
  })
}
