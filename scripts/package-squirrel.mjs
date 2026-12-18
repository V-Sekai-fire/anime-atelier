// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// The installers, in the shape Discord ships: one file per platform that puts
// the application under the user's own profile and replaces it in place.
//
//   node scripts/package-squirrel.mjs --platform win32 --arch x64
//   node scripts/package-squirrel.mjs --platform all
//
// Windows is Squirrel.Windows. The bootstrapper installs the runtime into
// % LOCALAPPDATA%\atelier\app-<version>, leaves Update.exe beside it and writes
// a RELEASES file; Update.exe applies the next release the same way.
//
// macOS is Squirrel.Mac, which Electron already carries. An update is the .app
// zipped and a feed of JSON that says where to download it, so this builds the
// ZIP and the feed rather than an installer.
//
// Linux has no maintained Squirrel updater. The AppImage stays the single file
// and a .deb is built beside it, installed under /usr/lib/atelier.
import {execFileSync} from 'node:child_process'
import {chmodSync,cpSync,existsSync,lstatSync,mkdirSync,readdirSync,renameSync,rmSync,statSync,writeFileSync,readFileSync,symlinkSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {strToU8,zipSync} from 'fflate'

import {appId,appVersion,feed,metadata,product,root,slug} from './identifiers.mjs'
import {download,packageApp,sha256,stageApp} from './package-app.mjs'

// The Squirrel toolchain ships inside this package: the release CLI, the Mono
// build of the same CLI, the Setup.exe bootstrapper and rcedit. Pinned and
// verified against the SHA-256 the npm tarball publishes, like every other
// downloaded tool.
const squirrel={version:'5.4.0',sha256:'47af97b326224acce783b4bceb5b53e4bd275e76eaf08fe20ffe3eb19480adb1'}

const arches={linux:{x64:'amd64',arm64:'arm64'},darwin:{x64:'x64',arm64:'arm64'},win32:{x64:'x64',arm64:'arm64'}}

function arg(name,fallback){
  const at=process.argv.indexOf('--'+name)
  if(at>=0&&process.argv[at+1])return process.argv[at+1]
  return fallback
}

// The installers land beside the archives, each with the checksum the release
// publishes next to it.
async function publish(out,file,directory){
  const artifact=join(out,file)
  if(!statSync(artifact).size)throw Error('The artifact is empty: '+artifact)
  writeFileSync(artifact+'.sha256',(await sha256(artifact))+'  '+file+'\n')
  console.log(artifact+' ('+statSync(artifact).size+' bytes)')
  return {file,url:feed+'/'+directory+'/'+file,sha256:await sha256(artifact),size:statSync(artifact).size}
}

async function toolchain(work){
  const file=`electron-winstaller-${squirrel.version}.tgz`
  const tgz=join(work,file)
  await download('https://registry.npmjs.org/electron-winstaller/-/'+file,tgz)
  const digest=await sha256(tgz)
  if(digest!==squirrel.sha256)throw Error('Squirrel toolchain checksum mismatch: '+digest+' != '+squirrel.sha256)
  const dir=join(work,'squirrel')
  mkdirSync(dir,{recursive:true})
  execFileSync('tar',['-xzf',tgz,'-C',dir])
  return join(dir,'package','vendor')
}

// Every file the application needs, as paths relative to the staged runtime.
function collect(dir,prefix=''){
  const found=[]
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const name=prefix?prefix+'/'+entry.name:entry.name
    if(entry.isDirectory())found.push(...collect(join(dir,entry.name),name))
    // A symlink counts as a file: the deb's launcher is one, and reading it
    // follows the link to the runtime it points at.
    else if(entry.isFile()||entry.isSymbolicLink())found.push([name,join(dir,entry.name)])
    else throw Error('Unexpected entry in the staged application: '+name)
  }
  return found
}

// The package metadata Squirrel reads. The id is the install folder and the
// title is what Windows shows on the shortcut and in Programs and Features.
export function nuspec(version){
  const escape=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  return '<?xml version="1.0" encoding="utf-8"?>\n'+
'<package xmlns="http://schemas.microsoft.com/packaging/2010/07/nuspec.xsd">\n'+
'  <metadata>\n'+
'    <id>'+escape(metadata.id)+'</id>\n'+
'    <title>'+escape(metadata.title)+'</title>\n'+
'    <version>'+escape(version)+'</version>\n'+
'    <authors>'+escape(metadata.authors)+'</authors>\n'+
'    <owners>'+escape(metadata.owners)+'</owners>\n'+
'    <requireLicenseAcceptance>false</requireLicenseAcceptance>\n'+
'    <description>'+escape(metadata.description)+'</description>\n'+
'    <copyright>'+escape(metadata.copyright)+'</copyright>\n'+
'  </metadata>\n'+
'  <files>\n'+
'    <file src="**" target="lib\\net45" />\n'+
'  </files>\n'+
'</package>\n'
}

