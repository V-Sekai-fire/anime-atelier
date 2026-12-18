// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// The desktop application: one process that serves the static editor and runs
// the Companion beside it, so opening Anime Atelier is all a user has to do. The
// Companion's grants and downloaded character files stay where they have always
// been, under ~/atelier/PrivateAssets.
import {app, BrowserWindow, dialog, Menu, shell} from 'electron'
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {webServer} from '../deploy/web.mjs'
import {appIdentity,squirrel,startUpdates} from './squirrel.mjs'

// The editor's CORS allow-list names these ports, so the window's origin is one
// of them and Companion accepts the pairing without an extra setting.
const editorPorts=[5850,5848,5872]
const companionPort=5868

async function portIsFree(port){
  const probe=createServer(socket=>socket.destroy())
  const taken=await new Promise(resolve=>{
    probe.once('error',()=>resolve(true))
    probe.listen(port,'127.0.0.1',()=>probe.close(()=>resolve(false)))
  })
  return !taken
}

async function listen(server,port){
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
}

// The Companion is a program of its own, so it runs as one: a child process
// under Electron's Node. That keeps its lifetime, its stdio and a crash away
// from the window, and it is the same process the installed Companion is.
function startCompanionProcess(){
  const entry=join(dirname(dirname(fileURLToPath(import.meta.url))),'companion','main.mjs')
  const child=spawn(process.execPath,[entry],{
    env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},
    stdio:['ignore','inherit','inherit']
  })
  child.on('exit',code=>{
    if(code)console.error('Anime Atelier Companion exited with '+code)
  })
  return child
}

// A Companion already running from a terminal or the installed app keeps the
// port; the window then uses it instead of starting a second one.
async function startCompanion(){
  if(!await portIsFree(companionPort))return {running:true}
  return {running:false,child:startCompanionProcess()}
}

async function startEditor(){
  for(const port of editorPorts){
    if(!await portIsFree(port))continue
    const server=webServer()
    await listen(server,port)
    return {server,port}
  }
  throw Error('Ports '+editorPorts.join(', ')+' are in use. Close the other Anime Atelier windows and reopen.')
}

async function main(){
  // Squirrel launches the application once per install step. Those runs create
  // or remove the shortcut and end; they do not open a window.
  if(squirrel())return
  appIdentity()
  const companion=await startCompanion()
  const {server,port}=await startEditor()

  await app.whenReady()
  // The editor draws its own controls, so the native menu bar is noise.
  Menu.setApplicationMenu(null)
  const window=new BrowserWindow({
    width:1440,height:900,backgroundColor:'#101014',
    title:'Anime Atelier',autoHideMenuBar:true,
    webPreferences:{contextIsolation:true,sandbox:true,spellcheck:false}
  })
  // The editor pairs through a pop-up it opens as about:blank and then points at
  // Companion, so a blank window is part of the connection, not a blocked one.
  // Anything else that leaves the machine is a deliberate click.
  window.webContents.setWindowOpenHandler(({url})=>{
    if(url==='about:blank'||url.startsWith('http://127.0.0.1:')||url.startsWith('file:'))
      return {action:'allow',webPreferences:{contextIsolation:true,sandbox:true}}
    shell.openExternal(url)
    return {action:'deny'}
  })
  await window.loadURL('http://127.0.0.1:'+port+'/editor')
  console.log('Anime Atelier editor at http://127.0.0.1:'+port+'/editor, Companion on '+
              (companion.running?'the running instance':'a child process, port '+companionPort))

  const stop=()=>{
    server.closeAllConnections()
    server.close()
    if(!companion.running)companion.child.kill()
  }
  window.on('closed',()=>{stop();app.quit()})
  app.on('before-quit',stop)
  // The installed application keeps itself current; a checkout does not.
  startUpdates()
}

app.on('window-all-closed',()=>app.quit())
main().catch(error=>{
  console.error(error.message)
  dialog?.showMessageBoxSync?.({type:'error',message:'Anime Atelier did not start',detail:error.message})
  app.exit(1)
})
