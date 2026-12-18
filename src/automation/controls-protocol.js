// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {z} from 'zod'

const id=z.string().min(1).max(128)
const int=z.number().int().nonnegative()
const text=z.string().max(160)
const change=z.strictObject({id,value:z.number()})
const control=change.extend({
  label:text,group:text,unit:text,min:z.number(),max:z.number(),step:z.number().positive(),readOnly:z.boolean()
})
const optionalValue=z.number().nullable()
const measurement=z.strictObject({
  id,group:text,label:text,unit:text,target:optionalValue,fitted:optionalValue,value:optionalValue,
  min:optionalValue,max:optionalValue,readOnly:z.boolean()
})
const landmark=z.strictObject({id,label:text,x:z.number(),y:z.number(),z:z.number()})
const size=z.number().int().min(64).max(2048)
const capture={
  angle:z.enum(['front','threeQuarter','45','left','right','back','top','bottom','triptych']),
  focus:z.enum(['full','far','head','eyes','mouth','torso','hips','handPair','hands','legs','feet']),
  side:z.enum(['left','right','both']),width:size,height:size
}
export const commands={
  atelier_list_controls:{
    description:'Search character sliders by ID, label or group. Returns current values, ranges and units. For exact reads pass ids. Requires control.',
    inputSchema:z.strictObject({
      query:z.string().max(100).optional(),ids:z.array(id).min(1).max(128).optional(),
      offset:int.default(0),limit:int.min(1).max(128).default(50)
    }),
    outputSchema:z.strictObject({total:int,offset:int,controls:z.array(control).max(128)}),readOnly:true
  },
  atelier_set_controls:{
    description:'Apply character sliders together as one undoable edit. Use IDs and units from atelier_list_controls. Pass expected from the latest read to reject stale batches. Body measurements set pins. Sculpt edits enable sculpt. Requires control.',
    inputSchema:z.strictObject({changes:z.array(change.extend({expected:z.number().optional()})).min(1).max(128)}),
    outputSchema:z.strictObject({applied:z.array(change).max(128)})
  },
  atelier_measurements:{
    description:'Read the current measurement CSV values plus named landmarks in posed model space (millimetres, Y up). Requires control.',
    inputSchema:z.strictObject({}),
    outputSchema:z.strictObject({
      measurements:z.array(measurement).max(512),landmarks:z.array(landmark).max(1024),
      space:z.literal('posed'),unit:z.literal('mm'),up:z.literal('Y')
    }),readOnly:true
  },
  atelier_capture:{
    description:'Render a PNG at the requested angle, focus and size, then restore the editor view. Use angle triptych for front, threeQuarter and left across one image (try 1536x512). Use handPair for both hands. Requires control and viewport capture permission.',
    inputSchema:z.strictObject({
      angle:capture.angle.default('front'),focus:capture.focus.default('full'),side:capture.side.default('both'),
      width:size.default(1024),height:size.default(1024)
    }),
    outputSchema:z.strictObject({...capture,image:z.strictObject({mimeType:z.literal('image/png'),data:z.string().max(24*1024*1024)})}),
    readOnly:true
  }
}
