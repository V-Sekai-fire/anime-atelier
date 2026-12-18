// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Reading the rig mode does not require the installed animation catalog.
export const modes=['joints','shapes']
export const rigTypes=[['joints','Joints only'],['shapes','Joints and shapes']]
export const isRigged=s=>s?.rig?.version===1&&modes.includes(s.rig.mode)
