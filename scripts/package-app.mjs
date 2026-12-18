// SPDX-License-Identifier: MIT
// Build the desktop application for one platform: the official Electron
// runtime, the editor bundle and the Companion in one archive.
//
//   node scripts/package-app.mjs --platform linux --arch x64
//
// Run `npm ci` and `npm run build:web` first; this script packs what they made.
// Electron's own SHA256SUMS.txt verifies the runtime, so a tampered download
// fails here instead of shipping.
import {createWriteStream} from 'node:fs'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {chmodSync,mkdirSync,renameSync,rmSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

import {stageShared} from '../companion/build.mjs'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
// Pinned: a new Electron is a change someone reviews, not a surprise in a release.
const electron='45.8.2'

const targets={
  linux:{os:'linux',arch:{x64:'x64',arm64:'arm64'},suffix:'linux',tool:'tar'},
  win32:{os:'win32',arch:{x64:'x64',arm64:'arm64'},suffix:'win32',tool:'zip'},
  darwin:{os:'darwin',arch:{x64:'x64',arm64:'arm64'},suffix:'darwin',tool:'zip'}
}

function arg(name,fallback){
  const at=process.argv.indexOf('--'+name)
  if(at>=0&&process.argv[at+1])return process.argv[at+1]
  return fallback
}

async function download(url,to){
  const response=await fetch(url,{redirect:'follow'})
  if(!response.ok)throw Error('Download failed '+response.status+' '+url)
  // fetch hands back a web stream; Node's pipeline is what writes it to disk.
  await pipeline(Readable.fromWeb(response.body),createWriteStream(to))
}

async function sha256(file){
  const {readFile}=await import('node:fs/promises')
  return createHash('sha256').update(await readFile(file)).digest('hex')
}

// The files the running application needs. node_modules is included because the
// Companion's services and the MCP server import real packages.
const carried=['package.json','vite.config.js','src','services','companion','deploy','mcp','electron','public','scripts','node_modules']

export async function packageApp({platform='linux',arch='x64',out=join(root,'out')}={}){
  const target=targets[platform]
  if(!target)throw Error('Unknown platform '+platform)
  if(!target.arch[arch])throw Error('Unknown arch '+arch+' for '+platform)
  const version=target.arch[arch]==='x64'?electron:electron
  const name='electron-v'+version+'-'+platform+'-'+target.arch[arch]
  const url='https://github.com/electron/electron/releases/download/v'+version+'/'+name+'.zip'
  const sums='https://github.com/electron/electron/releases/download/v'+version+'/SHASUMS256.txt'

  mkdirSync(out,{recursive:true})
  const work=join(out,'.work-'+name)
  rmSync(work,{recursive:true,force:true})
  mkdirSync(work,{recursive:true})

  const zip=join(work,name+'.zip')
  await download(url,zip)
  const sumsFile=join(work,'SHASUMS256.txt')
  await download(sums,sumsFile)
  const {readFile}=await import('node:fs/promises')
  // Electron writes "<hash> *<file>"; the hash comes first and the binary
  // marker is part of the file name unless it is stripped.
  const expected=(await readFile(sumsFile,'utf8')).split('\n')
    .map(line=>line.trim().split(/\s+/))
    .filter(fields=>fields.length>=2)
    .map(([hash,file])=>[file.replace(/^\*/,''),hash])
    .find(([file])=>file===name+'.zip')
  if(!expected)throw Error('Electron did not publish a checksum for '+name+'.zip')
  const actual=await sha256(zip)
  if(actual!==expected[1])throw Error('Electron checksum mismatch: '+actual+' != '+expected[1])

  execFileSync('unzip',['-q',zip,'-d',join(work,'extracted')])
  const extracted=join(work,'extracted')

  // macOS unpacks a single .app; the other two unpack a flat runtime.
  let bundle=extracted
  let resources
  if(platform==='darwin'){
    bundle=join(work,'Humanoit.app')
    renameSync(join(extracted,' Electron.app'.trim()),bundle)
    renameSync(join(bundle,'Contents','MacOS',' Electron'.trim()),join(bundle,'Contents','MacOS','Humanoit'))
    resources=join(bundle,'Contents','Resources')
    const plist=join(bundle,'Contents','Info.plist')
    const text=readFileSync(plist,'utf8')
      .replace(/<key>CFBundleExecutable<\/key>[\s\S]*?<string>[^<]*<\/string>/,
               '<key>CFBundleExecutable</key>\n\t<string>humanoit</string>')
      .replace(/<key>CFBundleName<\/key>[\s\S]*?<string>[^<]*<\/string>/,
               '<key>CFBundleName</key>\n\t<string>Humanoit</string>')
      .replace(/<key>CFBundleDisplayName<\/key>[\s\S]*?<string>[^<]*<\/string>/,
               '<key>CFBundleDisplayName</key>\n\t<string>Humanoit</string>')
    writeFileSync(plist,text)
    if(!text.includes('<string>Humanoit</string>'))throw Error('The macOS plist did not take the new name')
  }else{
    resources=join(extracted,'resources')
  }

  rmSync(join(resources,'default_app'),{recursive:true,force:true})
  mkdirSync(join(resources,'app'),{recursive:true})
  for(const entry of carried){
    execFileSync('cp',['-a',join(root,entry),join(resources,'app')])
  }

  // The Companion's own build stages an allowlisted tree — no dev dependencies,
  // no build scripts, no credentials a checkout might carry — and bundles the
  // MCP server. Overlay it so the app runs that, not the working tree.
  const staged=join(work,'companion-stage')
  await stageShared(staged)
  rmSync(join(resources,'app','companion'),{recursive:true,force:true})
  rmSync(join(resources,'app','services'),{recursive:true,force:true})
  // The trailing /. copies the stage's contents into the app, not the stage
  // directory itself as a subdirectory.
  execFileSync('cp',['-a',staged+'/.',join(resources,'app')])
  // The web server resolves ../output/web beside deploy/, so the built editor
  // keeps that name inside the application rather than being renamed.
  mkdirSync(join(resources,'app','output'),{recursive:true})
  execFileSync('cp',['-a',join(root,'output','web'),join(resources,'app','output')])

  // Electron reads resources/app/package.json for the entry point; the
  // repository's own manifest names the editor package, not the app.
  writeFileSync(join(resources,'app','package.json'),JSON.stringify({
    name:'humanoit',version:'0.1.0',private:true,type:'module',
    main:'electron/humanoit.mjs'
  },null,2)+'\n')

  const artifact=join(out,'humanoit-'+version+'-'+platform+'-'+target.arch[arch]+
    (platform==='darwin'?'.zip':platform==='win32'?'.zip':'.tar.gz'))
  // Linux and Windows keep the flat runtime under app/; macOS keeps its .app.
  if(platform!=='darwin')renameSync(join(work,'extracted'),join(work,'app'))

  if(platform==='darwin'){
    execFileSync('zip',['-q','-r',artifact,'Humanoit.app'.replace(/^ /,'')],{cwd:work})
  }else if(platform==='win32'){
    // The Windows runtime unpacks flat: the executables and DLLs are the root
    // of the archive, with resources/app inside them.
    execFileSync('zip',['-q','-r',artifact,'.','-x','*.zip','SHASUMS256.txt'],{cwd:join(work,'app')})
  }else{
    execFileSync('tar',['-czf',artifact,'-C',work,'app'],{cwd:work})
  }
  rmSync(work,{recursive:true,force:true})
  const bytes=statSync(artifact).size
  writeFileSync(artifact+'.sha256',(await sha256(artifact))+'  '+artifact.slice(out.length+1)+'\n')
  console.log(artifact+' ('+bytes+' bytes)')
  return artifact
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  await packageApp({platform:arg('platform','linux'),arch:arg('arch','x64'),out:arg('out',join(root,'out'))})
}
