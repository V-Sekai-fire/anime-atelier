// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Stamp a Windows executable: the product icon and the version resource,
// written straight into the PE's .rsrc section.
//
//   node scripts/stamp-pe.mjs out/atelier.exe --icon public/atelier.ico
//
// rcedit.exe does the same job, but it is a Windows program, so a build on
// Linux or macOS would need wine to run it. This needs nothing but the file.
// The resource tree is read, the icon and version blobs are appended past the
// end of the section, and the directory is rewritten in one pass. The bytes the
// old icon and version occupied stay behind, unreachable, which is what a
// resource compiler leaves behind too.
import {execFileSync} from 'node:child_process'
import {mkdirSync,renameSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// The PE editor is the one electron-builder uses: resedit over pe-library, in
// JavaScript, so a build on any platform stamps the executable without wine or
// a Windows runner. Both are pinned and verified like the other tools.
const packages={
  resedit:{version:'3.1.1',sha256:'11bbe2a8b75f7f57f15eaa18af4c0bcb124c60a1b9b7672d2d4255944a4bd15e'},
  'pe-library':{version:'2.0.3',sha256:'a0e56f1c62c6e813458923c8936e57e36f23a2075708e41c73e536448c428dd1'}
}

async function library(work){
  const {download,sha256}=await import('./package-app.mjs')
  const modules=join(work,'node_modules')
  mkdirSync(modules,{recursive:true})
  for(const [name,pin] of Object.entries(packages)){
    const file=name+'-'+pin.version+'.tgz'
    const tgz=join(work,file)
    await download('https://registry.npmjs.org/'+name+'/-/'+file,tgz)
    const digest=await sha256(tgz)
    if(digest!==pin.sha256)throw Error(name+' checksum mismatch: '+digest+' != '+pin.sha256)
    execFileSync('tar',['-xzf',tgz,'-C',modules])
    // The tarball holds package/; the importer resolves bare specifiers from
    // node_modules, so the directory has to carry the package's name. A rebuild
    // replaces it rather than failing on a directory that is already there.
    rmSync(join(modules,name),{recursive:true,force:true})
    renameSync(join(modules,'package'),join(modules,name))
  }
  return import('file://'+join(modules,'resedit','dist','index.js'))
}
// Stamp one executable: the product icon and the version strings.
//
//   node scripts/stamp-pe.mjs out/atelier.exe --icon public/atelier.ico
export async function stamp(buffer,{icon,product,version,company,description,originalFilename,work}){
  const {NtExecutable,NtExecutableResource,Resource,Data}=await library(work)
  const executable=NtExecutable.from(buffer)
  const resources=NtExecutableResource.from(executable)
  const found=Resource.VersionInfo.fromEntries(resources.entries)
  const info=found.length?found[0]:Resource.VersionInfo.createEmpty()
  // en-US with the default code page, which is what Windows shows for a
  // product with no other language.
  const languages=info.getAllLanguagesForStringValues()
  const language=languages.length?languages[0]:{lang:0x0409,codepage:1200}
  info.setStringValues(language,{
    CompanyName:company,
    FileDescription:description,
    FileVersion:version,
    InternalName:originalFilename,
    OriginalFilename:originalFilename,
    ProductName:product,
    ProductVersion:version
  })
  info.setFileVersion(version)
  info.setProductVersion(version)
  info.setStringValues(language,{FileVersion:version})
  info.outputToResourceEntries(resources.entries)

  const file=Data.IconFile.from(Buffer.from(icon))
  Resource.IconGroupEntry.replaceIconsForResource(resources.entries,1,language.lang,
    file.icons.map(entry=>entry.data))
  resources.outputResource(executable)
  return Buffer.from(executable.generate())
}

const target=process.argv[2]
if(target&&target.endsWith('.exe')){
  const icon=process.argv[process.argv.indexOf('--icon')+1]
  const work=process.env.ATELIER_WORK||join(process.cwd(),'tmp','stamp')
  mkdirSync(work,{recursive:true})
  const buffer=readFileSync(target)
  const before=buffer.length
  const stamped=await stamp(buffer,{
    icon:readFileSync(icon),
    product:process.env.ATELIER_PRODUCT||'Anime Atelier',
    version:process.env.ATELIER_VERSION||'0.1.0',
    company:process.env.ATELIER_BRAND||'chibifire',
    description:'Anime Atelier editor and Companion',
    originalFilename:'atelier.exe',
    work
  })
  writeFileSync(target,stamped)
  console.log(target+' stamped ('+before+' -> '+stamped.length+' bytes)')
}
