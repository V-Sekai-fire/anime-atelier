// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// A Linux package in the RPM container, written without rpmbuild.
//
// The .deb and the .rpm are the same installation in two container formats:
// a tree of files, a control block and a scriptlet. The .deb is an ar archive
// of two tarballs. The .rpm is a lead, a signature header, a main header and
// a cpio payload. Neither needs a tool the build host may not have.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {lstatSync,readdirSync,readFileSync,readlinkSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// RPM tag types, from rpm's header copy.
const INT16=3, INT32=4, INT64=5, STRING=6, BIN=7, STRING_ARRAY=8

// The tags this package sets. The numbers are from rpmtag.h.
const TAG={
  NAME:1000, VERSION:1001, RELEASE:1002, SUMMARY:1004,
  DESCRIPTION:1005, BUILDTIME:1006, BUILDHOST:1007, SIZE:1009,
  LICENSE:1014, PACKAGER:1015, GROUP:1016, OS:1021, ARCH:1022,
  POSTIN:1024, SOURCERPM:1044, VERIFYFLAGS:1045, ARCHIVESIZE:1046,
  PAYLOADSIZE:5112, PAYLOADSIZEALT:5113, PAYLOADDIGEST:5092, PAYLOADDIGESTALGO:5093, I18N:100,
  FILESIZES:1028, FILEMODES:1030, FILEMTIMES:1034, FILEDIGESTS:1035, FILELINKTOS:1036,
  FILEUSERNAME:1039, FILEGROUPNAME:1040, DIRINDEXES:1116, BASENAMES:1117,
  DIRNAMES:1118, PAYLOADFORMAT:1124, PAYLOADCOMPRESSOR:1125,
  DIGESTALGO:5011
}

// One header is a sixteen byte region header, an index and a data store. rpm
// reads all three with ntohl, so every number here is in network byte order.
// Each index entry is sixteen bytes: the tag, the type, the offset of the tag's
// data in the store and the number of elements. A header with twelve byte
// entries leaves out the type, and rpm then reads every tag as null.
// A header is a sixteen byte region header, an index of sixteen byte entries
// and a data store. rpm reads all three in network byte order.
//
// The index begins with a region entry, and the data store ends with a copy of
// one: the region's own name, its type, a count of sixteen bytes and the size
// of the region. rpm reads that trailer to learn how large the region is, and
// rejects the package when the store does not end with one.
//
// Every tag's data also starts on an address its type requires: two byte for a
// file mode, four for a size, eight for the payload sizes.
const SIGNATURES=62, HEADERIMAGE=63, REGION_COUNT=16
// The signature's own tags: 256 is its base, so 269 and 273 are the SHA-1 and
// SHA-256 of the package header, which is the digest rpm checks before it will
// install. Without one dnf reports the package as having no digest.
// The signature header's own numbering: 1004 is an MD5 of the payload, which
// is not the main header's tag of that number. The uncompressed size belongs
// to the main header alone; a signature tag of 1007 makes rpm's translator
// reject the package.
const SIG_SHA1=269, SIG_SHA256=273, SIG_MD5=1004

// rpm digests a header as its eight byte magic, the region's entry count and
// data length, its index and its data store.
function headerDigest(algo,region){
  const count=region.readUInt32BE(8)
  const size=region.readUInt32BE(12)
  const hash=createHash(algo)
  hash.update(Buffer.from([0x8e,0xad,0xe8,0x01,0,0,0,0]))
  const lengths=Buffer.alloc(8)
  lengths.writeUInt32BE(count,0)
  lengths.writeUInt32BE(size,4)
  hash.update(lengths)
  hash.update(region.subarray(16,16+count*16+size))
  return hash.digest()
}
const ALIGN={3:2,4:4,5:8}

