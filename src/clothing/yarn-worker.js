// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {woolPixels} from './shader-wool.js'
import {ribPixels} from './night/knitCrew-yarn.js'

const wool=woolPixels(),rib=ribPixels()
self.postMessage({wool,rib},[wool.buffer,rib.buffer])
