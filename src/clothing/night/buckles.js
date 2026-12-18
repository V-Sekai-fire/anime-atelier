// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {regions as bootRegions} from './boots.js'

export {cut,pose,finish} from './boots.js'
export const regions={
  ...bootRegions,
  cords:{...bootRegions.cords,name:'Pull loops'}
}
