// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {web} from '../../platform/host.js'
import {currentCompanion,ensureCompanion} from '../../platform/companion.js'
import {attr,button,div,h,icon,info,span,toggle} from '../ui.js'

export function mcpPage(session){
  const status=attr(span('mcp-status'),{role:'status'})
  const connection=h('h3')
  const message=attr(info(''),{'aria-live':'polite'})
  function grant(scope,label,details){
    const toggleRow=toggle(label,false,allowed=>{
      if(!session.enabled)return updateControls()
      const who=session.paired?'the connected assistant':'the assistant that pairs with this code'
      if(allowed&&!window.confirm('Allow '+who+' to '+details+'?')){
        input.checked=false
        return
      }
      session.setPermission(scope,allowed)
    })
    const input=toggleRow.querySelector('input')
    const row=div('setting-check',toggleRow,info(details[0].toUpperCase()+details.slice(1)+'.'))
    return {input,row}
  }
  const control=grant('control','Allow editor control','read measurements and edit sliders, panels and colors')
  const capture=grant('capture','Allow viewport captures','send character images to the assistant at a chosen angle and size')
  const files=grant('files','Allow project files','list, open and save projects, fit meshes and export GLBs in the Projects folder')
  function updateControls(){
    const enabled=control.input.checked
    for(const {input} of [capture,files]){
      if(!enabled)input.checked=false
      input.disabled=!enabled||control.input.disabled
    }
  }
  const enable=launcher=>session.enable(control.input.checked,launcher,{files:files.input.checked,capture:capture.input.checked})
  const lifetime=new AbortController()
  const action=button('Enable MCP',async()=>{
    if(session.enabled)return session.disable()
    if(!web)return enable()
    const {signal}=lifetime
    action.disabled=control.input.disabled=true
    updateControls()
    status.classList.remove('error')
    action.setAttribute('aria-busy','true')
    action.firstElementChild.replaceWith(icon('LoaderCircle'))
    status.textContent='Checking Companion…'
    try{
      const ready=await ensureCompanion('mcp',{signal})
      if(signal.aborted)return
      const launcher=currentCompanion().services.mcp
      if(!ready||!launcher?.available){
        status.classList.add('error')
        status.textContent=launcher?.reason||'MCP is off. Connect Companion and try again.'
        return
      }
      enable(launcher)
    }catch{
      status.classList.add('error')
      status.textContent='Could not reach Companion. Check that it is running and try again.'
    }finally{
      action.disabled=control.input.disabled=false
      action.removeAttribute('aria-busy')
      action.firstElementChild.replaceWith(icon('Link2'))
      updateControls()
    }
  },'Link2','secondary')
  const copy=button('Copy instructions',async()=>{
    const line=session.pairingLine()
    if(!line)return
    try{
      await navigator.clipboard.writeText(line)
      message.textContent='Copied. Paste into your trusted local assistant.'
    }catch{
      manual.value=line
      manual.hidden=false
      manual.select()
      message.textContent='Copy the selected line and paste it into your local assistant.'
    }
  },'Copy','primary')
  const manual=attr(h('textarea'),{readonly:true,'aria-label':'One-time pairing instructions'})
  const retry=info('Start pairing with the copied instructions and allow local network access in your browser. Check that the assistant is using the port shown above.')
  const pair=div('mcp-pair',h('h3','','Pair your assistant'),
    info('Paste the instructions into an MCP client on this computer. The one-time code expires in five minutes. Only share it with a trusted assistant.'),
    copy,manual,message,retry)
  const content=div('mcp-page',
    div('setting-row',div('',connection,status),action),
    pair,
    control.row,capture.row,files.row,
    info('Permissions apply immediately. Close Settings to allow edits. Reloading or switching projects manually disconnects the assistant.'))
  function refresh(){
    connection.textContent='Local connection'+(session.enabled?' · Port '+session.port:'')
    status.textContent=session.status
    status.classList.toggle('error',session.retrying||!session.enabled&&session.status!=='Off')
    control.input.checked=session.control
    capture.input.checked=session.capture
    files.input.checked=session.files
    updateControls()
    action.lastElementChild.textContent=session.enabled?'Disable MCP':'Enable MCP'
    pair.hidden=!session.enabled||session.paired
    retry.hidden=!session.retrying
    if(pair.hidden){
      manual.hidden=true
      manual.value=message.textContent=''
    }
  }
  refresh()
  window.addEventListener('atelier-projects-changed',()=>{files.input.checked=false},{signal:lifetime.signal})
  session.changes.addEventListener('change',refresh)
  return {id:'mcp',title:'AI assistant (MCP)',scope:'This session',fields:[],content,
    aliases:'llm agent automation bridge model context protocol',
    dispose:()=>{lifetime.abort();session.changes.removeEventListener('change',refresh)}}
}
