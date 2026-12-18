// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'

import {appId,appVersion,metadata,product,root,slug} from '../../scripts/identifiers.mjs'

// The id is the one-word slug used in filesystem paths, the macOS bundle
// identifier and the Linux desktop entry, so it carries no dots or hyphens.
test('the package id is a single plain word usable in a path and a file name',()=>{
  assert.equal(metadata.id,slug)
  assert.match(slug,/^[a-z0-9]+$/)
  assert.doesNotMatch(appId,/[^a-z0-9.]/)
  assert.ok(appId.startsWith('com.'))
})

test('the identity is the brand publishing the product',()=>{
  assert.equal(metadata.owners,'chibifire')
  assert.equal(metadata.title,product)
  assert.equal(appVersion(),JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version)
})
