// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// node scripts/qa/project-files.mjs [optional-project-archive ...]
// A fresh Playwright context and temporary home keep tests out of the real workspace.
import {epicRoot,resolveAsset} from '../../services/epic-paths.mjs'
import {chromium} from 'playwright-core'
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir,homedir} from 'node:os'
import {extname,join} from 'node:path'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import assert from 'node:assert/strict'
import {unzipSync} from 'fflate'

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
function archive(bytes){
  const files=unzipSync(bytes)
  const json=name=>files[name]&&JSON.parse(Buffer.from(files[name]))
  const doc=json('project.json')
  for(const [file,hash] of [['faces.json','faceLibraryHash'],['wardrobe.json','wardrobeHash'],['lips.json','lipLibraryHash']]){
    if(files[file]||doc[hash])assert.equal(sha(files[file]),doc[hash],file)
  }
  for(const {id} of Object.values(doc.attachments||{}))assert.equal(sha(files['assets/'+id]),id)
  // Older archives have inline images. Expand the current deduplicated map references.
  const wardrobe=json('wardrobe.json')
  if(wardrobe?.maps){
    for(const item of wardrobe.items)for(const {material} of Object.values(item.regions))
      for(const [key,value] of Object.entries(material))
        if(typeof value==='string'&&value.startsWith('@map:'))material[key]=wardrobe.maps[Number(value.slice(5))]
    delete wardrobe.maps
  }
  return {doc,wardrobe,faces:json('faces.json'),lips:json('lips.json')}
}
function compare(original,saved){
  const same=(a,b,key)=>assert(isDeepStrictEqual(a,b),key+' changed during project round trip')
  for(const key of ['wardrobe','faces','lips'])same(original[key],saved[key],key)
  for(const key of ['attachments','preset','engine','custom','startClip'])same(original.doc[key],saved.doc[key],key)
  for(const key of ['units','rows','armOffset'])same(original.doc.detail?.sections?.[key],saved.doc.detail?.sections?.[key],key)
}

