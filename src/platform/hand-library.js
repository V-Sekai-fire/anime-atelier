// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {digitLibrary} from './digit-library.js'
import {validateHands} from '../extremities/hand-presets.js'

export const {list:listHands,save:saveHands,rename:renameHands,remove:deleteHands}=digitLibrary('hand',validateHands)
