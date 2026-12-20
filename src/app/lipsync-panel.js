// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Lip sync for the Momentum Human Rig: bake a recording into Unified
// Expressions shapes on this computer, then play it on the MHR face.
import {ensureCompanion,localFetch} from '../platform/companion.js'
import {packageStatus} from '../platform/packages.js'
import {managed,modelRoute} from '../../services/package-catalog.mjs'
import {packageSize,terms,transferPackage} from './package-install.js'
import {attr,button,div,h,icon,info,pressed,readFile,span,titleRow,tool} from './ui.js'
import {getAsset,saveAsset} from './storage.js'
import {lipsyncSlot,maxVoiceBytes,maxVoiceSeconds,readVoiceFacs,voiceRate,waveform} from '../motion/voice.js'
import {toMhrExpressions} from '../motion/mhr-face.js'
import './voice.css'

const accept='audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aac,.webm'
const basename=name=>name.replace(/\.[^.]+$/,'')||name
const clock=t=>Math.floor(t/60)+':'+(t%60).toFixed(2).padStart(5,'0')

async function decode(file){
  if(!file.size||file.size>maxVoiceBytes)throw Error('Choose a nonempty audio file up to 64 MiB.')
  const bytes=await file.arrayBuffer()
  const recording=await new OfflineAudioContext(1,1,voiceRate).decodeAudioData(bytes.slice(0))
    .catch(()=>{throw Error('Cannot read this audio. Try WAV or MP3.')})
  if(recording.duration<.02||recording.duration>maxVoiceSeconds)throw Error('Choose a recording between 0.02 seconds and 10 minutes.')
  const mono=new Float32Array(recording.length)
  for(let c=0;c<recording.numberOfChannels;c++){
    const input=recording.getChannelData(c)
    for(let i=0;i<input.length;i++)mono[i]+=input[i]/recording.numberOfChannels
  }
  return {bytes,mono}
}

