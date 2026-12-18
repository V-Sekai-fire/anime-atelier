// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {readWig,fitDefaults,fittedGeometry} from '../../src/hair-studio/import.js'
import {example} from '../../src/hair-studio/example.js'
import {wigPlacement} from '../../src/hair-studio/wig-fit.js'

function wigFile(zUp,scale){
  const {positions,indices}=example()
  const lines=[]
  for(let k=0;k<positions.length;k+=3){
    const x=positions[k],y=positions[k+1]+1.61,z=positions[k+2]
    lines.push('v '+(zUp?[x,-z,y]:[x,y,z]).map(v=>v*scale).join(' '))
  }
  for(let k=0;k<indices.length;k+=3)lines.push('f '+[indices[k]+1,indices[k+1]+1,indices[k+2]+1].join(' '))
  return new File([lines.join('\n')],'bob.obj')
}
test('importing a Z-up wig in cm yields the same preview geometry as Y up in metres',async()=>{
  const meshes=[]
  for(const [axis,scale] of [['y',1],['z',100]]){
    const data=await readWig(wigFile(axis==='z',scale))
    assert.equal(data.up,axis)
    assert.ok(data.fit)
    const before=data.positions.slice()
    const geo=fittedGeometry(data,{...fitDefaults,...data.fit,up:data.up})
    assert.deepEqual(data.positions,before)
    meshes.push(geo.attributes.position.array)
    geo.dispose()
  }
  assert.ok(meshes[0].every((x,i)=>Math.abs(x-meshes[1][i])<1e-5))
})
test('a local-space bob can be recognized without a world-space head offset',()=>{
  const data=example()
  assert.equal(wigPlacement(data,true).up,'y')
  const p=data.positions
  for(let i=1;i<p.length;i+=3)[p[i],p[i+1]]=[-p[i+1],p[i]]
  assert.equal(wigPlacement(data,true).up,'z')
  assert.equal(wigPlacement(data,false).up,'y')
})
