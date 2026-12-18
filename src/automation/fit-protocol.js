// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {z} from 'zod'
import {validAsset} from '../platform/project-file.js'

const fitId=z.uuidv4()
const axis=z.enum(['y','z','negative'])
const distance=z.number().nonnegative()
const count=z.number().int().nonnegative()

export const commands={
  atelier_fit_mesh:{
    description:'Fit an OBJ or GLB in the Projects folder without changing the character. Requires control and file access. Use combined for a whole character, body for a headless scan. Axis and OBJ units default to auto. Turn is in degrees. Review RMS and unsigned surface gaps in mm, then call atelier_apply_fit with the latest fitId.',
    inputSchema:z.strictObject({
      file:z.string().max(255).refine(validAsset).describe('OBJ or GLB filename in the Projects folder.'),
      axis:z.enum(['auto',...axis.options]).optional(),
      units:z.enum(['auto','cm','m','mm']).optional().describe('OBJ only. GLB uses metres.'),
      heightCm:z.number().min(30).max(380).optional(),
      turn:z.literal([0,90,180,270]).optional(),
      variant:z.enum(['combined','body']).optional(),
      fitFace:z.boolean().optional().describe('Also fit the face on a combined scan. Defaults to true.')
    }),
    outputSchema:z.strictObject({
      fitId,axis,units:z.enum(['cm','m','mm']),heightCm:z.number().positive(),faceFitted:z.boolean(),
      initialRmsMm:distance,fittedRmsMm:distance,finalRmsMm:distance,
      gaps:z.strictObject({rmsMm:distance,p95Mm:distance,maxMm:distance,over5mm:count,samples:count})
    })
  },
  atelier_apply_fit:{
    description:'Apply the latest reviewed fit to the unchanged character. Requires control and file access. Undo restores the previous shape.',
    inputSchema:z.strictObject({fitId}),
    outputSchema:z.strictObject({fitId,applied:z.literal(true),faceFitted:z.boolean()})
  }
}
