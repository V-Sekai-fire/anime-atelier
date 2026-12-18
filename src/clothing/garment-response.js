// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// Compliance grows linearly with tensile strain, so the effective
// stiffness falls as the band stretches.
export function bandStiffness(base, coefficient, stretch) {
  const strain = Math.max(0, stretch - 1);
  return Math.max(1, base / (1 + coefficient * strain));
}

export {makePressureField} from '../dynamics/traction.js'
