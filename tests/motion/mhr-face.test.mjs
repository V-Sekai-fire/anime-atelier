// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {mhrExpressions,toMhrExpressions,unifiedToMhr} from '../../src/motion/mhr-face.js'
import {unifiedExpressions} from '../../src/motion/unified-expressions.js'

const at=(name,values)=>values[mhrExpressions.indexOf(name)]

test('MHR lists 72 unique face expressions and every route resolves',()=>{
  assert.equal(mhrExpressions.length,72)
  assert.equal(new Set(mhrExpressions).size,72)
  for(const [shape,targets] of Object.entries(unifiedToMhr)){
    assert.ok(unifiedExpressions.includes(shape),shape)
    for(const t of targets)assert.ok(mhrExpressions.includes(t),t)
  }
})

test('every shape the lip sync bake writes reaches MHR once, except known duplicates and the tongue',()=>{
  // Shapes written by scripts/speech/lam.py, read from its table.
  const source=readFileSync(new URL('../../scripts/speech/lam.py',import.meta.url),'utf8')
  const table=source.slice(source.indexOf('UNIFIED = {'),source.indexOf('}\n',source.indexOf('UNIFIED = {')))
  const written=new Set([...table.matchAll(/"([A-Z][A-Za-z]+)"/g)].map(m=>m[1]))
  const skipped=new Set(['BrowPinchLeft','BrowPinchRight','MouthCornerSlantLeft','MouthCornerSlantRight','MouthLowerLeft','MouthLowerRight','TongueOut'])
  assert.ok(written.size>50)
  for(const shape of written)assert.equal(shape in unifiedToMhr,!skipped.has(shape),shape)
})

test('shape weights become MHR coefficients, and the strongest source wins',()=>{
  const raw=new Float32Array(unifiedExpressions.length)
  const set=(n,v)=>{raw[unifiedExpressions.indexOf(n)]=v}
  set('JawOpen',.7);set('LipPuckerUpperLeft',.2);set('LipPuckerLowerLeft',.5);set('MouthClosed',.3);set('TongueOut',1)
  const e=toMhrExpressions(raw)
  assert.equal(e.length,72)
  assert.ok(Math.abs(at('jawDrop',e)-.7)<1e-6)
  assert.ok(Math.abs(at('lipPucker_L',e)-.5)<1e-6)
  for(const q of ['LB','LT','RB','RT'])assert.ok(Math.abs(at('lipsToward_'+q,e)-.3)<1e-6)
  assert.equal(e.filter(Boolean).length,6)
  assert.equal(toMhrExpressions(new Float32Array(unifiedExpressions.length)).some(Boolean),false)
})
