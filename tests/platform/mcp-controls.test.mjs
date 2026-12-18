// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import test from 'node:test'
import {commands} from '../../src/automation/controls-protocol.js'
import {run} from '../../src/automation/controls.js'
import {CommandError} from '../../src/automation/errors.js'

function editor(){
  const s={
    engine:'epic',targets:{},look:{},digits:{left:{},right:{}},detail:{},custom:false,layers:[],
    head:{values:{},teeth:{},expression:{},rawExpression:{}}
  }
  const height={id:0,label:'Height',min:135,max:210,step:.01,metric:true,group:'Global'}
  const head={
    controls:[{id:'width',label:'Width',min:-100,max:100,group:'Face',step:1}],
    expressions:[],rawControls:[],teethControls:[]
  }
  const ctx={s,body:{controls:[height],head},bounds:[{min:150,max:195}],model:{values:[163.5]},undo:[],
    edit(write,phase,options){
      assert.equal(phase,'commit')
      this.undo.push(structuredClone(this.s))
      this.options=options
      write(this.s)
    }
  }
  function call(tool,input={},signal=new AbortController().signal){
    const name='atelier_'+tool,spec=commands[name]
    return spec.outputSchema.parse(run(ctx,name,spec.inputSchema.parse(input),{signal,progress(){}}))
  }
  return {ctx,call}
}

test('character sliders use current bounds, stable IDs and one undo checkpoint across groups',()=>{
  const {ctx,call}=editor(),start=structuredClone(ctx.s)
  const ids=['body.0','face.width','digits.left.grip','skin.skinBlood']
  const before=call('list_controls',{ids}).controls
  assert.deepEqual(before[0],{id:'body.0',group:'Global',label:'Height',unit:'cm',min:150,max:195,step:.01,value:163.5,readOnly:false})
  const changes=ids.map((id,i)=>({id,value:[166.25,12,11,32][i]}))
  assert.deepEqual(call('set_controls',{changes}),{applied:changes})
  assert.equal(ctx.undo.length,1)
  assert.equal(ctx.options.measure,true)
  assert.deepEqual(call('list_controls',{ids}).controls.map(({id,value})=>({id,value})),changes)
  assert.equal(ctx.s.digits.right.grip,undefined)
  ctx.s=ctx.undo.pop()
  assert.deepEqual(ctx.s,start)
  assert.deepEqual(call('list_controls',{ids}).controls,before)
})

test('unknown, duplicate, rig-locked, cancelled and invalid batches leave every slider untouched',()=>{
  const {ctx,call}=editor()
  const first={id:'face.width',value:12}
  for(const invalid of [first,{id:'body.0',value:149},{id:'teeth.seed',value:2.3},
    {id:'__proto__.x',value:32},{id:'targets.0',value:170}]){
    assert.throws(()=>call('set_controls',{changes:[first,invalid]}),CommandError)
  }
  assert.throws(()=>call('set_controls',{changes:[first]},AbortSignal.abort()),{name:'AbortError'})
  ctx.s.rig={version:1,mode:'joints'}
  assert.throws(()=>call('set_controls',{changes:[first]}),/locked/)
  assert.deepEqual(ctx.s.head.values,{})
  assert.equal(ctx.undo.length,0)
})

test('measurements distinguish pins, fitted and sculpted values, and use millimetres for landmarks',()=>{
  const {ctx,call}=editor()
  ctx.s.engine='momentum'
  delete ctx.body.head
  ctx.s.targets[0]=171
  ctx.model.creatorValues=[170]
  ctx.model.positions=[.1,1.5,-.2,0,1.8,0]
  ctx.body.landmarks={left:{wrist:0},crown:1}
  const report=call('measurements')
  assert.deepEqual(report.measurements[0],{id:'body.0',group:'Global',label:'Height',unit:'cm',
    target:171,fitted:170,value:163.5,min:150,max:195,readOnly:false})
  assert.deepEqual(report.landmarks[0],{id:'body.left.wrist',label:'left wrist',x:100,y:1500,z:-200})
})

test('camera capture validates size and preset, and restores the viewport even on a rendering failure',()=>{
  const {ctx,call}=editor()
  assert.throws(()=>call('capture',{width:8192}))
  assert.throws(()=>call('capture',{focus:'unknown'}))
  const calls=[]
  ctx.dom={}
  ctx.stage={camera:{aspect:2,updateProjectionMatrix(){}},renderer:{
    getSize:v=>v.set(960,480),getPixelRatio:()=>2,setDrawingBufferSize:(...args)=>calls.push(args)
  }}
  ctx.view={save:()=>42,focus(){throw Error('Render failed')},restore:saved=>calls.push(saved)}
  assert.throws(()=>call('capture',{width:400,height:500,focus:'eyes'}),/Render failed/)
  assert.deepEqual(calls,[[400,500,1],[960,480,2],42])
  assert.equal(ctx.stage.camera.aspect,2)
})

test('regional identity reads reuse the measured preset without mutating the live fit',()=>{
  const {ctx,call}=editor()
  const key='local_neck_0'
  let reads=0
  const native={
    identityNames:[key],
    evaluate(prior,preset,options){
      assert.equal(options.inspectOnly,true)
      reads++
      return {raw:[.5]}
    },
    identityControls:(prior,channels)=>[prior[0]+channels[key]]
  }
  Object.assign(ctx.body,{native,rawNames:[key],presets:{sample:{}}})
  Object.assign(ctx.s,{preset:'sample',sourceRaw:[.75]})
  const ids=['identity.'+key]
  assert.equal(call('list_controls',{ids}).controls[0].value,.25)
  call('set_controls',{changes:[{id:ids[0],value:.5}]})
  assert.equal(ctx.options.resetFit,true)
  assert.equal(call('list_controls',{ids}).controls[0].value,.5)
  assert.equal(reads,1)
})

test('stale reads reject the entire batch before any write or undo checkpoint',()=>{
  const {ctx,call}=editor()
  const changes=[{id:'face.width',value:12,expected:0},{id:'body.0',value:167,expected:163.5}]
  ctx.s.targets[0]=165
  assert.throws(()=>call('set_controls',{changes}),/Slider changed: body\.0/)
  assert.deepEqual(ctx.s.head.values,{})
  assert.equal(ctx.undo.length,0)
  changes[1].expected=165
  assert.deepEqual(call('set_controls',{changes}).applied,[{id:'face.width',value:12},{id:'body.0',value:167}])
  assert.equal(ctx.undo.length,1)
})
