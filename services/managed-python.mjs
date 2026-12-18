// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Only run from the explicit Companion setup action. A private pixi environment
// keeps the user's Python, PATH, package indexes and other Companion features
// intact. The installer is downloaded and verified, never taken from the host.
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFile,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {promisify} from 'node:util'

const execute=promisify(execFile)
export const version='0.84.2',pythonVersion='3.12.15'
// prefix.dev's published pixi release digests for this version. Each feature
// pins the actual conda and PyPI packages in its own committed lock file.
export const pythonTargets={
  'darwin-arm64':{archive:'pixi-aarch64-apple-darwin.tar.gz',size:29577518,
    sha256:'039d4b48c7e17bc62a36faa2af1b13d0d187f5dd6e8fea17e0587302438df6e6'},
  'darwin-x64':{archive:'pixi-x86_64-apple-darwin.tar.gz',size:36852451,
    sha256:'a633a4f8276955b73248397c17ce77380eb7133dc96c54bc271239b7dc9b8837'},
  'win32-x64':{archive:'pixi-x86_64-pc-windows-msvc.zip',size:33542762,
    sha256:'aa4f02efac31566176d639007e65a36740aa7b56c22673c44ecfd2611e7a6b2c'},
  'linux-x64':{archive:'pixi-x86_64-unknown-linux-musl.tar.gz',size:32721589,
    sha256:'6d2a576bde0a7b26533a068fec0aea6e4ee21c36668efc1dc73fce90110906ae'},
}

// pixi installs the default environment beside the manifest. On Windows a conda
// environment keeps python.exe at the environment root, not under Scripts.
export function managedPython(home,platform=process.platform){
  return resolve(home,'env/.pixi/envs/default',platform==='win32'?'python.exe':'bin/python')
}

async function downloadPixi(target,work,signal){
  const url='https://github.com/prefix-dev/pixi/releases/download/v'+version+'/'+target.archive
  const timeout=AbortSignal.timeout(180000)
  const response=await fetch(url,{signal:signal?AbortSignal.any([timeout,signal]):timeout})
  if(!response.ok)throw Error('Could not download the Python installer. Check access to GitHub and try again.')
  const data=Buffer.alloc(target.size)
  let offset=0
  for await(const chunk of response.body){
    if(offset+chunk.length>data.length)throw Error('Unexpected Python installer size.')
    data.set(chunk,offset);offset+=chunk.length
  }
  if(offset!==target.size||createHash('sha256').update(data).digest('hex')!==target.sha256)
    throw Error('The Python installer failed its integrity check. Try setup again.')
  await writeFile(join(work,target.archive),data)
}

// `project(target,system)` resolves to the committed `{manifest,lock,message}`
// for a feature. `check({python,run})` runs the feature's import probe.
export async function installManagedPython(home,{progress=()=>{},signal,project,check}){
  signal?.throwIfAborted()
  const target=pythonTargets[process.platform+'-'+process.arch]
  if(!target)throw Error('Unsupported platform for automatic Python installation.')
  const windows=process.platform==='win32'
  const system=windows?join(process.env.SystemRoot||'C:\\Windows','System32'):'/usr/bin'
  const root=resolve(home,'env'),python=managedPython(home)
  await mkdir(root,{recursive:true,mode:0o700})
  const work=await mkdtemp(join(root,'.setup-'))
  // Deliberately don't inherit pip or conda indexes, Python environment
  // variables, PIXI_*/CONDA_*/RATTLER_*/UV_* overrides, tokens or secrets.
  const env={
    LANG:'en_US.UTF-8',HOME:work,TMPDIR:work,PATH:system,
    PIXI_HOME:join(work,'pixi'),PIXI_CACHE_DIR:join(work,'cache'),
    RATTLER_CACHE_DIR:join(work,'cache'),UV_CACHE_DIR:join(work,'uv'),
    PIXI_NO_PATH_UPDATE:'1',
  }
  if(windows)Object.assign(env,{SystemRoot:process.env.SystemRoot||'C:\\Windows',
    USERPROFILE:work,TEMP:work,TMP:work,LOCALAPPDATA:work,APPDATA:work})
  async function run(program,args,timeout=300000){
    return (await execute(program,args,{cwd:work,env,signal,timeout,windowsHide:true})).stdout.trim()
  }
  let action='Downloading the Python installer'
  function stage(message){action=message;progress({message})}
  try{
    stage(action)
    await downloadPixi(target,work,signal)
    const binary=windows?'pixi.exe':'pixi'
    await run(join(system,windows?'tar.exe':'tar'),['-xf',target.archive,binary])
    const pixi=join(work,binary)
    const {manifest,lock,message}=await project(target,system)
    await copyFile(manifest,join(root,'pixi.toml'))
    await copyFile(lock,join(root,'pixi.lock'))
    stage(message)
    // --frozen installs exactly the committed lock, verifying every conda and
    // PyPI package against its recorded sha256, and never reaches a registry.
    await run(pixi,['install','--frozen','--manifest-path',join(root,'pixi.toml')],3600000)
    stage('Checking the installed Python packages')
    return await check({python,run})
  }catch(error){
    signal?.throwIfAborted()
    if(error.name==='AbortError')throw error
    if(error.stderr===undefined&&error.code===undefined&&!(error instanceof TypeError))throw error
    const storage=/no space|disk full|not enough space/i.test(error.stderr??'')
    const advice=storage?'Free up disk space and try setup again.':
      'Check your connection and free disk space, then try setup again.'
    throw Error(action+' failed. '+advice,{cause:error})
  }finally{
    await rm(work,{recursive:true,force:true,maxRetries:3})
  }
}
