// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {buildCli} from '../companion/cli-build.mjs'
import {readFile,realpath} from 'node:fs/promises'
import {relative,resolve,sep} from 'node:path'

// Vite's default recursive public/ copy includes ignored files. Only these
// named files may accompany the compiled editor on a dedicated static host.
export function webAssets(downloads=true){
  return {
    name:'atelier-web-assets',apply:'build',
    async buildStart(){
      if(downloads)await buildCli(asset=>this.emitFile(asset),process.env.ANIME_ATELIER_EDITOR_ORIGIN)
      const root=await realpath('public')
      const manifest=await readFile(new URL('./web-assets.txt',import.meta.url),'utf8')
      for(const fileName of manifest.split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#'))){
        const file=resolve(root,fileName)
        if(fileName.startsWith('.')||relative(root,file).split(sep).join('/')!==fileName||await realpath(file)!==file)throw Error('Unexpected web asset '+fileName)
        this.emitFile({type:'asset',fileName,source:await readFile(file)})
      }
    }
  }
}
