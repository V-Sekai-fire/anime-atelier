// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
// The companion's copy of the data root.
//
// The CLI ZIP puts install.mjs at its root and the modules under companion/
// and services/, so the entry point and its neighbours do not share a relative
// path to services/paths.mjs. This re-export gives the entry point one
// specifier that works in both the checkout and the ZIP.
export * from '../services/paths.mjs'
