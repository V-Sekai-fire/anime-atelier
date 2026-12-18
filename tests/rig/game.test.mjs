// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {Bone,Group,BufferGeometry,Float32BufferAttribute,Uint16BufferAttribute,Mesh,SkinnedMesh,Skeleton,Vector3} from 'three'
import {reduceGameRig} from '../../src/rig/game.js'

function fixture(){
  const root=new Group(),out=new Group(),bones=[]
  out.add(root)
  out.userData.ultrahuman={shapes:51}
  const add=(parent,name)=>{
    const bone=new Bone()
    bone.name=name
    bone.position.set(.02,.04,.01)
    bone.rotation.z=.1
    parent.add(bone)
    bones.push(bone)
    return bone
  }
  const hips=add(add(root,'root'),'pelvis')
  const spine=['spine_01','spine_02','spine_03','spine_04','spine_05'].reduce(add,hips)
  const neck=add(spine,'neck_01')
  const head=add(add(neck,'neck_02'),'head')
  const jaw=add(head,'syntheticJaw')
  const teeth=add(jaw,'syntheticTeeth')
  const stud=new Mesh()
  teeth.add(stud)
  for(const s of ['l','r']){
    const hand=['clavicle','upperarm','lowerarm','hand'].reduce((p,n)=>add(p,n+'_'+s),spine)
    for(const digit of ['thumb','index','middle','ring','pinky'])
      [1,2,3].reduce((p,n)=>add(p,digit+'_0'+n+'_'+s),hand)
    ;['thigh','calf','foot','ball'].reduce((p,n)=>add(p,n+'_'+s),hips)
  }
  out.updateMatrixWorld(true)
  const skin=new BufferGeometry()
  skin.setAttribute('position',new Float32BufferAttribute([1,2,3],3))
  skin.setAttribute('skinIndex',new Uint16BufferAttribute([jaw,neck,teeth,head].map(b=>bones.indexOf(b)),4))
  skin.setAttribute('skinWeight',new Float32BufferAttribute([.2,.4,.1,.3],4))
  skin.morphAttributes.position=[new Float32BufferAttribute([0,-.03,0],3)]
  skin.morphTargetsRelative=true
  const mesh=new SkinnedMesh(skin)
  const skeleton=new Skeleton(bones)
  mesh.bind(skeleton)
  out.add(mesh)
  return {out,rig:{root,bones,skeleton},head,neck,stud,skin,mesh}
}

test('reduction preserves the bind pose, expression targets and rigid attachments',()=>{
  const {out,rig,head,neck,stud,skin,mesh}=fixture()
  const {skeleton}=rig
  const start=stud.getWorldPosition(new Vector3())
  reduceGameRig(out,rig)
  assert.equal(skeleton.bones.length,52)
  assert.equal(head.parent,neck)
  assert.equal(head.name,'mixamorigHead')
  assert.equal(stud.parent,head)
  assert.ok(stud.getWorldPosition(new Vector3()).distanceTo(start)<1e-6)
  assert.deepEqual([...skin.attributes.skinIndex.array],[skeleton.bones.indexOf(head),skeleton.bones.indexOf(neck),0,0])
  const w=skin.attributes.skinWeight.array
  assert.ok(Math.abs(w[0]-.6)<1e-6&&Math.abs(w[1]-.4)<1e-6&&w[2]===0&&w[3]===0)
  mesh.morphTargetInfluences[0]=1
  assert.ok(mesh.getVertexPosition(0,new Vector3()).distanceTo(new Vector3(1,1.97,3))<1e-6)
  head.position.y+=.1
  out.updateMatrixWorld(true)
  assert.ok(Math.abs(mesh.getVertexPosition(0,new Vector3()).distanceTo(new Vector3(1,1.97,3))-.06)<1e-6)
})
test('missing joints or invalid influences stop game export',()=>{
  const {out,rig,skin}=fixture()
  rig.bones.at(-1).name='bad_joint'
  assert.throws(()=>reduceGameRig(out,rig),/Missing or duplicate/)
  rig.bones.at(-1).name='ball_r'
  skin.attributes.skinIndex.array[0]=999
  assert.throws(()=>reduceGameRig(out,rig),/Invalid game skin/)
})
