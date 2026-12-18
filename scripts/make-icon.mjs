<<<<<<< HEAD
// SPDX-FileCopyrightText: 2026 chibifire
=======
>>>>>>> 8d1af6f (Ship the installers: Squirrel on Windows and macOS, a .deb on Linux)
// SPDX-License-Identifier: MIT
// The Windows icon, built from the product mark rather than kept as a binary.
//
//   npm run icons
//
// Windows wants an .ico holding several sizes. Each entry is a PNG, which
// Vista and later read directly, so the sizes come from ffmpeg and the
// container is written here.
import {execFileSync} from 'node:child_process'
import {mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const sizes=[16,24,32,48,64,128,256]
const source=join(root,'public','atelier.png')
const target=join(root,'public','atelier.ico')

<<<<<<< HEAD
export function buildIcon(){
=======
>>>>>>> 8d1af6f (Ship the installers: Squirrel on Windows and macOS, a .deb on Linux)
const work=join(root,'tmp','icon')
rmSync(work,{recursive:true,force:true})
mkdirSync(work,{recursive:true})

const entries=[]
for(const size of sizes){
  const png=join(work,size+'.png')
  execFileSync('ffmpeg',['-loglevel','error','-y','-i',source,
    '-vf',` scale=${size}:${size}:flags=lanczos`.trim(),png])
  entries.push(readFileSync(png))
}

// ICONDIR, then one ICONDIRENTRY per size, then the images. A size of 256 is
// written as 0, which is how the format encodes it.
const header=Buffer.alloc(6+16*entries.length)
header.writeUInt16LE(0,0)
header.writeUInt16LE(1,2)
header.writeUInt16LE(entries.length,4)
let offset=header.length
entries.forEach((image,index)=>{
  // One ICONDIRENTRY is sixteen bytes: the size, the colour counts, the pixel
  // format, the byte count and where the image starts.
  const at=6+index*16
  const size=sizes[index]
  header.writeUInt8(size===256?0:size,at)
  header.writeUInt8(size===256?0:size,at+1)
  header.writeUInt8(0,at+2)
  header.writeUInt8(0,at+3)
  header.writeUInt16LE(1,at+4)
  header.writeUInt16LE(32,at+6)
  header.writeUInt32LE(image.length,at+8)
  header.writeUInt32LE(offset,at+12)
  offset+=image.length
})
writeFileSync(target,Buffer.concat([header,...entries]))
rmSync(work,{recursive:true,force:true})
<<<<<<< HEAD
return target
}

if(process.argv[1]&&process.argv[1].endsWith(' make-icon.mjs'.replace(' ',''))){
  console.log(buildIcon()+' ('+readFileSync(join(root,'public',slug+'.ico')).length+' bytes)')
}
=======
console.log(target+' ('+readFileSync(target).length+' bytes)')
>>>>>>> 8d1af6f (Ship the installers: Squirrel on Windows and macOS, a .deb on Linux)
