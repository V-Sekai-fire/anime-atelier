// SPDX-FileCopyrightText: 2026 chibifire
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
import {chmodSync,existsSync,mkdirSync,renameSync,rmSync,readFileSync,readdirSync,symlinkSync,statSync,writeFileSync} from 'node:fs'
import {cpSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {basename,dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

import {stageShared} from '../companion/build.mjs'
import {appId,appVersion,feed,metadata,product,slug,root} from './identifiers.mjs'
// Pinned: a new Electron is a change someone reviews, not a surprise in a release.
const electron='45.8.2'

// AppImage packaging runs through the pinned appimagetool, verified against the
// SHA-256 the release publishes. A new appimagetool is a change someone reviews.
const appimageTool={
  version:'1.9.1',
  x64:{file:'appimagetool-x86_64.AppImage',
       sha256:'ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0'},
  arm64:{file:'appimagetool-aarch64.AppImage',
         sha256:'f0837e7448a0c1e4e650a93bb3e85802546e60654ef287576f46c71c126a9158'}
}

const targets={
  linux:{os:'linux',arch:{x64:'x64',arm64:'arm64'},suffix:'linux',tool:'appimage'},
  win32:{os:'win32',arch:{x64:'x64',arm64:'arm64'},suffix:'win32',tool:'zip'},
  darwin:{os:'darwin',arch:{x64:'x64',arm64:'arm64'},suffix:'darwin',tool:'zip'}
}

function arg(name,fallback){
  const at=process.argv.indexOf('--'+name)
  if(at>=0&&process.argv[at+1])return process.argv[at+1]
  return fallback
}

export async function download(url,to){
  const response=await fetch(url,{redirect:'follow'})
  if(!response.ok)throw Error('Download failed '+response.status+' '+url)
  // fetch hands back a web stream; Node's pipeline is what writes it to disk.
  await pipeline(Readable.fromWeb(response.body),createWriteStream(to))
}

export async function sha256(file){
  const {readFile}=await import('node:fs/promises')
  return createHash('sha256').update(await readFile(file)).digest('hex')
}

// The files the running application needs. node_modules is included because the
// Companion's services and the MCP server import real packages.
const carried=['package.json','vite.config.js','src','services','companion','deploy','mcp','electron','public','scripts','node_modules']

// Linux ships an AppImage: the Electron runtime, the staged application and a
// desktop entry in one file, which runs from anywhere without an installer.
async function makeAppImage({work,runtime,artifact,arch}){
  const app=join(work,'AppDir')
  const lib=join(app,'usr','lib','atelier')
  mkdirSync(join(app,'usr','bin'),{recursive:true})
  mkdirSync(lib,{recursive:true})
  const entries=readdirSync(runtime)
  // The flat runtime becomes usr/lib/atelier. Electron looks for its resources
  // and its shared libraries beside the executable, and the official build
  // reaches them through an $ORIGIN runpath, so the two travel together.
  for(const entry of entries)renameSync(join(runtime,entry),join(lib,entry))
  // The launcher is named for Electron; the application is not.
  renameSync(join(lib,'electron'),join(lib,'atelier'))
  chmodSync(join(lib,'atelier'),0o755)
  // Without the setuid bit the sandbox helper cannot start and Electron exits
  // at launch on a system without unprivileged user namespaces.
  if(entries.includes('chrome-sandbox'))chmodSync(join(lib,'chrome-sandbox'),0o4755)
  // What the desktop entry runs. A relative link keeps the AppImage working
  // from the mount point it is given at run time.
  symlinkSync('../lib/atelier/atelier',join(app,'usr','bin','atelier'))
  const appRun=join(app,'AppRun')
  writeFileSync(appRun,'#!/bin/sh\n'+
    'HERE="$(dirname "$(readlink -f \"$0\")")"\n'+
    'exec "$HERE/usr/lib/atelier/atelier" "$@"\n')
  chmodSync(appRun,0o755)
  writeFileSync(join(app,slug+'.desktop'),
    '[Desktop Entry]\n'+
    'Type=Application\n'+
    'Name='+product+'\n'+
    'Comment='+metadata.description+'\n'+
    'Exec='+slug+'\n'+
    'Icon='+slug+'\n'+
    'Categories=Graphics;\n'+
    'Terminal=false\n')
  const icon=join(root,'public',slug+'.png')
  cpSync(icon,join(app,slug+'.png'))

  const tool=appimageTool[arch]
  if(!tool)throw Error('No appimagetool for '+arch)
  const toolFile=join(work,tool.file)
  await download('https://github.com/AppImage/appimagetool/releases/download/'+
    appimageTool.version+'/'+tool.file,toolFile)
  const digest=await sha256(toolFile)
  if(digest!==tool.sha256)throw Error('appimagetool checksum mismatch: '+digest+' != '+tool.sha256)
  chmodSync(toolFile,0o755)
  // A build runner has no FUSE, so the tool unpacks itself and runs from there.
  execFileSync(toolFile,['--appimage-extract-and-run',app,artifact],
    {cwd:work,env:{...process.env,ARCH:arch==='arm64'?'aarch64':'x86_64'}})
  if(!statSync(artifact).size)throw Error('The AppImage is empty: '+artifact)
}

// Everything the three installers share: a verified Electron runtime with the
// editor, the Companion and the staged application inside it, named for the
// product. The callers decide what to wrap it in.
export async function stageApp({platform='win32',arch='x64',out=join(root,'out'),version=appVersion()}={}){
  const target=targets[platform]
  if(!target)throw Error('Unknown platform '+platform)
  if(!target.arch[arch])throw Error('Unknown arch '+arch+' for '+platform)
  const name='electron-v'+electron+'-'+platform+'-'+target.arch[arch]
  const url='https://github.com/electron/electron/releases/download/v'+electron+'/'+name+'.zip'
  const sums='https://github.com/electron/electron/releases/download/v'+electron+'/SHASUMS256.txt'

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
    bundle=join(work,product+'.app')
    renameSync(join(extracted,'Electron.app'),bundle)
    renameSync(join(bundle,'Contents','MacOS','Electron'),join(bundle,'Contents','MacOS',product))
    resources=join(bundle,'Contents','Resources')
    const plist=join(bundle,'Contents','Info.plist')
    // Electron's plist carries no bundle identifier. Without one macOS treats
    // every build as a different application, the Keychain and the TCC
    // permissions reset between updates, and Squirrel cannot replace the app.
    let text=readFileSync(plist,'utf8')
      .replace(/<key>CFBundleExecutable<\/key>[\s\S]*?<string>[^<]*<\/string>/,
               '<key>CFBundleExecutable</key>\n\t<string>'+product+'</string>')
      .replace(/<key>CFBundleName<\/key>[\s\S]*?<string>[^<]*<\/string>/,
               '<key>CFBundleName</key>\n\t<string>'+product+'</string>')
      .replace(/<key>CFBundleDisplayName<\/key>[\s\S]*?<string>[^<]*<\/string>/,
               '<key>CFBundleDisplayName</key>\n\t<string>'+product+'</string>')
    if(text.includes('<key>CFBundleIdentifier</key>')){
      text=text.replace(/<key>CFBundleIdentifier<\/key>[\s\S]*?<string>[^<]*<\/string>/,
                        '<key>CFBundleIdentifier</key>\n\t<string>'+appId+'</string>')
    }else{
      text=text.replace(/<\/dict>\s*$/,'\t<key>CFBundleIdentifier</key>\n\t<string>'+appId+'</string>\n</dict>\n')
    }
    writeFileSync(plist,text)
    if(!text.includes('<string>'+product+'</string>'))throw Error('The macOS plist did not take the new name')
    if(!text.includes('<string>'+appId+'</string>'))throw Error('The macOS plist did not take the bundle identifier')
  }else{
    resources=join(extracted,'resources')
  }

  rmSync(join(resources,'default_app'),{recursive:true,force:true})
  mkdirSync(join(resources,'app'),{recursive:true})
  for(const entry of carried){
    cpSync(join(root,entry),join(resources,'app',basename(entry)),{recursive:true})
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
  cpSync(staged,join(resources,'app'),{recursive:true})
  // The web server resolves ../output/web beside deploy/, so the built editor
  // keeps that name inside the application rather than being flattened into
  // output/.
  mkdirSync(join(resources,'app','output'),{recursive:true})
  cpSync(join(root,'output','web'),join(resources,'app','output','web'),{recursive:true})

  // Electron reads resources/app/package.json for the entry point; the
  // repository's own manifest names the editor package, not the app.
  // What the installed application is, written beside the entry point. The
  // running application reads it to know that it was installed and where its
  // update feed is; a checkout has no such file and does not update itself.
  writeFileSync(join(resources,'app','build.json'),JSON.stringify({
    product,name:slug,version,appId,electron,feed
  },null,2)+'\n')

  writeFileSync(join(resources,'app','package.json'),JSON.stringify({
    name:slug,version,private:true,type:'module',
    main:'electron/'+slug+'.mjs'
  },null,2)+'\n')

  // Linux keeps its flat runtime inside the AppImage; Windows keeps it under
  // app/; macOS keeps its .app.
  if(platform!=='darwin')renameSync(join(work,'extracted'),join(work,'app'))
  const tree=platform==='darwin'?bundle:join(work,'app')
  // Windows ships electron.exe until it is renamed, which leaves the taskbar,
  // the shortcut and the uninstall entry pointing at a name nobody recognises.
  if(platform==='win32'){
    renameSync(join(tree,'electron.exe'),join(tree,slug+'.exe'))
    // Electron shipped the .config sidecar in older releases and no longer
    // does, so it is renamed when it is there and skipped when it is not.
    const config=join(tree,'electron.exe.config')
    if(existsSync(config))renameSync(config,join(tree,slug+'.exe.config'))
  }
  return {tree,work,target,version,arch,electron}
}

export async function packageApp({platform='linux',arch='x64',out=join(root,'out'),version=appVersion()}={}){
  const {tree,work,target}=await stageApp({platform,arch,out,version})
  const artifact=join(out,slug+'-'+version+'-'+platform+'-'+target.arch[arch]+
    (platform==='linux'?'.appimage':'.zip'))

  if(platform==='darwin'){
    execFileSync('zip',['-q','-r',artifact,product+'.app'],{cwd:work})
  }else if(platform==='win32'){
    // The Windows runtime unpacks flat: the executables and DLLs are the root
    // of the archive, with resources/app inside them.
    execFileSync('zip',['-q','-r',artifact,'.','-x','*.zip','SHASUMS256.txt'],{cwd:tree})
  }else{
    await makeAppImage({work,runtime:tree,artifact,arch,target,version})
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
