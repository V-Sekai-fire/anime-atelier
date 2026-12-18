// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {mcpPorts} from '../../companion/ports.mjs'
import {commands,endpoint,maxInput,maxOutput,permission,port,proof,request,sign} from './protocol.js'
import {clearPendingFit,CommandError,runEditorCommand} from './editor.js'

const duration=5*60_000
export function editorSession(ctx){
  const changes=new EventTarget()
  let active=null,message='Off'
  function update(value){
    message=value
    changes.dispatchEvent(new Event('change'))
  }
  function connected(){
    update('Connected · '+(active.access==='control'?'Editor control':'Inspect only'))
  }
  function openingProject(signal){
    return !!signal&&!signal.aborted&&active?.job?.name==='atelier_open_project'&&active.job.abort.signal===signal
  }
  function setPermission(scope,allowed){
    if(!active)return
    if(scope==='control'){
      active.access=allowed?'control':'inspect'
      if(!allowed)active.files=active.capture=false
    }else if(active.access==='control'&&['files','capture'].includes(scope))active[scope]=allowed
    else return
    if(!allowed){
      if(scope==='control'||scope===permission(active.job?.name))active.job?.abort.abort()
      if(scope!=='capture')clearPendingFit(ctx)
    }
    if(active.paired)connected()
    else update(message)
  }
  function disable(reason='Off'){
    const old=active
    active=null
    old?.job?.abort.abort()
    clearPendingFit(ctx)
    clearTimeout(old?.expiry)
    clearTimeout(old?.retry)
    old?.socket?.close()
    update(reason)
  }
  async function dispatch(session,socket,{id,name,args,api}){
    const send=fields=>{
      if(session!==active||socket.readyState!==WebSocket.OPEN)return
      const packet=JSON.stringify({id,...fields})
      if(packet.length>maxOutput||packet.length>maxOutput/3&&new TextEncoder().encode(packet).length>maxOutput)
        socket.send(JSON.stringify({id,error:'Result too large. Request a smaller capture or page.'}))
      else socket.send(packet)
    }
    if(session.job)return send({error:'Wait for the current editor command.'})
    const abort=new AbortController(),{signal}=abort
    session.job={name,abort}
    let timer,stage='Working…'
    const progress=label=>{
      if(signal.aborted||session.job?.abort!==abort)return
      if(label)stage=String(label).slice(0,180)
      send({progress:stage})
    }
    try{
      if(commands[name].handler){
        if(!api)throw new CommandError('Update Companion to use this tool.')
        timer=setInterval(progress,5000)
      }
      const result=await runEditorCommand(ctx,session.access,name,args,{files:session.files,capture:session.capture,signal,progress})
      signal.throwIfAborted()
      if(openingProject(signal)){
        clearPendingFit(ctx)
        session.origin=ctx.origin
      }
      // Preserve the original snapshot shape for older Companion builds.
      if(!api){
        delete result.busyReason
        delete result.files
        delete result.capture
      }
      send({result})
    }catch(e){
      const error=signal.aborted?'Access revoked. Inspect the editor before retrying.':
        e instanceof CommandError?e.message.slice(0,180):'Could not run this editor command.'
      send({error})
    }finally{
      clearInterval(timer)
      session.job=null
      if(session===active&&ctx.origin!==session.origin)disable('Project changed')
    }
  }
  function connect(session){
    if(session!==active)return
    if(Date.now()>=session.until)return disable('Pairing expired. Enable again for a new code.')
    let socket
    try{socket=session.socket=new WebSocket('ws://127.0.0.1:'+session.port+endpoint)}
    catch{return disable('Local connections are blocked in this browser.')}
    const nonce=crypto.randomUUID()
    let checking=false
    socket.onopen=()=>{if(active===session)socket.send(JSON.stringify({nonce}))}
    socket.onclose=()=>{
      if(session!==active||socket!==session.socket)return
      if(session.paired)return disable('Disconnected')
      if(!session.retrying){
        session.retrying=true
        update('Bridge unreachable · Retrying every 2.5 seconds')
      }
      session.retry=setTimeout(()=>connect(session),2500)
    }
    socket.onmessage=async({data})=>{
      if(session!==active||socket!==session.socket)return
      try{
        if(ctx.origin!==session.origin)return disable('Project changed')
        if(typeof data!=='string'||data.length>(session.paired?maxInput:4096))throw Error()
        const packet=JSON.parse(data)
        if(!session.paired){
          if(checking||Date.now()>=session.until)throw Error()
          checking=true
          const packetProof=proof.parse(packet)
          const expected=await sign(session.code,nonce,'bridge')
          if(expected!==packetProof.signature)throw Error()
          const signature=await sign(session.code,nonce,'editor')
          if(session!==active||socket!==session.socket)return
          if(Date.now()>=session.until||ctx.origin!==session.origin)throw Error()
          socket.send(JSON.stringify({signature}))
          session.paired=true
          session.code=null
          clearTimeout(session.expiry)
          connected()
          return
        }
        await dispatch(session,socket,request.parse(packet))
      }catch{if(session===active)disable('Pairing or protocol error. Enable again for a new code.')}
    }
  }
  function enable(control,launcher,{files=false,capture=false}={}){
    if(active)return
    const code=crypto.randomUUID()
    active={code,launcher,files:control&&files,capture:control&&capture,port:mcpPorts.includes(launcher?.port)?launcher.port:port,access:control?'control':'inspect',origin:ctx.origin,until:Date.now()+duration,
      expiry:setTimeout(()=>disable('Pairing expired. Enable again for a new code.'),duration)}
    update('Ready to pair · Copy instructions below')
  }
  window.addEventListener('atelier-companion-disconnected',()=>{
    if(active?.launcher)disable('Companion disconnected')
  })
  window.addEventListener('atelier-projects-changed',()=>{
    if(active?.files)setPermission('files',false)
  })
  window.addEventListener('pagehide',()=>disable())
  return {
    enable,disable,setPermission,openingProject,changes,
    get files(){return !!active?.files},
    get capture(){return !!active?.capture},
    get port(){return active?.port},
    get retrying(){return !!active?.retrying&&!active.paired},
    get status(){return message},
    get enabled(){return !!active},
    get control(){return active?.access==='control'},
    get paired(){return !!active?.paired},
    pairingLine(){
      if(!active?.code||Date.now()>=active.until)return ''
      if(!active.retry&&!active.socket){
        const session=active
        // The client opens its listener only when it receives the code.
        // Give it a moment to start before probing loopback.
        active.retry=setTimeout(()=>connect(session),2000)
        update('Waiting for the local MCP bridge')
      }
      const {launcher}=active
      const start=launcher?'Use the Anime Atelier Companion MCP stdio server with this configuration '+
        JSON.stringify({command:launcher.command,args:[...launcher.args,location.origin]}):
        'From my trusted Anime Atelier checkout, use the local MCP stdio server (node mcp/server.mjs '+location.origin+
        ', resolve the script to its absolute path)'
      return start+
        ' on this computer. Read atelier://guide, call atelier_pair with code '+active.code+
        (launcher?' and port '+active.port:'')+
        ', then call atelier_inspect and wait for my instructions. Do not store the code in configuration.'
    }
  }
}