// The NuGet package Squirrel installs from: the metadata at the root and the
// whole runtime under lib/net45, which is where Squirrel looks for the
// executable.
export function nupkgBuffer({tree,version}){
  const entries={[metadata.id+'.nuspec']:strToU8(nuspec(version))}
  for(const [name,file] of collect(tree))entries['lib/net45/'+name]=readFileSync(file)
  return zipSync(entries,{level:6,memoize:true})
}

// Windows: the runtime becomes a NuGet package, and Squirrel turns that into
// the bootstrapper, the release packages and the RELEASES file.
async function windows({tree,version,work,out,arch}){
  const vendor=await toolchain(work)
  // The icon is a build input rather than a committed file, like the images
  // the web build emits. Generating it keeps the source audit honest.
  const icon=join(root,'public',slug+'.ico')
  if(!existsSync(icon))buildIcon()
  const exe=join(tree,slug+'.exe')
  // Squirrel launches the executable by name, so the runtime has to be named
  // for the product before the package is built.
  if(!readdirSync(tree).includes(slug+'.exe'))throw Error(' The staged runtime has no '+slug+'.exe'.trim())
  // The icon and the version go into the executable itself, so the taskbar,
  // the shortcut and the Details tab all agree. This is a JavaScript PE edit,
  // so it runs the same way on every platform.
  const stamped=await stamp(readFileSync(exe),{
    icon:readFileSync(icon),
    product:metadata.title,
    version,
    company:metadata.owners,
    description:metadata.description,
    originalFilename:slug+'.exe',
    work
  })
  writeFileSync(exe,stamped)
  // The icon travels with the application so the shortcut can point at it even
  // when the executable was not stamped on Windows.
  cpSync(icon,join(tree,slug+'.ico'))
  const nupkg=join(work,metadata.id+'-'+version+'.nupkg')
  writeFileSync(nupkg,nupkgBuffer({tree,version}))

  const release=join(work,'release')
  rmSync(release,{recursive:true,force:true})
  mkdirSync(release,{recursive:true})
  const cli=process.platform==='win32'?join(vendor,'Squirrel.exe'):join(vendor,'Squirrel-Mono.exe')
  const args=['--releasify',nupkg,'--releaseDir',release,'--setupIcon',icon,'--no-msi',
              '--baseUrl',feed+'/windows']
  // The CLI is a .NET program: it runs as itself on Windows and under Mono
  // everywhere else, which is how the same script builds on any runner.
  execFileSync(process.platform==='win32'?cli:'mono',[...(process.platform==='win32'?[]:[cli]),...args],
               {stdio:'inherit'})

  const setup=join(out,slug+'-'+version+'-setup.exe')
  rmSync(setup,{force:true})
  renameSync(join(release,'Setup.exe'),setup)
  for(const name of readdirSync(release)){
    if(name==='RELEASES'||name.endsWith('.nupkg')){
      rmSync(join(out,name),{force:true})
      renameSync(join(release,name),join(out,name))
    }
  }
  const rows=[await publish(out,slug+'-'+version+'-setup.exe','windows')]
  for(const name of readdirSync(out)){
    if(name.startsWith(metadata.id+'-'+version)&&name.endsWith('.nupkg'))rows.push(await publish(out,name,'windows'))
  }
  rows.push(await publish(out,'RELEASES','windows'))
  return rows
}

// macOS: Squirrel.Mac installs a ZIP holding the .app and reads a feed that
// says where the ZIP is. Electron carries the framework, so the app only has
// to be zipped with its executable bits intact and described.
async function macos({tree,version,work,out,arch}){
  const zip=join(out,slug+'-'+version+'-mac-'+arch+'.zip')
  // zip adds to an archive that already exists, so a rebuild would carry the
  // previous bundle as well.
  rmSync(zip,{force:true})
  execFileSync('zip',['-q','-r',zip,basename(tree)],{cwd:dirname(tree)})
  const rows=[await publish(out,basename(zip),'mac')]
  const entry={
    url:feed+'/mac/'+basename(zip),
    name:version,
    // Squirrel.Mac compares versions, not dates; the date is for people.
    pub_date:statSync(zip).mtime.toISOString(),
    sha256:await sha256(zip),
    size:statSync(zip).size
  }
  const feedFile=slug+'-'+version+'-mac-'+arch+'.json'
  writeFileSync(join(out,feedFile),JSON.stringify(entry,null,2)+'\n')
  console.log(join(out,feedFile))
  rows.push({file:feedFile,url:feed+'/mac/'+feedFile,sha256:await sha256(join(out,feedFile)),size:statSync(join(out,feedFile)).size})
  return rows
}

