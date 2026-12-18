// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// The product's names, written down once. Each platform takes a different
// shape of the same identity, and they have to agree: the folder Windows
// creates, the shortcut and uninstall entry names, the macOS bundle id, the
// Linux desktop entry and the update feed all describe one application.
import {readFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

export const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')

// chibifire is the brand; anime atelier is the product it publishes.
export const brand='chibifire'
export const product='Anime Atelier'
// One plain token. Squirrel puts the install root at % LOCALAPPDATA%\<id> and
// names its releases <id>-<version>-full.nupkg, so the id carries no dots and
// no hyphens: dots confuse the package id and a hyphen makes the version in
// the release file name ambiguous.
export const slug='atelier'
// The reverse-domain name. Windows taskbar grouping and notifications, the
// macOS bundle identifier and the Linux application id all use it.
export const appId=`com.${brand}.${slug}`
// Where the update feeds live. The editor, the companion ZIPs and the content
// catalog are already served from this origin.
// The feed runs on Fly until atelier.chibifire.com has a record in the
// Cloudflare zone; ATELIER_FEED overrides it for a test channel.
export const feed='https://atelier-updates.fly.dev'
// The product's own site. A package names it as its home page, and the contact
// address lives on it, so both are written down here rather than derived from
// the update feed, which is a host for files and not a home for the product.
export const site='https://anime-atelier.chibifire.com'
// Debian and RPM both want a maintainer as a name and an address. It is a
// no-reply address on the brand's own domain, not on the site's: reports and
// bounce go to the maintainer, not to the product's visitors.
export const maintainer=`${brand} <no-reply@${brand}.com>`

// The application's own version, from the repository manifest. The Electron
// runtime version is a separate number and appears in the build log, not in
// the release file names: a runtime update is not a new release of the product.
export function appVersion(){
  return JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version
}

// The Squirrel package metadata. The title is what Windows shows in Programs
// and Features and on the shortcut; the id is the install folder.
export const metadata={
  id:slug,
  title:product,
  authors:'chibifire',
  owners:brand,
  description:`${product} editor and Companion`,
  copyright:`Copyright (c) ${brand}`,
  license:'MIT'
}
