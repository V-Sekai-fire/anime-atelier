// SPDX-License-Identifier: MIT
// The Squirrel lifecycle and the update feed.
//
// Windows: Squirrel installs the runtime under the user's profile and then
// launches the application once with an argument saying what just happened.
// Only the application knows its own executable name, so it is the one that
// asks Update.exe to make or remove the shortcut.
//
// macOS: Electron carries Squirrel.Mac, which replaces the .app from a ZIP the
// feed describes. The feed is the JSON the packer writes beside the ZIP.
import {app,autoUpdater} from 'electron'
import {existsSync,readFileSync} from 'node:fs'
import {spawn} from 'node:child_process'

import {appId,feed} from '../scripts/identifiers.mjs'
import {basename,dirname,join} from 'node:path'

// The packer writes build.json beside the entry point. Its presence is what
// says this is an installed application rather than a checkout.
function build(){
  try{
    return JSON.parse(readFileSync(new URL('./build.json',import.meta.url),'utf8'))
  }catch{
    return null
  }
}

// Where the release files live. A build can point somewhere else with
// ATELIER_FEED, which is how a prerelease checks against its own channel.
export function feedUrl(){
  const installed=build()
  return process.env.ATELIER_FEED||(installed&&installed.feed)||feed
}

export function appIdentity(){
  // Windows groups the taskbar button and routes notifications by this. Without
  // it the running application is reported as electron.exe.
  if(process.platform==='win32')app.setAppUserModelId(appId)
}

// Returns true when Squirrel asked for a lifecycle step and the process should
// end after Update.exe has done its part.
export function squirrel(){
  if(process.platform!=='win32')return false
  const command=process.argv[1]
  if(!command||!command.startsWith('--squirrel-'))return false
  // Update.exe sits one level above the running release directory.
  const update=join(dirname(process.execPath),'..','Update.exe')
  const target=basename(process.execPath)
  // The shortcut goes where people look for it, and carries the product icon
  // even when the executable was stamped elsewhere.
  const here=dirname(process.execPath)
  const icon=join(here,'atelier.ico')
  const locations=['--createShortcut='+target,'-l=Desktop,StartMenu']
  if(existsSync(icon))locations.push('-i='+icon)
  const remove=['--removeShortcut='+target,'-l=Desktop,StartMenu']
  if(existsSync(icon))remove.push('-i='+icon)
  if(command==='--squirrel-install'||command==='--squirrel-updated'){
    spawn(update,locations,{detached:true}).on('close',()=>app.quit())
    return true
  }
  if(command==='--squirrel-uninstall'){
    spawn(update,remove,{detached:true}).on('close',()=>app.quit())
    return true
  }
  // An obsolete release has nothing to do but leave.
  app.quit()
  return true
}

// Checks the feed once shortly after the window opens, and then hourly. Squirrel
// reports what it finds; the application does not decide whether to install.
export function startUpdates(){
  if(process.platform!=='win32'&&process.platform!=='darwin')return
  const installed=build()
  if(!installed)return
  autoUpdater.setFeedURL({url:feedUrl()+'/'+(process.platform==='win32'?' windows':'mac').trim()})
  const check=()=>{autoUpdater.checkForUpdatesAndNotify().catch(()=>{})}
  setTimeout(check,30*1000).unref?.()
  setInterval(check,60*60*1000).unref?.()
}

