// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {checkVoice,lipsyncSlot,readVoice,readVoiceFacs,voiceSlot,waveform} from '../../src/motion/voice.js'
import {unifiedExpressions} from '../../src/motion/unified-expressions.js'

function pack(names=['jawOpen','blink'],magic='UHV1'){
  const channels=Buffer.from(JSON.stringify(names))
  const header=Buffer.alloc(16)
  header.write(magic)
  header.writeUInt32LE(800,4) // two frames plus a 10 ms tail
  header.writeUInt32LE(channels.length,8)
  header.writeUInt32LE(2,12)
  return Buffer.concat([header,channels,Buffer.from([0,0,255,255,255,255,0,0])])
}
const controls=['blink','smile','jawOpen']
test('baked channels map by name, interpolate and hold through the audio tail',()=>{
  const audio=Buffer.from([1,3,5])
  const clip=readVoice(Buffer.concat([pack(),audio]),controls,{duration:.05})
  assert.equal(clip.frames,2)
  assert.deepEqual(clip.audioBytes,audio)
  const sample=clip.sampler()
  const pose=t=>Array.from(sample(t).raw.slice(0,3))
  assert.deepEqual(pose(-1),[1,0,0])
  assert.deepEqual(pose(.01),[.5,0,.5])
  assert.deepEqual(pose(.049),[0,0,1])
})
test('invalid curves, missing recordings and duration mismatches are rejected',()=>{
  for(const data of [pack().subarray(0,12),pack().subarray(0,-1),pack(['blink','blink']),pack(['unknown','blink'])])
    assert.throws(()=>readVoice(data,controls))
  assert.throws(()=>readVoice(pack(),controls,{duration:.05}))
  assert.throws(()=>readVoice(Buffer.concat([pack(),Buffer.of(1)]),controls,{duration:.04}))
})
test('voice metadata binds the waveform and recording to its project slot',()=>{
  const id='a'.repeat(64),slot='voice_'+id
  const item={id,name:'example.wav',mime:'audio/wav',duration:.05,peaks:waveform([-.25,1])}
  assert.equal(voiceSlot(slot),true)
  assert.equal(voiceSlot('voice_abc'),false)
  assert.equal(item.peaks[0],50)
  assert.equal(Math.max(...item.peaks),100)
  checkVoice(slot,item)
  for(const change of [{id:'b'.repeat(64)},{duration:601},{mime:'text/html'},{peaks:[1]}])
    assert.throws(()=>checkVoice(slot,{...item,...change}))
  assert.throws(()=>waveform([0,0]),/silent/)
})

test('FAC1 shapes map by Unified Expressions name and interpolate',()=>{
  const audio=Buffer.from([7,9])
  const clip=readVoiceFacs(Buffer.concat([pack(['JawOpen','EyeClosedLeft'],'FAC1'),audio]),{duration:.05})
  assert.equal(clip.frames,2)
  assert.deepEqual(clip.channels,['JawOpen','EyeClosedLeft'])
  assert.deepEqual(clip.audioBytes,audio)
  const sample=clip.sampler()
  const jaw=unifiedExpressions.indexOf('JawOpen'),lid=unifiedExpressions.indexOf('EyeClosedLeft')
  const at=t=>{const {raw}=sample(t);return [raw[jaw],raw[lid]]}
  assert.equal(sample(0).raw.length,unifiedExpressions.length)
  assert.deepEqual(at(0),[0,1])
  assert.deepEqual(at(.01),[.5,.5])
  assert.deepEqual(at(.049),[1,0])
})
test('FAC1 and UHV1 records cannot be read as each other, and unknown shapes are rejected',()=>{
  assert.throws(()=>readVoiceFacs(pack(['JawOpen','EyeClosedLeft'])))
  assert.throws(()=>readVoice(pack(['jawOpen','blink'],'FAC1'),controls))
  assert.throws(()=>readVoiceFacs(pack(['jawOpen','EyeClosedLeft'],'FAC1')))
  assert.throws(()=>readVoiceFacs(pack(['JawOpen','JawOpen'],'FAC1')))
  assert.doesNotThrow(()=>readVoiceFacs(pack(['JawOpen','EyeClosedLeft'],'FAC1')))
})
test('the Unified Expressions list is unique and has no tracking-vendor names',()=>{
  assert.equal(new Set(unifiedExpressions).size,unifiedExpressions.length)
  assert.ok(unifiedExpressions.every(n=>/^[A-Z][A-Za-z]+$/.test(n)))
  assert.ok(unifiedExpressions.includes('EyeClosedRight')&&unifiedExpressions.includes('JawOpen'))
})
test('lip sync takes use their own slot family and the same checks',()=>{
  const item={id:'c'.repeat(64),name:'Line',duration:1,mime:'audio/wav',peaks:new Array(96).fill(10)}
  assert.ok(lipsyncSlot('lipsync_'+item.id))
  assert.ok(!lipsyncSlot('voice_'+item.id)&&!voiceSlot('lipsync_'+item.id))
  checkVoice('lipsync_'+item.id,item)
  checkVoice('voice_'+item.id,item)
  assert.throws(()=>checkVoice('lipsync_'+'d'.repeat(64),item))
  assert.throws(()=>checkVoice('lipsync_'+item.id,{...item,duration:601}))
})
