// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {startUsage} from './platform/web/usage.js'

// Check for the licensed local pack before evaluating any dependent modules.
// A standalone build must still explain what is needed without a failed boot.
const entries={
  editor:async choice=>(await import('./app/editor.js')).start(choice),
  body:()=>import('./main.js'),
  lab:()=>import('./lab.js'),
  face:()=>import('./precision/studio.js')
}
async function start(){
  const entry=document.querySelector('#app[data-entry]').dataset.entry
  const web=import.meta.env.MODE==='web'
  const editorReady=web&&entry==='editor'?startUsage():undefined
  if(web&&entry==='editor'){
    const {openProjectStore}=await import('./platform/web/project-store.js')
    await openProjectStore()
  }
  let choice
  if(entry==='editor'){
    // Existing preset, project and automation links still open directly.
    const home=location.pathname.endsWith('/')||location.pathname.endsWith('/index.html')
    const url=new URL(location.href)
    const coffee=url.searchParams.get('coffee')
    const returned=coffee==='thanks'||coffee==='cancelled'
    if(returned){
      url.searchParams.delete('coffee')
      url.searchParams.delete('tier')
      url.pathname='/'
      history.replaceState(history.state,'',url)
    }
    if(returned||home&&!location.search){
      const {welcome}=await import('./app/welcome.js')
      choice=await welcome(coffee==='thanks')
    }
    // Reload during engine startup must still point to the selected file.
    // Never serialize an external file or a thumbnail into history.
    const workspace=choice?.file?{file:choice.file,folderId:choice.folderId}:choice?.id?{id:choice.id}:choice?.fresh?{draft:true,fresh:true}:null
    history.replaceState(workspace?{workspace}:history.state,'',(web&&!location.pathname.endsWith('/editor')?'./editor.html':'./editor')+location.search+location.hash)
  }
  if(web){
    const {openWebWorkspace}=await import('./platform/web/start.js')
    await openWebWorkspace(entry)
  }
  try{
    // Verify once per workspace launch, without hashing the whole pack again
    // for every worker that requests tables.
    if(!web){
      const {characterBase,missingCharacter}=await import('../services/character-catalog.mjs')
      const {packageBase}=await import('../services/package-catalog.mjs')
      const [response,inventory]=await Promise.all([
        fetch(characterBase,{cache:'no-store'}),
        fetch(packageBase,{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null)
      ])
      if(Array.isArray(inventory?.present)){
        const {setPackageInventory}=await import('./platform/pack-reader.js')
        setPackageInventory(inventory.present)
      }
      // A dev server started before setup was added returns its HTML shell
      // for an unknown route. Leave its existing table reader operational.
      const legacy=response.status===404||response.headers.get('content-type')?.includes('text/html')
      if(!legacy&&(!response.ok||missingCharacter((await response.json()).present).length))
        throw Error('Local character files need preparation.')
    }
    const {epicAvailable}=await import('./epic/tables.js')
    if(!epicAvailable)throw Error('Epic character data unavailable.')
  }catch{
    if(await openPackReady())return open()
    const panel=document.createElement('section')
    panel.className='pack-message'
    panel.innerHTML=`<img src="./atelier.png" alt="" width="44" height="44">
      <h1>Character data required</h1>
      <p>Download the open character pack (Momentum Human Rig, Apache 2.0, about 43 MB) to start with Momentum characters, or set up the licensed character pack.</p>
      <p>Choose Set up packages to download missing character files.</p>
      <button type="button">Try again</button> <a href="./licenses/index.html">Licenses and credits</a>`
    if(web)panel.querySelectorAll('p')[1].textContent='Reconnect the local character pack and check its Runtime and Tables folders.'
    const retry=panel.querySelector('button')
    retry.onclick=()=>location.reload()
    const openButton=document.createElement('button')
    openButton.type='button'
    openButton.textContent='Download open character pack'
    openButton.onclick=async()=>{
      openButton.disabled=true
      try{await installOpenPack(text=>{panel.querySelectorAll('p')[1].textContent=text});location.reload()}
      catch(error){panel.querySelectorAll('p')[1].textContent=error.message;openButton.disabled=false}
    }
    retry.before(openButton)
    if(!web){
      const setup=document.createElement('button')
      setup.type='button'
      setup.textContent='Set up packages'
      setup.onclick=async()=>{
        try{
          const {characterSetup}=await import('./app/character-setup.js')
          if((await characterSetup({startup:true}))?.coreReady)location.reload()
        }catch(error){panel.querySelectorAll('p')[1].textContent=error.message}
      }
      retry.before(setup)
    }
    const app=document.querySelector('#app')
    app.replaceChildren(panel)
    return
  }
  return open()
  async function open(){
    await entries[entry](choice)
    if(document.documentElement.dataset.ready==='true')editorReady?.()
  }
}
// Momentum characters need the momentum file group: the open character
// pack or an equivalent local pack.
async function openPackReady(){
  try{
    const {packageStatus}=await import('./platform/packages.js')
    const momentum=(await packageStatus()).groups?.momentum
    return !!momentum&&momentum.count>0&&momentum.missing.length===0
  }catch{return false}
}
async function installOpenPack(report){
  const [{characters,modelRoute},{transferPackage,packageSize},{ensureCompanion}]=await Promise.all([
    import('../services/package-catalog.mjs'),import('./app/package-install.js'),import('./platform/companion.js')])
  if(!await ensureCompanion('packages'))throw Error('Connect Companion to download the open character pack.')
  for(const [id,item] of Object.entries(characters))
    await transferPackage(item,modelRoute(id),undefined,bytes=>report(item.title+' · '+packageSize(bytes)+' / '+packageSize(item.bytes)))
}
start()
