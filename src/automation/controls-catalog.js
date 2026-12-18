// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {sculptOffsets} from '../app/sculpt-offsets.js'
import {localControls} from '../epic/sculpt.js'
import {designControls,identityBase} from '../epic/design.js'
import {breastControls,physicsControls,physicsSettings,regionSettings} from '../epic/breasts.js'
import {gluteControls} from '../epic/glutes.js'
import {digitControls} from '../extremities/controls.js'
import {footFields,sourceFootDetail} from '../extremities/foot-detail.js'
import {anatomy} from '../head/anatomy.js'
import {allPresets} from '../head/catalog.js'
import {crownControls,smileControls} from '../head/dental-identity.js'
import {appearanceControls} from '../portrait/complexion.js'
import {skinGroups} from '../skin/parameters.js'
import {isRigged} from '../rig/modes.js'
import {CommandError} from './errors.js'

const sides=['left','right']
const headFields=[
  ['scale','Head scale',.8,1.3],['detailScale','Global delta',0,1],
  ['neckInfluence','Face influence on neck',0,1],['globalDelta','Identity strength',0,2]
].map(([id,label,min,max])=>({id,label,min,max,step:.01,default:1}))

// Only editor-owned keys and writers enter this registry. The requested ID
// is an opaque Map key, never a user-supplied path into a project.
export function controlCatalog(ctx){
  const {s,body:b,model:m,bounds}=ctx,locked=isRigged(s)
  const entries=new Map()
  function add(prefix,group,c,value,write,readOnly=locked){
    const id=prefix+'.'+c.id
    if(entries.has(id))throw Error('Duplicate slider definition '+id)
    const info={id,label:c.label,group,unit:c.unit??'',min:c.min,max:c.max,step:c.step??1,value,readOnly}
    entries.set(id,{info,write})
  }
  function fields(prefix,group,items,record,readOnly=locked){
    for(const c of items)add(prefix,group||c.group,c,record[c.id]??c.default??0,v=>record[c.id]=v,readOnly)
  }

  for(const c of b.controls){
    const {id}=c
    add('body',c.group,{...c,...bounds[id],unit:c.metric?'cm':''},
      s.targets[id]??(m.creatorValues||m.values)[id],v=>s.targets[id]=v,!!(locked||ctx.fixed||c.diagnostic))
  }
  if(s.engine==='epic'){
    if(!ctx.fixed&&ctx.runtime?.athletic)fields('bodyDetail','Definition',[
      {id:'muscleDefinition',label:'Muscle definition',min:0,max:100,unit:'%'}
    ],s.detail)
    const {native,presets,rawNames}=b
    if(!ctx.fixed&&!ctx.file&&!s.prior&&!s.layers.length&&native?.identityNames&&Object.hasOwn(presets,s.preset)){
      const defaults=designControls[s.preset]??{}
      const seed=s.sourceRaw?identityBase(native,presets,s.preset):null
      for(const id of native.identityNames.filter(k=>k.startsWith('local_'))){
        const index=rawNames.indexOf(id)
        const value=seed?s.sourceRaw[index]-seed[index]:defaults[id]??0
        add('identity','Regional identity',{id,label:id.slice(6).replaceAll('_',' '),min:-3,max:3,step:.01},value,v=>{
          const original=s.sourceRaw??native.identityControls(identityBase(native,presets,s.preset),defaults)
          s.sourceRaw=Array.from(native.identityControls(original,{[id]:v-value}))
          s.prior=null
        })
      }
    }
    for(const [id,label,min=-100,max=100] of localControls)
      add('sculpt','Body sculpt',{id,label,min,max,unit:'%'},s.detail[id]??0,v=>{s.custom=true;s.detail[id]=v})
    for(const [id,[label,min,max]] of Object.entries(sculptOffsets))
      add('offset','Body offset',{id,label,min,max,unit:'mm',step:.1},s.detail.survey?.[id]??0,v=>{
        s.custom=true
        const survey=s.detail.survey??={}
        survey[id]=v
      })
    if(!ctx.fixed)for(const [key,items] of [['breasts',breastControls],['glutes',gluteControls]]){
      for(const side of sides)for(const c of items)
        add(key+'.'+side,key+' '+side,c,s.detail[key]?.[side]?.[c.id]??0,v=>{
          const shape=s.detail[key]??={}
          shape.physics??=physicsSettings()
          const values=shape[side]??={}
          values[c.id]=v
          const next=regionSettings(shape,items)
          if(next)s.detail[key]=next
          else delete s.detail[key]
        })
      for(const c of physicsControls)add(key+'.physics',key+' physics',{...c,min:0,max:100,unit:'%'},
        s.detail[key]?.physics?.[c.id]??c.default,v=>{
          const shape=s.detail[key]??={}
          shape.physics=physicsSettings(shape.physics)
          shape.physics[c.id]=v
        })
    }
    for(const side of sides){
      for(const c of digitControls){
        if(c.id==='toePlates')continue
        const get=id=>s.digits[side][id]??s.digits[id]??0
        add('digits.'+side,c.area+' '+side+' · '+c.group,c,get(c.id),v=>s.digits[side][c.id]=v,
          !!((locked&&c.kind!=='pose')||(c.plate&&!get('toePlates'))))
      }
      for(const c of footFields)add('foot.'+side,'Foot surface '+side,c,
        s.look.footDetail?.[side]?.[c.id]??sourceFootDetail[side][c.id],v=>{
          const detail=s.look.footDetail??={}
          const values=detail[side]??={...sourceFootDetail[side]}
          values[c.id]=v
        },false)
    }
  }
  if(b.head){
    const h=s.head
    fields('head','Head parameters',headFields,h)
    for(const c of b.head.controls)add('face',c.group,c,h.values[c.id]??allPresets[h.preset]?.values?.[c.id]??0,v=>h.values[c.id]=v)
    for(const [group,items] of Object.entries(anatomy))for(const c of items){
      const read=side=>h.anatomy?.[side]?.[c.id]??0
      const gap=c.paired?Math.abs(read('left')-read('right'))/2:0
      for(const side of c.paired?['both']:sides){
        const active=c.paired?sides:[side]
        const value=active.reduce((sum,k)=>sum+read(k),0)/active.length
        add('anatomy.'+side,group+' '+side,{...c,min:gap-100,max:100-gap,step:.5},value,v=>{
          for(const k of active){
            const map=((h.anatomy??={})[k]??={}),next=read(k)+(v-value)
            if(next)map[c.id]=next
            else delete map[c.id]
          }
        },locked||gap>=100)
      }
    }
    fields('expression','',b.head.expressions,h.expression,false)
    for(const [i,id] of b.head.rawControls.entries())add('activation','Rig expression',{id,label:id,min:0,max:1,step:.01},
      h.rawExpression[id]??m.head?.raw?.[i]??0,v=>h.rawExpression[id]=v,false)
    for(const c of [...b.head.teethControls,...crownControls])
      add('teeth','Dental identity',c,h.teeth[c.id]??0,v=>{
        if(c.id==='variation')delete h.teeth.variant
        h.teeth[c.id]=Math.fround(v)
      })
    for(const c of smileControls)add('smile','Smile style',c,h.smileStyle?.[c.id]??0,v=>(h.smileStyle??={})[c.id]=v)
  }
  for(const {name,controls} of skinGroups)fields('skin',name,controls,s.look,false)
  fields('appearance','',appearanceControls.filter(c=>c.type==='range'&&c.group!=='Skin'),s.look,false)
  return entries
}

