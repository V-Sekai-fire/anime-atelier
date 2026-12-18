// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// The documentation rules this repository takes from FoundationDB's own docs:
// their pages are title-cased headings over declarative prose, every code block
// names its language, cross-references point at real files, and the table of
// contents reaches every page.
//
//   node scripts/docs-check.mjs          check
//   node scripts/docs-check.mjs --fix    repair the mechanical ones
import {readFile,readdir,stat,writeFile} from 'node:fs/promises'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const fix=process.argv.includes('--fix')

// Small words stay lower-case in a title unless they open it, as in FoundationDB.
const small=new Set(['a','an','the','and','but','or','nor','for','so','yet','in','on','at','to','by','of','from','as','is','it','with','without','into','over'])

function titleCase(text){
  const words=text.split(/(\s+)/)
  let seen=0
  return words.map(word=>{
    if(!word.trim())return word
    const bare=word.replace(/^[^A-Za-z0-9'-]+/,'').toLowerCase()
    // A small word stays lower-case unless it opens the heading.
    const lower=seen>0&&small.has(bare)
    seen++
    return word.replace(/[A-Za-z]/,c=>lower?c.toLowerCase():c.toUpperCase())
  }).join('')
}

const problems=[]
const note=message=>problems.push(message)

async function pages(){
  const found=[]
  for(const name of ['README.md','CONTRIBUTING.md','SECURITY.md','AGENTS.md']){
    try{await readFile(join(root,name));found.push(name)}catch{}
  }
  for(const name of await readdir(join(root,'docs'))){
    if(name.endsWith('.md'))found.push(join('docs',name))
  }
  return found
}

for(const page of await pages()){
  const file=join(root,page)
  const before=await readFile(file,'utf8')
  let text=before
  const lines=text.split('\n')

  lines.forEach((line,i)=>{
    const at=page+':'+(i+1)
    if(/[ \t]+$/.test(line))note(at+' trailing whitespace')
    const heading=line.match(/^(#{1,6}) (.*)$/)
    if(heading){
      const wanted=titleCase(heading[2])
      if(wanted!==heading[2])note(at+' heading is not title case: "'+heading[2]+'" should be "'+wanted+'"')
    }
  })

  // Every opening fence names the language it holds. A fence toggles, so the
  // closing ones carry no language by design.
  let open=true
  for(const line of text.split('\n')){
    const fence=line.match(/^```(\S*)/)
    if(!fence)continue
    if(open){
      if(!fence[1])note(page+' a code fence names no language')
      open=false
    }else open=true
  }

  if(!text.endsWith('\n')||text.endsWith('\n\n'))note(page+' the file must end with one newline')

  // Relative links point at files that exist.
  for(const match of text.matchAll(/\]\(([^)]+)\)/g)){
    const target=match[1].split('#')[0]
    if(!target||/^https?:|^mailto:/.test(target))continue
    // A link may point at a directory, as the README links to source trees.
    try{await stat(resolve(dirname(file),decodeURIComponent(target)))}
    catch{note(page+' broken link '+match[1])}
  }

  if(fix){
    const repaired=lines.map(l=>{
      const heading=l.match(/^(#{1,6}) (.*)$/)
      return heading?heading[1]+' '+titleCase(heading[2]):l.replace(/[ \t]+$/,'')
    }).join('\n').replace(/\n+$/,'\n')
    if(repaired!==before)await writeFile(file,repaired)
  }
}

// The README is the table of contents: every page under docs/ is reachable.
const readme=await readFile(join(root,'README.md'),'utf8')
for(const page of await pages()){
  if(page==='README.md')continue
  if(!readme.includes(page))note('README.md does not link '+page)
}

for(const problem of problems)console.log(problem)
console.log(problems.length?problems.length+' documentation problems'+(fix?' (mechanical ones repaired)':''):'documentation checks pass')
process.exit(problems.length?1:0)