function header(entries,regionTag){
  // rpm binary-searches the index, so the entries are written in tag order.
  const sorted=entries.slice().sort((left,right)=>left.tag-right.tag)
  const count=sorted.length+1
  const index=Buffer.alloc(count*16)
  const chunks=[]
  let store=0
  sorted.forEach((entry,i)=>{
    const align=ALIGN[entry.type]||1
    const pad=(align-(store%align))%align
    if(pad){chunks.push(Buffer.alloc(pad));store+=pad}
    index.writeUInt32BE(entry.tag,(i+1)*16)
    index.writeUInt32BE(entry.type,(i+1)*16+4)
    index.writeUInt32BE(store,(i+1)*16+8)
    index.writeUInt32BE(entry.count,(i+1)*16+12)
    chunks.push(entry.value)
    store+=entry.value.length
  })
  // The trailer closes the store and says how many index entries the region has.
  const trailer=Buffer.alloc(REGION_COUNT)
  trailer.writeUInt32BE(regionTag,0)
  trailer.writeUInt32BE(BIN,4)
  // rpm negates this field to learn the region's size, so it is stored negated.
  trailer.writeInt32BE(-(count*REGION_COUNT),8)
  trailer.writeUInt32BE(REGION_COUNT,12)
  chunks.push(trailer)
  const data=Buffer.concat(chunks)
  const head=Buffer.alloc(16)
  // The first eight bytes are the magic and the version, which rpm compares as
  // one block: 8e ad e8 01 followed by four zeroes. A version byte of one here
  // reads as a bad header and rpm refuses the package.
  head.writeUInt32BE(0x8eade801,0)
  head.writeUInt32BE(0,4)
  head.writeUInt32BE(count,8)
  head.writeUInt32BE(data.length,12)
  // The region entry points at the trailer.
  index.writeUInt32BE(regionTag,0)
  index.writeUInt32BE(BIN,4)
  index.writeUInt32BE(store,8)
  index.writeUInt32BE(REGION_COUNT,12)
  return Buffer.concat([head,index,data])
}

// A string tag carries a count of one however long the text is: rpm measures
// the string itself by looking for its terminator, and rejects a string tag
// whose count is anything else. An array of strings counts its strings.
const stringEntry=(tag,value)=>({tag,type:STRING,count:1,value:Buffer.from(value+'\0','utf8')})
const str=value=>Buffer.from(value+'\0','utf8')
const strings=values=>Buffer.concat(values.map(value=>Buffer.from(value+'\0','utf8')))
const int32=values=>{
  const b=Buffer.alloc(values.length*4)
  values.forEach((value,i)=>b.writeInt32BE(value,i*4))
  return b
}
const int64=values=>{
  const b=Buffer.alloc(values.length*8)
  values.forEach((value,i)=>b.writeBigInt64BE(BigInt(value),i*8))
  return b
}
// A file mode is a signed sixteen bit number and a symlink's 0o120777 is past
// the positive half of the range, so it is written as its two's complement.
const int16=values=>{
  const b=Buffer.alloc(values.length*2)
  values.forEach((value,i)=>b.writeInt16BE(value>32767?value-65536:value,i*2))
  return b
}

// The cpio newc archive the payload is. RPM writes paths without a leading dot.
function cpio(files){
  const parts=[]
  // The newc header is the six byte magic followed by thirteen fields of eight
  // ASCII hexadecimal characters each: inode, mode, uid, gid, nlink, mtime,
  // filesize, the two device numbers, the two device numbers of a special
  // file, the name length and a checksum RPM leaves at zero. They are text,
  // not binary, and the name and the data follow, each padded to a multiple of
  // four bytes.
  // The payload's paths are relative to the package root and carry the ./ that
  // makes them so; a bare name leaves rpm installing into the wrong place.
  const record=(name,mode,mtime,size,data)=>{
    // The payload's paths are relative to the package root and carry the ./ that
    // makes them so; the last record is the trailer and keeps its plain name.
    const label=Buffer.from((name==='TRAILER!!!'?name:'./'+name)+'\0','utf8')
    const head=Buffer.alloc(110)
    head.write('070701',0,'ascii')
    const fields=[files.next++,mode,0,0,1,mtime,size,0,0,0,0,label.length,0]
    fields.forEach((value,i)=>head.write(value.toString(16).padStart(8,'0'),6+i*8,'ascii'))
    parts.push(head,label)
    const pad=(4-((110+label.length)%4))%4
    if(pad)parts.push(Buffer.alloc(pad))
    if(data&&data.length)parts.push(data)
    const dpad=(4-(size%4))%4
    if(size&&dpad)parts.push(Buffer.alloc(dpad))
  }
  files.next=1
  for(const file of files.entries)record(file.name,file.mode,file.mtime,file.size,file.data)
  record(' TRAILER!!!'.trim(),0,0,0,null)
  return Buffer.concat(parts)
}

