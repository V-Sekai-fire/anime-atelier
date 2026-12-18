// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// A revision identifies the exact UTF-8 manifest by byte length and digest.
// Stable routes let a newer editor request data with an existing Companion.
import files from './pack-files.json' with {type:'json'}
import accessories from './accessory-catalog.json' with {type:'json'}

export const libraryProtocol=1
export const libraryRoute='/api/atelier/packages/library'
export const libraryStatusRoute=libraryRoute+'/status'
export const contentOrigin='https://anime-atelier.chibifire.com/library/'
export const contentItems=[{
  id:'porcelain',version:1,kind:'skin',title:'Soft Porcelain',publisher:'Anime Atelier',
  revision:'351-64f10baa24f84da7ebecc361b415ed1eb6e457d47dd8a05bdbd38b7100541b77',
  dependencies:['character'],starter:true,distributable:true,
  terms:'./licenses/index.html#porcelain',license:'MIT',source:contentOrigin,
  use:'Color, roughness and bump maps for Style → Skin.',
  keys:['color','gray','normal'].map(name=>'Addons/skin/porcelain/'+name+'.png')
},{
  id:'sora-05',version:1,kind:'face',title:'Sora 05',publisher:'Anime Atelier',
  revision:'161-b8ed8cab945b66587b5412c26b08726b8c14fe653d39145c2d5dc8922e63745e',
  dependencies:['character'],starter:true,distributable:true,
  terms:'./licenses/index.html#library',license:'Anime Atelier content terms',source:contentOrigin,
  use:'Editable face, complexion, lips and neck fit for Face → Shape → Face presets.',
  keys:['Addons/faces/sora-05.face']
},{
  id:'shadow-blonde',version:1,kind:'hairstyle',title:'Shadow Blonde · Layered Waves',publisher:'Anime Atelier',
  revision:'259-9302655b7330d74dfbc1b30f63925134eb9df62de2a6d8ecdcdcebb2fdd1cd52',
  dependencies:['character'],starter:true,distributable:true,
  terms:'./licenses/index.html#library',license:'Anime Atelier content terms',source:contentOrigin,
  use:'Editable layered waves with dark roots for Hair → Hairstyle → Library.',
  strandSha256:'e4cfa0fa964cc28c4384a9133553e5d188f32d342d74d69f188c04f16e162815',
  keys:['Addons/hairstyles/shadow-blonde.jpg','Addons/hairstyles/shadow-blonde.hair']
},...accessories.map(item=>({...item,kind:'accessories',dependencies:['character'],source:contentOrigin}))
].map(item=>Object.freeze({...item,route:libraryRoute,bytes:item.keys.reduce((sum,key)=>sum+files[key].bytes,0)}))
export const contentFiles=new Map(contentItems.flatMap(item=>item.keys.map((key,index)=>[key,{item,index}])))
export const manifestBytes=({id,version},records)=>JSON.stringify({format:'atelier-content-1',id,version,
  files:records.map(({bytes,sha256})=>({bytes,sha256}))})
export const contentManifest=item=>manifestBytes(item,item.keys.map(key=>files[key]))
export function manifestRecord(revision){
  const match=typeof revision==='string'&&/^([1-9][0-9]{0,4})-([a-f0-9]{64})$/.exec(revision)
  if(!match||Number(match[1])>16384)throw Error('Invalid library revision.')
  return {bytes:Number(match[1]),sha256:match[2]}
}
export const objectName=record=>'library/'+record.sha256
export const libraryItems=contentItems.filter(item=>item.distributable)
export const libraryObjects=new Map(libraryItems.flatMap(item=>[manifestRecord(item.revision),...item.keys.map(k=>files[k])]
  .map(record=>[objectName(record),record])))