// Linux: the AppImage is the single file. The .deb puts the same runtime where
// the filesystem expects it, with the sandbox helper owned by root.
async function linux({tree,version,work,out,arch}){
  const stage=join(work,'deb')
  const lib=join(stage,'usr','lib',slug)
  mkdirSync(lib,{recursive:true})
  for(const entry of readdirSync(tree))renameSync(join(tree,entry),join(lib,entry))
  renameSync(join(lib,'electron'),join(lib,slug))
  chmodSync(join(lib,slug),0o755)
  const desktop=join(stage,'usr','share','applications',slug+'.desktop')
  mkdirSync(dirname(desktop),{recursive:true})
  writeFileSync(desktop,'[Desktop Entry]\n'+
    'Type=Application\n'+
    ' Name='+product+'\n'+
    ' Comment='+metadata.description+'\n'+
    ' Exec='+slug+'\n'+
    ' Icon='+slug+'\n'+
    ' Categories=graphics;\n'+
    ' Terminal=false\n')
  const icons=join(stage,'usr','share','icons','hicolor','512x512','apps')
  mkdirSync(icons,{recursive:true})
  cpSync(join(root,'public',slug+'.png'),join(icons,slug+'.png'))
  mkdirSync(join(stage,'usr','bin'),{recursive:true})
  // A relative link keeps the launcher working wherever the tree is installed.
  symlinkSync('../lib/'+slug+'/'+slug,join(stage,'usr','bin',slug))

  const control=join(stage,'DEBIAN')
  mkdirSync(control,{recursive:true})
  const installed=Math.round(collect(stage).reduce((total,[,file])=>total+lstatSync(file).size,0)/1024)
  writeFileSync(join(control,'control'),'Package: '+metadata.id+'\n'+
    ' Version: '+version+'\n'+
    ' Section: graphics\n'+
    ' Priority: optional\n'+
    ' Architecture: '+arches.linux[arch]+'\n'+
    ' Maintainer: '+metadata.owners+' <'+new URL(feed).hostname+'>\n'+
    ' Installed-Size: '+installed+'\n'+
    ' Homepage: '+new URL(feed).origin+'\n'+
    ' Description: '+metadata.title+'\n'+
    ' '+metadata.description+'\n')
  // The sandbox helper has to be root-owned and setuid before Chromium will
  // start it, which a file copied by dpkg is not.
  writeFileSync(join(control,'postinst'),'#!/bin/sh\n'+
    'set -e\n'+
    'chown root:root /usr/lib/'+slug+'/chrome-sandbox\n'+
    'chmod 4755 /usr/lib/'+slug+'/chrome-sandbox\n')
  chmodSync(join(control,'postinst'),0o755)

  const deb=join(out,slug+'-'+version+'-linux-'+targetArch(arch)+'.deb')
  // ar appends to an archive that already exists, so a rebuild would stack a
  // second copy of the tree inside the first.
  rmSync(deb,{force:true})
  const data=join(work,'data.tar.xz')
  const controlTar=join(work,'control.tar.xz')
  execFileSync('tar',['-cJf',data,'-C',stage,'.'])
  execFileSync('tar',['-cJf',controlTar,'-C',stage,'DEBIAN'])
  writeFileSync(join(work,'debian-binary'),'2.0\n')
  execFileSync('ar',['qc',deb,join(work,'debian-binary'),controlTar,data],{cwd:work})
  return [await publish(out,basename(deb),'linux')]
}

function targetArch(arch){return arches.linux[arch]}

export async function packageSquirrel({platform='win32',arch='x64',out=join(root,'out'),version=appVersion()}={}){
  const {tree,work}=await stageApp({platform,arch,out,version})
  let rows
  if(platform==='win32')rows=await windows({tree,version,work,out,arch})
  else if(platform==='darwin')rows=await macos({tree,version,work,out,arch})
  else if(platform==='linux')rows=await linux({tree,version,work,out,arch})
  else throw Error('Unknown platform '+platform)
  rmSync(work,{recursive:true,force:true})
  return rows
}

// Every release file, where it will be served from and what it should hash to.
// A deploy step uploads this set; the Windows client reads RELEASES and the
// macOS client reads the JSON beside its ZIP, both from the same origin.
async function writeFeed(out,version,rows){
  const manifest={
    version,
    brand:'chibifire',
    product,
    appId,
    feed,
    files:rows
  }
  const file='atelier-'+version+'-updates.json'
  writeFileSync(join(out,file),JSON.stringify(manifest,null,2)+'\n')
  console.log(join(out,file))
  return join(out,file)
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const platform=arg('platform','win32')
  const arch=arg('arch','x64')
  const out=arg('out',join(root,'out'))
  const version=arg('version',appVersion())
  const rows=[]
  if(platform==='all'){
    for(const name of ['linux','darwin','win32'])rows.push(...await packageSquirrel({platform:name,arch,out,version}))
  }else{
    rows.push(...await packageSquirrel({platform,arch,out,version}))
  }
  await writeFeed(out,version,rows)
}
