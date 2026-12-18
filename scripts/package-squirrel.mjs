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
import {chmodSync,cpSync,lstatSync,mkdirSync,readdirSync,renameSync,rmSync,statSync,writeFileSync,readFileSync,symlinkSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {strToU8,zipSync} from 'fflate'

import {appId,appVersion,feed,maintainer,metadata,product,root,site,slug} from './identifiers.mjs'
import {download,packageApp,sha256,stageApp} from './package-app.mjs'
import {buildIcon} from './make-icon.mjs'
import {buildRpm,writeRpm} from './make-rpm.mjs'
import {stamp} from './stamp-pe.mjs'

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

// The Authenticode parameters for Squirrel's signtool. A build with no
// certificate produces an unsigned package, which installs and updates the
// same way; Windows only prompts on first run.
//
//   ATELIER_WINDOWS_PFX      path to the .pfx or .p12
//   ATELIER_WINDOWS_PASSWORD its password
//   ATELIER_WINDOWS_TIMESTAMP  the RFC 3161 authority, default DigiCert
//   ATELIER_WINDOWS_ALGORITHM  default sha256
export function signingParameters(env=process.env){
  if(!env.ATELIER_WINDOWS_PFX)return null
  const pfx=resolve(env.ATELIER_WINDOWS_PFX)
  if(!existsSync(pfx))throw Error('The signing certificate is not at '+pfx)
  const algorithm=env. ATELIER_WINDOWS_ALGORITHM||'sha256'
  const stamp=env. ATELIER_WINDOWS_TIMESTAMP||'http://timestamp.digicert.com'
  const password=env. ATELIER_WINDOWS_PASSWORD||''
  // /a takes the strongest algorithm the certificate supports; /tr and /td add
  // the timestamp so the signature outlives the certificate.
  return ['/a',`/fd ${algorithm}`,`/tr ${stamp}`,`/td ${algorithm}`,`/f ${pfx}`,`/p ${password}`].join(' ')
}

// Windows: the runtime becomes a NuGet package, and Squirrel turns that into
// the bootstrapper, the release packages and the RELEASES file.
async function windows({tree,version,work,out,arch}){
  const vendor=await toolchain(work)
  const icon=join(root,'public',slug+'.ico')
  const exe=join(tree,slug+'.exe')
  // Squirrel launches the executable by name, so the runtime has to be named
  // for the product before the package is built.
  if(!readdirSync(tree).includes(slug+'.exe'))throw Error('The staged runtime has no '+slug+'.exe')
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
  // Squirrel hands these to signtool unchanged and signs the bootstrapper and
  // the executables in the package. Without a certificate the update still
  // works; Windows only warns on first run. The timestamp is what keeps the
  // signature valid after the certificate expires.
  const signing=signingParameters()
  if(signing)args.push('--signWithParams',signing)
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
// The macOS signing and notarisation. Apple's tools run on macOS, so a build
// elsewhere leaves the bundle unsigned and says so rather than failing.
//
//   ATELIER_MACOS_IDENTITY      the codesign identity, e.g. "Developer ID Application: …"
//   ATELIER_MACOS_KEYCHAIN_PROFILE  the notarytool profile name
//   ATELIER_MACOS_TEAM_ID       optional, for the notarytool submission
function macosSigning(env=process.env){
  return {
    identity:env. ATELIER_MACOS_IDENTITY||null,
    profile:env.ATELIER_MACOS_KEYCHAIN_PROFILE||null,
    team:env. ATELIER_MACOS_TEAM_ID||null
  }
}

async function macos({ tree,version,work,out,arch}){
  const zip=join(out,slug+'-'+version+'-mac-'+arch+'.zip')
  // zip adds to an archive that already exists, so a rebuild would carry the
  // previous bundle as well.
  const signing=macosSigning()
  const bundle=join(work,'signed', basename(tree))
  if(signing.identity){
    if(process.platform!=='darwin')
      throw Error('macOS signing needs a Mac; ATELIER_MACOS_IDENTITY is set')
    mkdirSync(dirname(bundle),{recursive:true})
    cpSync(tree,bundle,{recursive:true})
    // --options runtime is what a notarised app needs, and --timestamp keeps
    // the signature valid after the certificate expires.
    execFileSync('codesign',['--deep','--force','--options','runtime','--timestamp',
      '--sign',signing.identity,bundle],{stdio:'inherit'})
  }
  const source=signing.identity?bundle:tree
  rmSync(zip,{force:true})
  execFileSync('zip',['-q','-r','--symlinks',zip,basename(source)],{cwd:dirname(source)})

  // Notarise the ZIP Squirrel.Mac will download, then staple the ticket onto
  // the bundle so an updated app can be verified offline.
  if(signing.profile&&process.platform==='darwin'){
    const submit=['notarytool','submit',zip,'--keychain-profile',signing.profile,'--wait']
    if(signing.team)submit.push('--team-id', signing.team)
    execFileSync('xcrun',submit,{stdio:'inherit'})
    const staple=join(work,'stapled')
    mkdirSync(staple,{recursive:true})
    execFileSync('unzip',['-q',zip,'-d',staple])
    execFileSync('xcrun',['stapler','staple',join(staple,basename(source))],{stdio:'inherit'})
    execFileSync('xcrun',['stapler','validate',join(staple,basename(source))],{stdio:'inherit'})
    rmSync(zip,{force:true})
    execFileSync('zip',['-q','-r','--symlinks',zip,basename(source)],{cwd:staple})
  }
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
    ' Maintainer: '+maintainer+'\n'+
    ' Installed-Size: '+installed+'\n'+
    ' Homepage: '+site+'\n'+
    ' Description: '+metadata.title+'\n'+
    ' '+metadata.description+'\n')
  // The sandbox helper has to be root-owned and setuid before Chromium will
  // start it, which a file copied by dpkg is not.
  writeFileSync(join(control,'postinst'),'#!/bin/sh\n'+
    'set -e\n'+
    'chown root:root /usr/lib/'+slug+'/chrome-sandbox\n'+
    'chmod 4755 /usr/lib/'+slug+'/chrome-sandbox\n')
  chmodSync(join(control,'postinst'),0o755)
  // RPM takes the scriptlet as a header string, so the same file is read back.
  writeFileSync(join(work,'postinst.sh'),readFileSync(join(control,'postinst')))

  const deb=join(out,slug+'-'+version+'-linux-'+targetArch(arch)+'.deb')
  // ar appends to an archive that already exists, so a rebuild would stack a
  // second copy of the tree inside the first.
  rmSync(deb,{force:true})
  const data=join(work,'data.tar.xz')
  const controlTar=join(work,'control.tar.xz')
  // The control tarball is made while the control directory is still in the
  // tree, and the directory leaves it before the data tarball is written.
  // Left in, dpkg unpacks it at the root of the file system: a directory that
  // belongs to no package and is removed by none.
  execFileSync('tar',['-cJf',controlTar,'-C',stage,'DEBIAN'])
  rmSync(join(stage,'DEBIAN'),{recursive:true,force:true})
  execFileSync('tar',['-cJf',data,'-C',stage,'.'])
  writeFileSync(join(work,'debian-binary'),'2.0\n')
  execFileSync('ar',['qc',deb,join(work,'debian-binary'),controlTar,data],{cwd:work})

  // The .rpm is the same tree in the Fedora container: a lead, a signature
  // header, a main header and a cpio payload. It carries no control directory,
  // and the staged tree no longer holds one.
  const built=buildRpm({stage,version,arch:rpmArch(arch),
    product:metadata.id,
    summary:metadata.title,description:metadata.description,
    maintainer:maintainer,
    license:metadata.license,
    postin:readFileSync(join(work,'postinst.sh'),'utf8')})
  const rpm=join(out,slug+'-'+version+'-1.'+rpmArch(arch)+'.rpm')
  rmSync(rpm,{force:true})
  writeRpm(rpm,built)
  return [await publish(out,basename(deb),'linux'),
          await publish(out,basename(rpm),'linux')]
}

function targetArch(arch){return arches.linux[arch]}

// Debian and RPM name the same machines differently.
function rpmArch(arch){return arch==='arm64'?'aarch64':'x86_64'}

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
  // The installers write beside this path and zip runs from a working directory
  // inside it, so a relative --out has to become absolute before either starts.
  const out=resolve(arg('out',join(root,'out')))
  const version=arg('version',appVersion())
  const rows=[]
  if(platform==='all'){
    for(const name of ['linux','darwin','win32'])rows.push(...await packageSquirrel({platform:name,arch,out,version}))
  }else{
    rows.push(...await packageSquirrel({platform,arch,out,version}))
  }
  await writeFeed(out,version,rows)
}
