// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Bring the tree into the REUSE specification: a license text per license in
// LICENSES/, a header in every text file, and a DEP-5 entry for everything a
// header cannot go in — images, archives and the third-party trees.
//
//   node scripts/reuse.mjs --init    add what is missing
//   node scripts/reuse.mjs --check   report what is still missing
//
// The repository's own code is MIT. The third-party trees keep the licenses
// their publishers chose, which is what LICENSES.md used to describe in prose.
import {execFileSync} from 'node:child_process'
import {copyFileSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {dirname,extname,join,relative,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const YEAR=2026
const OWNER='chibifire'
const init=process.argv.includes('--init')

// Files that carry a header. A binary or a generated bundle takes a DEP-5 entry
// instead, because a header inside an image is not readable by anything.
const textable=new Set(['.js','.mjs','.cjs','.ts','.tsx','.css','.scss','.py','.sh','.json','.yml','.yaml','.html','.htm','.svg','.txt','.md','.nix','.nsi'])
// The trees that belong to someone else. Their licenses are in LICENSES/ and
// the DEP-5 entry names the path, so no header is added over their text.
// A pinned download list is data: the setup script parses its first line as a URL.
const dataFiles=['services/character-tools/','services/hair-python/','services/voice-python/']

const foreign={
  'public/licenses/':'LicenseRef-proprietary-notice',
  'public/hair-solver/':'Apache-2.0',
  'public/thumbs/':'LicenseRef-generated-artwork',
  'public/body/':'MIT',
  'public/hair-bust/':'MIT',
  'src/app/nixie/':'MIT',
  'public/studio/':'LicenseRef-proprietary-notice'
}

function licenseFor(path){
  if(dataFiles.some(prefix=>path.startsWith(prefix)))return {license:'MIT',prefix:dataFiles[0].trim()}
  for(const [prefix,license] of Object.entries(foreign)){
    if(path.startsWith(prefix))return {license,prefix}
  }
  return {license:'MIT',prefix:null}
}

// The comment style a file accepts. JSON takes no in-file comment, so those
// get a .license sidecar, which the specification allows.
function comment(extension){
  if(extension==='.html'||extension==='.htm'||extension==='.svg'||extension==='.md')return ['<!--','-->']
  if(extension==='.css'||extension==='.scss')return ['/*','*/']
  if(['.py','.py','.sh','.yml','.yaml','.nix','.nsi','.txt'].includes(extension))return ['#','']
  return ['//','']
}

function header(path){
  const {license}=licenseFor(path)
  const [ open,close]=comment(extname(path))
  const line=text=>open+' '+text+(close?' '+close:'')
  return line('SPDX-FileCopyrightText: '+YEAR+' '+ OWNER)+'\n'+
          line('SPDX-License-Identifier: '+license)+'\n'
}

// A sidecar carries the same two lines for a file that cannot hold a comment.
function sidecarText(path){
  const {license}=licenseFor(path)
  return 'SPDX-FileCopyrightText: '+YEAR+' '+ OWNER+'\n'+
         ' SPDX-License-Identifier: '+license+'\n'
}

// Remove the SPDX lines a previous run wrote, and the blank line after them,
// so a rerun does not stack headers.
function strip(text){
  const lines=text.split('\n')
  let start=0
  if(lines[0].startsWith('#!'))start=1
  while(start<lines.length&&/^\s*(<!--\s*)?#?\s*\/\/?\s*SPDX-(FileCopyrightText|License-Identifier)/.test(lines[start]))start++
  return lines.slice(start).join('\n')
}

function tracked(){
  return execFileSync('git',['ls-files'],{cwd:root,encoding:'utf8'}).split('\n').filter(Boolean)
}

function hasHeader(path){
  try{
    const head=readFileSync(join(root,path)).subarray(0,4096).toString('utf8')
    return head.includes(' SPDX-License-Identifier:')||head.includes('SPDX-FileCopyrightText:')
  }catch{return false}
}

// The header this script writes, so a rerun recognises its own work.
function ourHeader(path){
  try{
    return readFileSync(join(root,path)).subarray(0,4096).toString('utf8').startsWith(header(path))
  }catch{return false}
}

function sidecar(path){return existsSync(join(root,path+'.license'))}

function main(){
  const files=tracked()
  let added=0,skipped=0
  for(const path of files){
    const {prefix}=licenseFor(path)
    if(prefix||ourHeader(path)||sidecar(path)){skipped++;continue}
    if(hasHeader(path)&&!init){skipped++;continue}
    if(!textable.has(extname(path))){skipped++;continue}
    if(!statSync(join(root,path)).isFile())continue
    if(!init)continue
    if(extname(path)==='.json'){
      writeFileSync(join(root,path+'.license'),sidecarText(path))
      added++
      continue
    }
    const original=readFileSync(join(root,path),'utf8')
    // A shebang has to stay on the first line, so those keep it above the
    // header. The specification looks for the tags anywhere in the file.
    const shebang=original.startsWith('#!')?original.split('\n')[0]+'\n':''
    writeFileSync(join(root,path),shebang+header(path)+strip(original))
    added++
  }
  // LICENSES/ holds one text per license the tree uses.
  const licenses=join(root,'LICENSES')
  if(init){
    mkdirSync(licenses,{recursive:true})
    const texts={'MIT.txt':'LICENSE',
                 'Apache-2.0.txt':'public/hair-solver/LICENSE',
                 'BodyParts3D.txt':'public/licenses/BodyParts3D.txt',
                 'NixieFX.txt':'public/licenses/NixieFX.txt',
                 'MediaPipe.txt':'public/licenses/MediaPipe.txt',
                 'SeparableSSS.txt':'public/licenses/SeparableSSS.txt',
                 'SAFE-Hair.txt':'public/licenses/SAFE-Hair.txt',
                 'OpenRigLogic.txt':'public/licenses/OpenRigLogic.txt',
                 'Dependencies.txt':'public/licenses/Dependencies.txt'}
    for(const [target,source] of Object.entries(texts)){
      if(!existsSync(join(root,source)))throw Error(' Missing license text '+source)
      copyFileSync(join(root,source),join(licenses,target))
    }
  }
  const missing=files.filter(path=>!licenseFor(path).prefix&&!hasHeader(path)&&!sidecar(path)&&textable.has(extname(path)))
  console.log((init?'added headers to ':'files needing a header: ')+(init?added:missing.length)+', skipped '+skipped)
  // A count alone cannot be acted on, and a check that never fails is not a
  // check: name the files and leave with a nonzero status when any remain.
  if(!init){
    for(const path of missing)console.log('  '+path)
    if(missing.length)process.exitCode=1
  }
}

main()