const home=await mkdtemp(join(tmpdir(),'atelier-projects-'))
let browser,server
try{
  // Vite still needs the installed read-only assets when projects use a temporary home.
  process.env.ANIME_ATELIER_EPIC_ROOT=epicRoot
  process.env.HOME=process.env.USERPROFILE=home
  assert.equal(homedir(),home)
  const projects=join(home,'Anime Atelier','Projects')
  await mkdir(projects,{recursive:true})
  const read=file=>readFile(join(projects,file))
  const {createServer}=await import('vite')
  server=await createServer({envFile:false,cacheDir:join(home,'cache'),logLevel:'error',
    server:{host:'127.0.0.1',port:5173,strictPort:false,watch:null,open:false}})
  await server.listen()
  const origin='http://127.0.0.1:'+server.httpServer.address().port
  browser=await chromium.launch({channel:'chrome'})
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(15000)
  const ready=()=>page.waitForFunction(()=>window.atelier&&!atelier.loading&&document.documentElement.dataset.ready==='true',null,{timeout:60000})
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true})
  const dialog=name=>page.getByRole('dialog',{name,exact:true})
  const saveAs=dialog('Save project as'),unsaved=dialog('Unsaved changes'),launcher=dialog('Project launcher')
  const menu=async name=>{
    await button('Project menu').click()
    await page.getByRole('menuitem',{name}).click()
  }
  const rows=launcher.locator('button.pg-welcome-project-row')
  const search=launcher.getByLabel('Search projects')
  const activeTab=page.locator('.pg-project-tab.active .pg-project-tab-name')
  const nameField=page.getByLabel('Project name',{exact:true})
  const edit=async value=>{
    await activeTab.dblclick()
    await nameField.fill(value)
    await nameField.press('Enter')
    assert.equal(await page.evaluate(()=>atelier.s.name),value)
  }
  const current=async file=>{
    await page.waitForFunction(file=>window.atelier&&!atelier.loading&&atelier.origin.file===file,file,{timeout:60000})
    const {doc,wardrobe,faces}=archive(await read(file))
    const viewed=await page.evaluate(()=>({
      name:atelier.s.name,attachments:atelier.s.attachments,
      faces:atelier.s.faceLibrary?.length,garments:atelier.s.wardrobe?.items.length
    }))
    assert.deepEqual(viewed,{name:doc.name,attachments:doc.attachments,faces:faces?.length,garments:wardrobe?.items.length})
  }
  const open=async file=>{
    await search.fill(file)
    const row=rows.filter({hasText:file})
    await row.click()
    await launcher.waitFor({state:'hidden',timeout:60000})
    await current(file)
  }
  const save=async name=>{
    await saveAs.getByLabel('File name').fill(name)
    await button('Save',saveAs).click()
    await saveAs.waitFor({state:'hidden',timeout:60000})
    await current(name+'.atelier')
  }
  const reload=async()=>{await page.reload();await ready()}

  const resetLauncher=async()=>{
    await page.goto(origin+'/')
    await launcher.waitFor()
    assert.equal(await page.locator('canvas').count(),0)
    assert.equal(await page.evaluate(()=>!!window.atelier),false)
  }
  await resetLauncher()
  await button('Explore Templates',launcher).click()
  await rows.filter({hasText:'Momentum'}).first().waitFor()
  await button('Recent Projects',launcher).click()
  await launcher.getByText('No projects yet').waitFor()
  await page.goto(origin+'/?qa=1&preset=asian&motion=off')
  await ready()
  const ref=page.waitForEvent('filechooser')
  await page.locator('.ref-toggle').click()
  await page.locator('.ref-image[data-angle=Front] .ref-add').click()
  await (await ref).setFiles(resolveAsset('public/thumbs/epic-asian.jpg'))
  await page.waitForFunction(()=>atelier.s.attachments.referenceFront&&!atelier.loading)
  await page.locator('.ref-toggle').click()

  const first='Round trip.atelier'
  await page.locator('.top-save').click()
  await save('Round trip')
  const initial=archive(await read(first))
  assert(initial.doc.attachments.referenceFront)
  assert.equal(initial.doc.name,'Round trip')
  await edit('Edited')
  await page.keyboard.press('Control+s')
  await ready()
  assert.equal(archive(await read(first)).doc.name,'Edited')
  await reload()
  await current(first)
  await page.keyboard.press('Control+Shift+s')
  await saveAs.getByLabel('File name').fill(first)
  await button('Save',saveAs).click()
  await saveAs.getByRole('alert').filter({hasText:/already in use/}).waitFor()
  await button('Cancel',saveAs).click()
  assert.equal(archive(await read(first)).doc.name,'Edited')
  await edit('Unsaved')
  await menu('Close project')
  await button('Cancel',unsaved).click()
  assert.equal(await activeTab.textContent(),'Unsaved')
  await menu('Close project')
  await button('Discard',unsaved).click()
  await launcher.waitFor()
  await search.fill('does not exist')
  assert.equal(await rows.count(),0)
  await open(first)
  assert.equal(await activeTab.textContent(),'Edited')
  await edit('Keep this')
  await menu('Close project')
  await button('Save',unsaved).click()
  await launcher.waitFor()
  assert.equal(archive(await read(first)).doc.name,'Keep this')
  await page.reload()
  await launcher.waitFor()
  assert.equal(new URL(page.url()).pathname,'/')
  await open(first)
  await button('Close Keep this').click()
  await launcher.waitFor()
  await button('New Project',launcher).click()
  await launcher.waitFor({state:'hidden'})
  await ready()
  assert(!await page.evaluate(()=>atelier.origin.file))
  assert.equal(new URL(page.url()).pathname,'/editor')
  const preset=await page.evaluate(()=>atelier.s.preset)
  assert.equal(await activeTab.textContent(),'Untitled')
  await reload()
  assert.equal(await activeTab.textContent(),'Untitled')
  assert.equal(await page.title(),'Untitled · Anime Atelier Editor')
  assert.equal(await page.evaluate(()=>atelier.s.preset),preset)
  assert(await page.evaluate(()=>!atelier.origin.file&&!atelier.saveId&&!atelier.files.dirty()))
  await page.locator('.top-save').click()
  assert.equal(await saveAs.getByLabel('File name').inputValue(),'Untitled')
  await button('Cancel',saveAs).click()
  console.log('Close tab, New Project, refresh and first Save kept the Untitled draft detached')
  await edit('Draft one')
  await page.keyboard.press('Control+o')
  await open(first)
  assert.equal(await page.locator('.pg-project-tab').count(),2)
  assert.equal(await page.evaluate(()=>atelier.undo.length),0)
  await edit('Draft two')
  await button('Draft one').click()
  await ready()
  assert.equal(await activeTab.textContent(),'Draft one')
  assert.equal(await page.evaluate(()=>atelier.undo.length),1)
  await page.locator('.main-actions [aria-label^=Undo]').click()
  await ready()
  assert.equal(await activeTab.textContent(),'Untitled')
  await button('Switch project').click()
  await page.locator('.pg-project-option').filter({hasText:'Draft two'}).click()
  await ready()
  assert.equal(await activeTab.textContent(),'Draft two')
  await button('Close Untitled').click()
  assert.equal(await page.locator('.pg-project-tab').count(),1)
  await page.locator('.main-actions [aria-label^=Undo]').click()
  await ready()
  await current(first)
  console.log('Launcher entry, two unsaved projects, dropdown, isolated undo and closing a tab passed')
  compare(initial,archive(await read(first)))
  console.log('Open, edit, save, reload, cancel, discard, close, reopen, new and attached image passed')

  // A stale tab must not overwrite changes made after it opened the file.
  const before=await read(first)
  await writeFile(join(projects,first),before)
  await edit('Stale tab')
  const conflict=page.waitForResponse(r=>r.url().includes('/api/atelier/projects')&&r.request().method()==='POST')
  await page.locator('.top-save').click()
  assert.equal((await conflict).status(),409)
  assert.equal(sha(await read(first)),sha(before))
  assert.equal(await activeTab.textContent(),'Stale tab')
  await ready()
  await saveAs.waitFor()
  await save('Recovery')
  console.log('Stale write rejected and edited copy recovered')

  await page.locator('.library-rail').getByRole('button',{name:'Presets'}).click()
  await button('Save as preset').click()
  await page.waitForFunction(()=>!atelier.loading&&atelier.saved.length===1)
  await current('Recovery.atelier')
  await menu('Close project')
  await button('Browser saves',launcher).click()
  await rows.filter({hasText:'Saved in this browser'}).click()
  await launcher.waitFor({state:'hidden'})
  await reload()
  assert(await page.evaluate(()=>!!atelier.saveId&&!atelier.origin.file&&atelier.s.name==='Recovery'))
  await menu('Open project')
  const choose=page.waitForEvent('filechooser')
  await button('Import file',launcher).click()
  await (await choose).setFiles({name:'External.forma',mimeType:'application/zip',buffer:before})
  await launcher.waitFor({state:'hidden'})
  assert.equal(await activeTab.textContent(),'Keep this')
  assert(await page.evaluate(()=>!atelier.saveId&&!atelier.origin.file))
  console.log('Browser saves and detached legacy imports passed')

  const fixtures=[['.forma',before],...await Promise.all(process.argv.slice(2).map(async path=>[extname(path),await readFile(path)]))]
  for(const [i,[extension,bytes]] of fixtures.entries()){
    const file='Legacy '+i+extension,name='Converted '+i
    await writeFile(join(projects,file),bytes)
    await menu('Open project')
    await open(file)
    await menu('Save as')
    await save(name)
    const original=archive(bytes),result=archive(await read(name+'.atelier'))
    assert.equal(result.doc.name,name)
    assert.equal(sha(await read(file)),sha(bytes))
    compare(original,result)
    if(original.doc.hairHistoryId){
      assert(result.doc.hairHistoryId)
      assert.notEqual(result.doc.hairHistoryId,original.doc.hairHistoryId)
      assert.equal(await page.evaluate(()=>atelier.s.hairHistoryId),result.doc.hairHistoryId)
    }
    await menu('Close project')
    await menu('Open project')
    await open(name+'.atelier')
    await reload()
    await current(name+'.atelier')
    console.log(extension,'copy',i,'verified',Object.keys(result.doc.attachments).length,'attachments,',
      result.wardrobe?.items.length||0,'garments,',result.faces?.length||0,'faces')
  }
  // Reload while character data is still loading, before the editor can
  // remember the new draft over the previously selected file.
  await resetLauncher()
  const boot=page.waitForRequest('**/api/atelier/epic-tables')
  await button('New Project',launcher).click()
  await boot
  await reload()
  assert.equal(await activeTab.textContent(),'Untitled')
  await menu('New project')
  await ready()
  assert.equal(await activeTab.textContent(),'Untitled 2')
  await reload()
  assert.equal(await activeTab.textContent(),'Untitled 2')
  console.log('Refresh during startup and numbered draft titles passed')
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server?.close()
  await rm(home,{recursive:true,force:true})
}
