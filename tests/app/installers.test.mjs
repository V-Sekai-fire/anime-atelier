// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {buildIcon} from '../../scripts/make-icon.mjs'
// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {strFromU8,unzipSync} from 'fflate'

import {appId,appVersion,feed,metadata,product,root,slug} from '../../scripts/identifiers.mjs'
import {nuspec,nupkgBuffer} from '../../scripts/package-squirrel.mjs'

// Squirrel puts the install root at %LOCALAPPDATA%\<id> and names its release
// files <id>-<version>-full.nupkg. A dot or a hyphen in the id makes both
// ambiguous, so the id is one plain word.
test('the package id is a single word Squirrel can put in a path and a file name',()=>{
  assert.equal(metadata.id,slug)
  assert.match(slug,/^[a-z0-9]+$/)
  assert.doesNotMatch(appId,/[^a-z0-9.]/)
  assert.ok(appId.startsWith('com.'))
})

test('the identity is the brand publishing the product',()=>{
  assert.equal(metadata.owners,'chibifire')
  assert.equal(metadata.title,product)
  assert.equal(appVersion(),JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version)
  assert.ok(feed.startsWith('https://'))
})

test('the nuspec names the product and the folder it installs into',()=>{
  const xml=nuspec('1.2.3')
  assert.match(xml,/<id>atelier<\/id>/)
  assert.match(xml,/<title>Anime Atelier<\/title>/)
  assert.match(xml,/<version>1\.2\.3<\/version>/)
  assert.match(xml,/target="lib\\net45"/)
  // The values reach Windows as XML text, so anything that could end a tag is
  // escaped on the way in.
  assert.match(nuspec('1.2.3&4'),/<version>1\.2\.3&amp;4<\/version>/)
})

// The package Squirrel installs from holds the metadata at its root and the
// runtime under lib/net45, which is where it looks for the executable.
test('the NuGet package carries the runtime and the executable Squirrel launches',()=>{
  const dir=mkdtempSync(join(tmpdir(),'atelier-'))
  mkdirSync(join(dir,'resources','app'),{recursive:true})
  writeFileSync(join(dir,'atelier.exe'),Buffer.from('MZ\x90\x00'))
  writeFileSync(join(dir,'resources','app','package.json'),'{}')
  const zipped=nupkgBuffer({tree:dir,version:'1.2.3'})
  const entries=unzipSync(zipped)
  const names=Object.keys(entries)
  assert.ok(names.includes('atelier.nuspec'))
  assert.ok(names.includes('lib/net45/ atelier.exe'.replace(' ','')))
  assert.ok(names.includes('lib/net45/resources/app/package.json'))
  assert.match(strFromU8(entries['atelier.nuspec']),/<version>1\.2\.3<\/version>/)
  rmSync(dir,{recursive:true,force:true})
})

test('the Windows icon holds one entry per size and every entry fits the file',()=>{
  // The icon is generated, not committed, so the test builds it.
  buildIcon()
  const icon=readFileSync(join(root,'public','atelier.ico'))
  assert.equal(icon.readUInt16LE(0),0)
  assert.equal(icon.readUInt16LE(2),1)
  const count=icon.readUInt16LE(4)
  assert.ok(count>1,'the icon holds more than one size')
  let end=6+16*count
  for(let index=0;index<count;index++){
    const at=6+index*16
    const size=icon.readUInt32LE(at+8)
    const offset=icon.readUInt32LE(at+12)
    assert.ok(size>0)
    assert.equal(offset,end,'entry '+index+' starts where the previous one ends')
    // A PNG entry begins with the PNG signature.
    assert.equal(icon.readUInt32LE(offset),0x474e5089)
    end=offset+size
  }
  assert.equal(end,icon.length)
})
