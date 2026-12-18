// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// The product's names, written down once. Each platform takes a different
// shape of the same identity, and they have to agree: the macOS bundle id and
// the Linux desktop entry both describe one application.
import {readFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

export const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')

// chibifire is the brand; anime atelier is the product it publishes.
export const brand='chibifire'
export const product='Anime Atelier'
// One plain token, used in filesystem paths, the macOS bundle identifier and
// the Linux desktop entry. It carries no dots or hyphens so it stays a single
// unambiguous word wherever those names are built.
export const slug='atelier'
// The reverse-domain name. Windows taskbar grouping and notifications, the
// macOS bundle identifier and the Linux application id all use it.
export const appId=`com.${brand}.${slug}`
// The product's own site. A package names it as its home page.
export const site='https://anime-atelier.chibifire.com'

// The application's own version, from the repository manifest. The Electron
// runtime version is a separate number and appears in the build log, not in
// the release file names: a runtime update is not a new release of the product.
export function appVersion(){
  return JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version
}

// Desktop package metadata. The title is the product name shown to the user;
// the id is the one-word slug used in paths and the Linux desktop entry.
export const metadata={
  id:slug,
  title:product,
  authors:'chibifire',
  owners:brand,
  description:`${product} editor and Companion`,
  copyright:`Copyright (c) ${brand}`,
  license:'MIT'
}