export function listControls(catalog,{ids,query='',offset,limit}){
  const term=query.toLowerCase()
  const all=ids?ids.map(id=>lookup(catalog,id)):[...catalog.values()]
  const matches=all.map(e=>e.info).filter(c=>(c.id+' '+c.label+' '+c.group).toLowerCase().includes(term))
  return {total:matches.length,offset,controls:matches.slice(offset,offset+limit)}
}
function lookup(catalog,id){
  const entry=catalog.get(id)
  if(!entry)throw new CommandError('Unknown slider. List the current controls first.')
  return entry
}
export function setControls(ctx,catalog,changes){
  const seen=new Set(),writers=[]
  for(const {id,value,expected} of changes){
    const {info,write}=lookup(catalog,id)
    if(seen.has(id))throw new CommandError('Duplicate slider ID in batch.')
    seen.add(id)
    if(expected!==undefined&&expected!==info.value)
      throw new CommandError('Slider changed: '+id+'. Read controls again before editing.')
    if(info.readOnly)throw new CommandError('Slider is currently locked: '+id)
    if(!Number.isFinite(value)||value<info.min||value>info.max)
      throw new CommandError('Value outside slider range: '+id)
    if(info.step===1&&!Number.isInteger(value))throw new CommandError('Expected a whole number: '+id)
    writers.push(()=>write(value))
  }
  const state=ctx.s
  const resetFit=changes.some(({id})=>id.startsWith('identity.'))
  const measure=resetFit||changes.some(({id})=>id.startsWith('body.'))
  ctx.edit(()=>{for(const write of writers)write()},'commit',{panel:true,measure,resetFit})
  // The editor restores a fresh state object on failed or rig-locked edits.
  if(ctx.s!==state)throw new CommandError('The editor rejected this batch. Check the rig and active constraints.')
  return {applied:changes.map(({id,value})=>({id,value}))}
}
