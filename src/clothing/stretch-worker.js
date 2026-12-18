// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {refitStretch} from './stretch-fit.js'

self.onmessage=({data:{body,ref,item}})=>{
  const result=refitStretch(body,ref,item)
  self.postMessage(result,Object.values(result).map(a=>a.buffer))
}
