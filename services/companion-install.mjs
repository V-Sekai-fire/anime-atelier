// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// New packages live in Companion's own store. Older installations and local
// extras are read-only mounts. Neither is needed to download character data.
import {homedir} from 'node:os'
import {join} from 'node:path'

export function companionPaths(home=homedir(),env=process.env){
  const base=join(home,'Anime Atelier','PrivateAssets')
  const root=env.ANIME_ATELIER_PACKAGES_ROOT||join(base,'Companion','Packages')
  // Explicit developer mounts are read only. Never replace a supplied pack.
  if(env.ANIME_ATELIER_EPIC_ROOT)return {pack:env.ANIME_ATELIER_EPIC_ROOT,root}
  return {pack:join(base,'Companion','Imported'),root,source:env.ANIME_ATELIER_IMPORT_ROOT||join(base,'Epic')}
}
