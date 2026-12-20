// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Drive the Momentum Human Rig face from Unified Expressions shapes.
// MHR v1.x face expressions, in coefficient order, from the MHR facial
// expression mapping (facebookresearch/MHR docs/face-expressions.md, Apache-2.0).
import {unifiedExpressions} from './unified-expressions.js'

export const mhrExpressions=Object.freeze([
  'browLowerer_L','browLowerer_R','cheekPuff_L','cheekPuff_R','cheekRaiser_L','cheekRaiser_R','cheekSuck_L','cheekSuck_R',
  'chinRaiser_B','chinRaiser_T','dimpler_L','dimpler_R','eyesClosed_L','eyesClosed_R','eyesLookDown_L','eyesLookDown_R',
  'eyesLookLeft_L','eyesLookLeft_R','eyesLookRight_L','eyesLookRight_R','eyesLookUp_L','eyesLookUp_R','innerBrowRaiser_L',
  'innerBrowRaiser_R','jawDrop','jawSidewaysLeft','jawSidewaysRight','jawThrust','lidTightener_L','lidTightener_R',
  'lipCornerDepressor_L','lipCornerDepressor_R','lipCornerPuller_L','lipCornerPuller_R','lipFunneler_LB','lipFunneler_LT',
  'lipFunneler_RB','lipFunneler_RT','lipPressor_L','lipPressor_R','lipPucker_L','lipPucker_R','lipStretcher_L',
  'lipStretcher_R','lipSuck_LB','lipSuck_LT','lipSuck_RB','lipSuck_RT','lipTightener_L','lipTightener_R','lipsToward_LB',
  'lipsToward_LT','lipsToward_RB','lipsToward_RT','lowerLipDepressor_L','lowerLipDepressor_R','mouthLeft','mouthRight',
  'nasolabialFurrow_L','nasolabialFurrow_R','noseWrinkler_L','noseWrinkler_R','nostrilCompressor_L','nostrilCompressor_R',
  'nostrilDilator_L','nostrilDilator_R','outerBrowRaiser_L','outerBrowRaiser_R','upperLidRaiser_L','upperLidRaiser_R',
  'upperLipRaiser_L','upperLipRaiser_R'
])

// Unified Expressions shape -> MHR expressions, matched by the facial action
// each one describes. Shapes that the bake writes twice for one source curve
// (BrowPinch, MouthCornerSlant, MouthLowerLeft/Right) are not listed, so no
// action is counted twice. TongueOut has no MHR expression.
export const unifiedToMhr=Object.freeze({
  JawOpen:['jawDrop'],JawLeft:['jawSidewaysLeft'],JawRight:['jawSidewaysRight'],JawForward:['jawThrust'],
  MouthClosed:['lipsToward_LB','lipsToward_LT','lipsToward_RB','lipsToward_RT'],
  LipFunnelLowerLeft:['lipFunneler_LB'],LipFunnelUpperLeft:['lipFunneler_LT'],
  LipFunnelLowerRight:['lipFunneler_RB'],LipFunnelUpperRight:['lipFunneler_RT'],
  LipPuckerUpperLeft:['lipPucker_L'],LipPuckerLowerLeft:['lipPucker_L'],
  LipPuckerUpperRight:['lipPucker_R'],LipPuckerLowerRight:['lipPucker_R'],
  LipSuckLowerLeft:['lipSuck_LB'],LipSuckUpperLeft:['lipSuck_LT'],LipSuckLowerRight:['lipSuck_RB'],LipSuckUpperRight:['lipSuck_RT'],
  MouthCornerPullLeft:['lipCornerPuller_L'],MouthCornerPullRight:['lipCornerPuller_R'],
  MouthFrownLeft:['lipCornerDepressor_L'],MouthFrownRight:['lipCornerDepressor_R'],
  MouthDimpleLeft:['dimpler_L'],MouthDimpleRight:['dimpler_R'],
  MouthStretchLeft:['lipStretcher_L'],MouthStretchRight:['lipStretcher_R'],
  MouthPressLeft:['lipPressor_L'],MouthPressRight:['lipPressor_R'],
  MouthLowerDownLeft:['lowerLipDepressor_L'],MouthLowerDownRight:['lowerLipDepressor_R'],
  MouthUpperUpLeft:['upperLipRaiser_L'],MouthUpperUpRight:['upperLipRaiser_R'],
  MouthRaiserLower:['chinRaiser_B'],MouthRaiserUpper:['chinRaiser_T'],
  MouthUpperLeft:['mouthLeft'],MouthUpperRight:['mouthRight'],
  CheekPuffLeft:['cheekPuff_L'],CheekPuffRight:['cheekPuff_R'],
  CheekSquintLeft:['cheekRaiser_L'],CheekSquintRight:['cheekRaiser_R'],
  NoseSneerLeft:['noseWrinkler_L'],NoseSneerRight:['noseWrinkler_R'],
  BrowLowererLeft:['browLowerer_L'],BrowLowererRight:['browLowerer_R'],
  BrowInnerUpLeft:['innerBrowRaiser_L'],BrowInnerUpRight:['innerBrowRaiser_R'],
  BrowOuterUpLeft:['outerBrowRaiser_L'],BrowOuterUpRight:['outerBrowRaiser_R'],
  EyeClosedLeft:['eyesClosed_L'],EyeClosedRight:['eyesClosed_R'],
  EyeSquintLeft:['lidTightener_L'],EyeSquintRight:['lidTightener_R'],
  EyeWideLeft:['upperLidRaiser_L'],EyeWideRight:['upperLidRaiser_R']
})

const routes=Object.entries(unifiedToMhr).flatMap(([shape,targets])=>
  targets.map(t=>[unifiedExpressions.indexOf(shape),mhrExpressions.indexOf(t)]))

// raw: weights indexed like unifiedExpressions (readVoiceFacs). Several shapes
// can feed one expression (upper and lower pucker); the strongest one wins.
export function toMhrExpressions(raw,out=new Float32Array(72)){
  out.fill(0)
  for(const [from,to] of routes){
    const w=raw[from]
    if(w>out[to])out[to]=w
  }
  return out
}
