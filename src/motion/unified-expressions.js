// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Face shape names of the Unified Expressions standard, in the order of
// VRCFaceTracking's UnifiedExpressions enum (Apache-2.0, commit d5da2e3),
// with the two eyelid closures that VRCFaceTracking keeps in UnifiedEye.
// Voice bakes address face shapes only by these names.
export const unifiedExpressions=Object.freeze([
  'EyeClosedRight','EyeClosedLeft','EyeSquintRight','EyeSquintLeft','EyeWideRight','EyeWideLeft',
  'BrowPinchRight','BrowPinchLeft','BrowLowererRight','BrowLowererLeft','BrowInnerUpRight','BrowInnerUpLeft',
  'BrowOuterUpRight','BrowOuterUpLeft','NasalDilationRight','NasalDilationLeft','NasalConstrictRight',
  'NasalConstrictLeft','CheekSquintRight','CheekSquintLeft','CheekPuffRight','CheekPuffLeft','CheekSuckRight',
  'CheekSuckLeft','JawOpen','JawRight','JawLeft','JawForward','JawBackward','JawClench','JawMandibleRaise',
  'MouthClosed','LipSuckUpperRight','LipSuckUpperLeft','LipSuckLowerRight','LipSuckLowerLeft',
  'LipSuckCornerRight','LipSuckCornerLeft','LipFunnelUpperRight','LipFunnelUpperLeft','LipFunnelLowerRight',
  'LipFunnelLowerLeft','LipPuckerUpperRight','LipPuckerUpperLeft','LipPuckerLowerRight','LipPuckerLowerLeft',
  'MouthUpperUpRight','MouthUpperUpLeft','MouthUpperDeepenRight','MouthUpperDeepenLeft','NoseSneerRight',
  'NoseSneerLeft','MouthLowerDownRight','MouthLowerDownLeft','MouthUpperRight','MouthUpperLeft',
  'MouthLowerRight','MouthLowerLeft','MouthCornerPullRight','MouthCornerPullLeft','MouthCornerSlantRight',
  'MouthCornerSlantLeft','MouthFrownRight','MouthFrownLeft','MouthStretchRight','MouthStretchLeft',
  'MouthDimpleRight','MouthDimpleLeft','MouthRaiserUpper','MouthRaiserLower','MouthPressRight',
  'MouthPressLeft','MouthTightenerRight','MouthTightenerLeft','TongueOut','TongueUp','TongueDown',
  'TongueRight','TongueLeft','TongueRoll','TongueBendDown','TongueCurlUp','TongueSquish','TongueFlat',
  'TongueTwistRight','TongueTwistLeft','SoftPalateClose','ThroatSwallow','NeckFlexRight','NeckFlexLeft'
])