export function lipsyncPlayback(ctx){
  let key,installed=null,take=null,audio=null,raf=0,time=0,refresh=()=>{}
  const current=()=>ctx.s.attachments[key]
  const takes=()=>Object.entries(ctx.s.attachments).filter(([slot])=>lipsyncSlot(slot)).reverse()

  async function checkInstalled(){
    try{installed=(await packageStatus()).installed?.includes('lipsync')??false}catch{installed=false}
    refresh()
  }
  async function install(){
    if(!await ensureCompanion('packages'))return
    const item=managed.lipsync
    await ctx.task('Installing lip sync…',()=>transferPackage(item,modelRoute('lipsync'),undefined,(bytes,message)=>{
      ctx.dom.busy.textContent=message||'Downloading lip sync · '+packageSize(bytes)+' / '+packageSize(item.bytes)
    }))
    await checkInstalled()
  }
  async function bake(file){
    if(!await ensureCompanion('lipsync'))return
    const {bytes,mono}=await decode(file)
    ctx.dom.busy.textContent='Baking lip sync on this computer…'
    const response=await localFetch('lipsync','/api/voice/lipsync',{
      method:'POST',headers:{'Content-Type':'application/octet-stream'},body:mono
    },{interactive:false})
    if(!response.ok||response.headers.get('Content-Type')!=='application/octet-stream'){
      const reason=response.headers.get('Content-Type')==='text/plain'&&await response.text()
      throw Error(reason||'Check that Companion is running and try again.')
    }
    const record=new Uint8Array(await response.arrayBuffer())
    const {length}=readVoiceFacs(record)
    if(length!==mono.length/voiceRate)throw Error('The baked animation does not match the recording.')
    const data=new Uint8Array(record.length+bytes.byteLength)
    data.set(record);data.set(new Uint8Array(bytes),record.length)
    const mime=/^audio\/[a-z0-9.+_-]{1,64}$/i.test(file.type)?file.type:'audio/wav'
    return saveAsset(data,file.name.trim()||'Voice',{duration:length,peaks:waveform(mono),mime})
  }

  function show(t){
    // Each frame re-evaluates the MHR face with the sampled expressions.
    const expressions=toMhrExpressions(take.sample(t).raw)
    ctx.stage.update(ctx.fitIdentity(false,ctx.s,{expressions}),ctx.s.look,false)
  }
  function tick(){
    if(!audio)return
    time=audio.currentTime
    show(time)
    refresh()
    if(!audio.paused)raf=requestAnimationFrame(tick)
  }
  async function play(){
    if(audio&&!audio.paused){audio.pause();cancelAnimationFrame(raf);refresh();return}
    if(!audio){
      const item=current()
      if(!item)return
      const clip=readVoiceFacs(new Uint8Array(await getAsset(item.id)),item)
      take={sample:clip.sampler(),length:clip.length}
      audio=new Audio(URL.createObjectURL(new Blob([clip.audioBytes],{type:item.mime})))
      audio.onended=()=>{cancelAnimationFrame(raf);refresh()}
      audio.onerror=()=>ctx.error(Error('This recording cannot be played in your browser. Try WAV or MP3.'))
      audio.currentTime=time
    }
    await audio.play()
    tick()
  }
  function stop(){
    cancelAnimationFrame(raf)
    if(audio){audio.pause();URL.revokeObjectURL(audio.src)}
    const wasActive=!!audio
    audio=null;take=null;time=0
    if(wasActive)ctx.draw()
    refresh()
  }

  function panel(){
    const area=div('param-body motion-panel')
    if(installed===null)checkInstalled()
    if(!current())key=takes()[0]?.[0]
    const item=managed.lipsync
    const intro=div('pad stack voice-import',titleRow('Lip sync'))
    const download=button('Download lip sync',()=>install().catch(e=>ctx.error(e)),'Download','primary fill')
    const licence=info(h('span','',['LAM-A2E model and voice runtime · ',packageSize(item.bytes),' · ',terms(item),'. Runs on this computer.']))
    const upload=button('Upload and bake voice',async()=>{
      const file=await readFile(accept)
      if(!file)return
      stop()
      const entry=await ctx.task('Reading recording…',()=>bake(file))
      if(!entry)return
      key='lipsync_'+entry.id
      ctx.edit(s=>{s.attachments[key]=entry},'commit',{scene:false,panel:true})
      ctx.focus('head')
      ctx.notify('Baked lip sync. Save the project to keep this recording.')
    },'Upload','primary fill')
    intro.append(download,licence,upload,info('Bakes the face from speech locally, up to 10 minutes and 64 MiB. The tongue is not animated yet.'))
    area.append(intro)

    const playButton=tool('Play','Play voice',()=>play().catch(e=>ctx.error(e)))
    const stopButton=tool('Square','Stop voice',stop)
    const timeLabel=span('motion-clock')
    const range=attr(h('input','motion-time'),{type:'range',min:0,step:'any','aria-label':'Voice time'})
    range.oninput=()=>{
      time=+range.value
      if(audio){audio.currentTime=time;if(take)show(time)}
      refresh()
    }
    const transport=div('motion-transport voice-player',timeLabel,range,div('motion-buttons',playButton,stopButton))
    area.append(div('pad stack motion-main',transport))

    const list=div('stack')
    for(const [slot,entry] of takes()){
      const pick=button(basename(entry.name),()=>{stop();key=slot;ctx.panel(true)},'Play','motion-item',entry.name)
      pick.append(span('motion-seconds',clock(entry.duration)))
      pressed(pick,slot===key)
      const remove=tool('Trash2','Remove '+entry.name,()=>{
        stop()
        ctx.edit(s=>{delete s.attachments[slot]},'commit',{scene:false,panel:true})
      })
      list.append(div('voice-take',pick,remove))
    }
    area.append(div('motion-group voice-takes',h('h3','','Project recordings'),list))

    refresh=()=>{
      if(!area.isConnected)return
      const ready=installed===true,entry=current()
      download.hidden=licence.hidden=installed!==false
      upload.disabled=!ready
      transport.hidden=!entry
      if(!entry)return
      const playing=!!audio&&!audio.paused
      playButton.replaceChildren(icon(playing?'Pause':'Play'))
      playButton.setAttribute('aria-label',playButton.title=playing?'Pause voice':'Play voice')
      range.max=entry.duration
      range.value=time
      timeLabel.textContent=clock(time)+' / '+clock(entry.duration)
    }
    refresh()
    return area
  }
  return {panel,play,stop,get active(){return !!audio}}
}
