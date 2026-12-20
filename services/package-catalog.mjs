// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {libraryProtocol,libraryRoute,libraryStatusRoute,contentItems} from './content-catalog.mjs'
// Fixed publisher inputs. The library also accepts a manifest ID, resolved
// only against allowlisted Anime Atelier objects. No client-supplied URLs or paths.
import {characterRoutes,requiredKeys} from './character-catalog.mjs'
import {anatomyArchive} from './anatomy-source.mjs'
import files from './pack-files.json' with {type:'json'}

const unreal='https://www.unrealengine.com/eula/unrealengine'
const epic={publisher:'Epic Games',terms:unreal,license:'Unreal Engine EULA · 5.9'}
export const groups={
  character:{...epic,title:'Character editor',use:'Body, head, rig, DNA and generated tables.'},
  skin:{...epic,title:'Skin detail',use:'Nine optional 2K normal and cavity maps in Skin.'},
  ...Object.fromEntries(contentItems.map(item=>[item.id,item])),
  athletic:{...epic,title:'Athletic shape',use:'Optional body source in BodySources.'},
  momentum:{title:'Momentum Human Rig',publisher:'Meta',license:'Apache 2.0',terms:'./body/NOTICE.txt',
    use:'Legacy body rig and studio shading. Repack the v1.2.2 rig locally.'},
  anatomy:{title:'Facial anatomy',publisher:'BodyParts3D',license:'CC BY 4.0',terms:'./licenses/BodyParts3D.txt',
    use:'Skull geometry for tissue simulation. Run the atlas converter locally.'},
  textiles:{title:'After Hours textile detail',publisher:'Anime Atelier · private authoring',revision:'after-hours-textiles-v1',
    license:'Local use only · distribution pending review',terms:'https://ai.google.dev/gemini-api/terms',
    source:'Local material swatches generated with Google Nano Banana from user-supplied references',
    use:'Optional garment surface maps. Import only an authorized local copy and reopen the workspace.'},
  stockings:{title:'Stocking detail',publisher:'Sakura Rabbit',license:'Rights review pending',
    use:'Fold, weave and tear maps. Only use locally converted files from a source you have permission to use.'}
}
// Verify size and digest together, including supported earlier versions.
export function fileVersions(record){
  return [record,record.legacy,record.original,...(record.previous??[])].filter(Boolean)
}
export function expectedHash(record,size){
  return fileVersions(record).find(pin=>pin.bytes===size)?.sha256
}
export function matchesHash(record,size,hash){
  return Number.isSafeInteger(size)&&typeof hash==='string'&&
    fileVersions(record).some(pin=>pin.bytes===size&&pin.sha256===hash)
}
export const entries=Object.entries(files)
export const textileKeys=entries.filter(([,record])=>record.group==='textiles').map(([key])=>key)
export const packageBase='/api/atelier/packages'
export const fileRoute=key=>packageBase+'/file/'+key
export const modelRoute=id=>packageBase+'/model/'+id
export const models={
  face:{title:'Face landmarks',use:'Find facial features in a reference photo.',bytes:3758596,
    url:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    sha256:'64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'},
  pose:{title:'Body landmarks',use:'Match a pose and silhouette to a reference photo.',bytes:9398198,
    url:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
    sha256:'5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1'}
}
for(const [id,file] of Object.entries(models))Object.freeze(Object.assign(file,{
  publisher:'Google MediaPipe',license:'Apache 2.0',terms:'./licenses/MediaPipe.txt',
  revision:'mediapipe-v1-'+file.sha256,path:id+'.task'
}))
Object.freeze(models)
// Speech to face shapes. Converted to ONNX from the upstream checkpoint and
// published unchanged in weights (stored as fp16). Local only: the runner
// reads it from disk, so the editor never downloads it into the browser.
export const voices={
  lipsync:{title:'Lip sync',use:'Animate face shapes from recorded speech on this computer.',
    publisher:'Alibaba 3DAIGC · LAM-A2E',license:'Apache 2.0',terms:'./licenses/LAM-A2E.txt',
    source:'https://huggingface.co/chibifire/lam-a2e-onnx',local:true,runtime:'voice',
    url:'https://huggingface.co/chibifire/lam-a2e-onnx/resolve/77a4645c3909f946b0c5ba2733c66b05b9012fe8/lam_a2e_streaming_fp16w.onnx',
    bytes:201628094,sha256:'c0f736292a4b145e53d71213219a276487a4616acf111089b63bcbb94e72921e',
    revision:'lam-a2e-77a4645c3909f946b0c5ba2733c66b05b9012fe8',path:'lam_a2e_streaming_fp16w.onnx'}
}
for(const item of Object.values(voices))Object.freeze(item)
Object.freeze(voices)
// The open character pack replaces the Epic data for Momentum characters.
// Published on this repository's releases; see scripts/body/pack.py and
// scripts/body/studio-maps.mjs for how each file is made.
const openRelease='https://github.com/V-Sekai-fire/anime-atelier/releases/download/open-character-v1/'
const openPack=(title,file,key,license,terms)=>({title,publisher:'Meta · Anime Atelier',license,terms,
  source:'https://github.com/V-Sekai-fire/anime-atelier/releases/tag/open-character-v1',
  url:openRelease+file,key,path:'open-character-'+file,direct:true,
  use:'Open character pack for Momentum characters. Replaces the Epic Games character data.'})
