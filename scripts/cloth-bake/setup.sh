#!/bin/sh
# SPDX-FileCopyrightText: 2026 chibifire
# SPDX-License-Identifier: MIT
# The source tree contains the Python modules and verified NeDO checkpoint.
# pixi installs the pinned solver packages; pip builds only the native
# accelerator from the same pinned checkout with the system compiler.
set -eu
root=${FORMA_NEDO_HOME:-"${XDG_DATA_HOME:-$HOME/.local/share}/anime-atelier/cloth-bake"}
# The native accelerator is compiled with conda's toolchain, which cannot
# handle a space in the install prefix. Refuse one up front instead of failing
# deep in a confusing compiler error.
case $root in
  *\ *) echo 'The cloth solver builds a native module and cannot install under a path containing a space. Set FORMA_NEDO_HOME to a space-free path.' >&2; exit 1;;
esac
scripts=$(CDPATH='' cd "$(dirname "$0")" && pwd)
services="$scripts/../../services"
machine=$(uname -s)-$(uname -m)
# Prefer the release's bundled Node; fall back to one on PATH.
node_bin="$scripts/../../bin/node"
[ -x "$node_bin" ] || node_bin=$(command -v node 2>/dev/null || true)
[ -n "$node_bin" ] || { echo 'Node.js is required to set up cloth baking, but none was found.' >&2; exit 1; }
export NEDO_PATH="$root/source" PYTHONNOUSERSITE=1
rev=50feb2ca5fa6e9c20010ca0a78c32f7b3c757720
mkdir -p "$root"
if [ ! -e "$root/source" ]; then
  git clone --no-local "${NEDO_REPO:-https://github.com/Ni-zav/nedo-blender.git}" "$root/source"
  git -C "$root/source" checkout --detach "$rev"
fi
test "$(git -C "$root/source" rev-parse HEAD)" = "$rev" && git -C "$root/source" diff --quiet HEAD -- ||
  { echo 'Unexpected or modified NeDO checkout. Your files were left in place.' >&2; exit 1; }
# The solver environment: a pinned pixi install of NumPy, SciPy and, except on
# Intel Macs, Warp. The installer is downloaded and verified, never the host's.
"$node_bin" "$services/cloth-python.mjs" base "$root"
python="$root/env/.pixi/envs/default/bin/python"
# Build the native accelerator from the pinned checkout with the environment's
# interpreter and the system compiler.
"$python" -m pip install --quiet "$root/source"
PYTHONPATH="$root/source" "$python" -B "$scripts/solve.py" --probe
echo
if [ "$machine" = Darwin-x86_64 ]; then
  echo 'Tailored cloth installed. Pattern baking requires Warp, unavailable on Intel Macs.'
  exit 0
fi

metal_rev=6322482fb651c9f0c5016c982587b8d3acc442a2
if [ ! -e "$root/metal" ]; then
  git clone https://github.com/eDeveloperOZ/NeDO-Metal.git "$root/metal"
  git -C "$root/metal" checkout --detach "$metal_rev"
fi
test "$(git -C "$root/metal" rev-parse HEAD)" = "$metal_rev" && git -C "$root/metal" diff --quiet HEAD -- ||
  { echo 'Unexpected or modified NeDO-Metal checkout. Your files were left in place.' >&2; exit 1; }
if [ "$machine" = Darwin-arm64 ]; then
  metal_python="$root/metal/env/.pixi/envs/default/bin/python"
  if "$node_bin" "$services/cloth-python.mjs" metal "$root" &&
      "$metal_python" -m pip install --quiet --no-deps "$root/metal" &&
      PYTHONPATH='' "$metal_python" -B "$scripts/garment.py" --probe --backend metal; then
    exit 0
  fi
  echo 'Metal unavailable. Checking the portable solver.' >&2
  set -- --backend cpu
else
  set --
fi
PYTHONPATH="$root/source:$root/metal/src" "$python" -B "$scripts/garment.py" --probe "$@"