function collect(dir,prefix=''){
  const entries=[]
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,entry.name)
    const name=prefix?prefix+'/'+entry.name:entry.name
    const stat=lstatSync(path)
    if(entry.isDirectory()){
      entries.push({name,mode:0o040755,mtime:Math.floor(stat.mtimeMs/1000),size:0,data:null})
      entries.push(...collect(path,name))
    }else if(entry.isFile()){
      entries.push({name,mode:0o100000|(stat.mode&0o7777),
        mtime:Math.floor(stat.mtimeMs/1000),size:stat.size,data:readFileSync(path)})
    }else if(entry.isSymbolicLink()){
      // A symlink stores its target in place of its content, and the record's
      // size is the length of that target. A zero here desynchronises every
      // record that follows.
      const target=Buffer.from(readlinkSync(path))
      entries.push({name,mode:0o120777,mtime:Math.floor(stat.mtimeMs/1000),
        size:target.length,data:target})
    }
  }
  return entries
}

export function buildRpm({stage,version,release='1',arch='x86_64',summary,description,
  maintainer,license='MIT',postin,builtime=Math.floor(Date.now()/1000),product='anime-atelier'}){
  // A directory is not a file of the package: rpm rebuilds the tree from the
  // paths of the files it holds, and a package that lists directories owns
  // them, which takes away the system's right to change them.
  const entries=collect(stage).filter(file=>(file.mode&0o170000)!==0o040000)
  // A file is a directory index and a basename.
  // A directory name is the whole path up to the file's own name, absolute and
  // with a trailing slash, which is how rpm rebuilds each file's path.
  const dirs=new Map([['',0]])
  const dirNames=['/']
  const dirIndexes=[],basenames=[],sizes=[],modes=[],mtimes=[],digests=[],links=[],verify=[]
  for(const file of entries){
    const slash=file.name.lastIndexOf('/')
    const directory=slash<0?'':file.name.slice(0,slash)
    if(!dirs.has(directory)){
      dirs.set(directory,dirs.size)
      dirNames.push('/'+directory+'/')
    }
    dirIndexes.push(dirs.get(directory))
    basenames.push(slash<0?file.name:file.name.slice(slash+1))
    sizes.push(file.size)
    modes.push(file.mode)
    mtimes.push(file.mtime)
    // Every file is verified in full: the flags are a bit per check and all of
    // them set is what a package built by rpmbuild carries.
    verify.push(-1)
    digests.push(createHash('sha256').update(file.data||Buffer.alloc(0)).digest('hex'))
    // A symlink's target is a tag of its own: rpm reads it from here and uses
    // it to create the link, and a package without it installs the link with
    // no target. The other files carry an empty one.
    links.push((file.mode&0o170000)===0o120000?(file.data||Buffer.alloc(0)).toString('utf8'):'')
  }
  const uncompressed=entries.reduce((total,file)=>total+file.size,0)
  const payload=cpio({entries,next:1})
  const archive=join(stage,'.payload.cpio')
  writeFileSync(archive,payload)
  execFileSync('xz',['-z','-f',archive])
  const compressed=readFileSync(archive+'.xz')

  const lead=Buffer.alloc(96)
  lead.writeUInt8(0xed,0);lead.writeUInt8(0xab,1);lead.writeUInt8(0xee,2);lead.writeUInt8(0xdb,3)
  lead.writeUInt8(3,4)      // major
  lead.writeUInt8(0,5)      // minor
  lead.writeUInt16BE(0,6)   // a binary package
  lead.writeUInt16BE(1,8)   // the legacy architecture number
  Buffer.from(product+'\0','utf8').copy(lead,10)
  lead.writeUInt16BE(1,76)  // linux
  lead.writeUInt16BE(5,78)  // a signature header follows

  const md5=Buffer.alloc(16)
  createHash('md5').update(compressed).copy(md5)
  const payloadDigest=createHash('sha256').update(compressed).digest('hex')

  const main=header([
    {tag:TAG.I18N,type:STRING_ARRAY,count:1,value:strings(['C'])},
    stringEntry(TAG.NAME,product),
    stringEntry(TAG.VERSION,version),
    stringEntry(TAG.RELEASE,release),
    stringEntry(TAG.SUMMARY,summary),
    stringEntry(TAG.DESCRIPTION,description),
    {tag:TAG.BUILDTIME,type:INT32,count:1,value:int32([builtime])},
    stringEntry(TAG.BUILDHOST,'localhost'),
    {tag:TAG.SIZE,type:INT32,count:1,value:int32([uncompressed])},
    stringEntry(TAG.LICENSE,license),
    stringEntry(TAG.PACKAGER,maintainer),
    stringEntry(TAG.GROUP,'Applications/Games'),
    stringEntry(TAG.OS,'linux'),
    stringEntry(TAG.ARCH,arch),
    stringEntry(TAG.POSTIN,postin),
    stringEntry(TAG.SOURCERPM,product+'-'+version+'-'+release+'.src.rpm'),
    {tag:TAG.VERIFYFLAGS,type:INT32,count:verify.length,value:int32(verify)},
    {tag:TAG.ARCHIVESIZE,type:INT32,count:1,value:int32([compressed.length])},
    // The payload sizes modern rpm writes beside the legacy ones: the size of
    // the uncompressed cpio and of the archive on disk.
    {tag:TAG.PAYLOADSIZE,type:INT64,count:1,value:int64([uncompressed])},
    {tag:TAG.PAYLOADSIZEALT,type:INT64,count:1,value:int64([compressed.length])},
    {tag:TAG.FILESIZES,type:INT32,count:sizes.length,value:int32(sizes)},
    {tag:TAG.FILEMODES,type:INT16,count:modes.length,value:int16(modes)},
    {tag:TAG.FILEMTIMES,type:INT32,count:mtimes.length,value:int32(mtimes)},
    {tag:TAG.FILEDIGESTS,type:STRING_ARRAY,count:digests.length,value:strings(digests)},
    {tag:TAG.FILELINKTOS,type:STRING_ARRAY,count:links.length,value:strings(links)},
    {tag:TAG.DIGESTALGO,type:INT32,count:1,value:int32([8])},
    {tag:TAG.FILEUSERNAME,type:STRING_ARRAY,count:digests.length,value:strings(digests.map(()=>'root'))},
    {tag:TAG.FILEGROUPNAME,type:STRING_ARRAY,count:digests.length,value:strings(digests.map(()=>'root'))},
    {tag:TAG.DIRINDEXES,type:INT32,count:dirIndexes.length,value:int32(dirIndexes)},
    {tag:TAG.BASENAMES,type:STRING_ARRAY,count:basenames.length,value:strings(basenames)},
    {tag:TAG.DIRNAMES,type:STRING_ARRAY,count:dirNames.length,value:strings(dirNames)},
    // The payload's own digest, which is what rpm checks before installing:
    // the SHA-256 of the archive on disk, written as hexadecimal.
    {tag:TAG.PAYLOADDIGEST,type:STRING_ARRAY,count:1,value:strings([payloadDigest])},
    {tag:TAG.PAYLOADDIGESTALGO,type:INT32,count:1,value:int32([8])},
    stringEntry(TAG.PAYLOADFORMAT,'cpio'),
    stringEntry(TAG.PAYLOADCOMPRESSOR,'xz')
  ],HEADERIMAGE)

  const signature=header([
    {tag:TAG.I18N,type:STRING_ARRAY,count:1,value:strings(['C'])},
    stringEntry(SIG_SHA1,headerDigest('sha1',main).toString('hex')),
    stringEntry(SIG_SHA256,headerDigest('sha256',main).toString('hex')),
    // A binary tag counts its bytes, not its elements.
    {tag:SIG_MD5,type:BIN,count:md5.length,value:md5}
  ],SIGNATURES)

  return {lead,signature,main,compressed,files:entries.length,uncompressed}
}

// rpm reads the signature header first and then skips ahead to an eight byte
// boundary before the package header, so the signature carries the padding.
function signaturePadded(signature){
  const pad=(8-((signature.length)%8))%8
  return pad?Buffer.concat([signature,Buffer.alloc(pad)]):signature
}

export function writeRpm(path,built){
  writeFileSync(path,Buffer.concat([built.lead,signaturePadded(built.signature),built.main,built.compressed]))
  return path
}