export const characters={
  openBody:openPack('Open character body','momentum.fmr','Addons/body/momentum.fmr','Apache 2.0','./body/NOTICE.txt'),
  openSkin:openPack('Open character skin optics','momentum.skin','Addons/studio/momentum.skin','MIT','./licenses/Open-Character.txt'),
  openShade:openPack('Open character shading','momentum.ao','Addons/studio/momentum.ao','MIT','./licenses/Open-Character.txt')
}
for(const [id,item] of Object.entries(characters))Object.freeze(Object.assign(item,{
  bytes:files[item.key].bytes,sha256:files[item.key].sha256,revision:id+'-v1-'+files[item.key].sha256
}))
// The editor can open with these files alone (Momentum characters).
export const openCharacterReady=present=>Object.values(characters).every(item=>present.includes(item.key))
export const conversions={
  anatomy:{...groups.anatomy,bytes:2797236,key:'Addons/anatomy/atlas.json',path:'atlas.json',
    url:anatomyArchive.url,
    use:'Download selected skull surfaces and simplify them locally for tissue simulation.'}
}
for(const [id,item] of Object.entries(conversions))Object.freeze(Object.assign(item,{
  revision:id+'-v1-'+files[item.key].sha256
}))
export const managed=Object.freeze({...models,...voices,...characters,...conversions})

export const packageRoutes=new Map([
  [packageBase,['GET']],
  [libraryRoute,['GET','POST']],[libraryStatusRoute,['GET']],
  ...characterRoutes,
  ...entries.map(([key])=>[fileRoute(key),['GET']]),
  ...Object.keys(managed).map(id=>[modelRoute(id),['GET','POST']])
])

// Older Companions reject unknown routes before CORS. Probing one would
// look like a network failure and disconnect the entire editor session.
export function supportsPackageRoute(path,service){
  if(path===libraryRoute||path===libraryStatusRoute)return service?.library===libraryProtocol
  return packageRoutes.has(path)
}

export function inventory(present){
  const found=new Set(present)
  return Object.fromEntries(Object.keys(groups).map(id=>{
    const list=id==='character'?requiredKeys:entries.filter(([,record])=>record.group===id).map(([key])=>key)
    const missing=list.filter(key=>!found.has(key))
    return [id,{count:list.length,bytes:list.reduce((n,key)=>n+files[key].bytes,0),missing}]
  }))
}

// Only these add-ons can be requested by their legacy asset URLs.
export const addonPaths=new Map(entries.filter(([key])=>key.startsWith('Addons/')&&(!/\.(txt|json)$/.test(key)||key.startsWith('Addons/accessories/')))
  .map(([key])=>[key.slice('Addons/'.length),key]))
export const atlasKey='Addons/anatomy/atlas.json'
export const contactKey='Addons/stockings/contact.txt'
