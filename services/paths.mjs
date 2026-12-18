<<<<<<< HEAD
// SPDX-FileCopyrightText: 2026 chibifire
=======
>>>>>>> 4fd1fd9 (Keep the user's files in one place per platform)
// SPDX-License-Identifier: MIT
// Where the application keeps everything a user owns: connection grants,
// downloaded character files, projects, the solver runtimes and the API keys.
//
// Every part of the product reads this one place. Before it, each service
// joined its own root, and on Windows that meant two of them — %USERPROFILE%
// for the grants and %LOCALAPPDATA% for the keys — while Linux had three.
import {homedir} from 'node:os'
import {existsSync} from 'node:fs'
import {join,resolve} from 'node:path'

// The product's name as it appears in the user's home.
export const productName=' Anime Atelier'.trim()

// The installation lives beside the data on Windows and macOS and apart on
// Linux, which is where each platform puts an application's own files.
export function dataHome(env=process.env,platform=process.platform){
  if(env.ATELIER_HOME)return resolve(env.ATELIER_HOME)
  const home=homedir()
  // Windows keeps its files with the application rather than in the profile,
  // which is where an installed program's data belongs and where the solver
  // and the API keys already were.
  if(platform==='win32'){
    const local=join(env.LOCALAPPDATA||join(home,'AppData','Local'),productName)
    // A machine that ran an earlier build has its files under the profile.
    // Reading them where they are beats moving a user's character library.
    if(!existsSync(local)&&existsSync(join(home,productName)))return join(home,productName)
    return local
  }
  // macOS and Linux keep the root the Companion has always used, so an update
  // does not orphan a project library or a solver.
  return join(home,productName)
}

// The solver runtimes, which are large and belong under the data root rather
// than the configuration directory.
export function clothBakeRoot(env=process.env,platform=process.platform){
  if(env.FORMA_NEDO_HOME)return resolve(env.FORMA_NEDO_HOME)
  return join(dataHome(env,platform),'cloth-bake')
}

export function safeHairRoot(env=process.env){
  return process.env.ANIME_ATELIER_SAFE_HAIR_HOME||join(dataHome(env),'safe-hair')
}
