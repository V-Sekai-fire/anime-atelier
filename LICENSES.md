<!-- SPDX-FileCopyrightText: 2026 chibifire -->
<!-- SPDX-License-Identifier: MIT -->
# Anime Atelier licenses

The [MIT License](LICENSE) covers original Anime Atelier code and documentation, including the editor and Companion. It also covers the three Soft Porcelain v1 texture maps listed below. For these maps, “Software” in the license includes the PNG files. Keep the copyright and permission notices when distributing copies or substantial portions of the code or maps.

Except for the three Soft Porcelain maps, the grant excludes models, data, artwork and media. It also excludes third-party material, branding, private inputs and material pending rights review. Check the terms below for each component you use or distribute, including any assets embedded in an export. See the [editor credits](public/licenses/index.html) for the notices included in the web build.

## Code and runtimes supplied with the editor

| Component and scope | License or notice |
| --- | --- |
| NixieFX controls in `src/app/nixie/` | [NixieFX MIT license](public/licenses/NixieFX.txt) |
| AnyHair solver in `public/hair-solver/`, plus `alembicExport.ts` and `types.ts` in `src/hair-studio/` | [Apache 2.0](public/hair-solver/LICENSE) and [DSH Studio notice](public/hair-solver/NOTICE.txt) |
| MediaPipe Tasks Vision and browser WebAssembly dependencies | [MediaPipe](public/licenses/MediaPipe.txt) and [native dependencies](public/licenses/Native-Web.txt) |
| Scattering in `src/precision/` | [Separable SSS](public/licenses/SeparableSSS.txt) |
| Bundled packages and fonts | [Dependency licenses](public/licenses/Dependencies.txt) |

Companion includes dependency notices in `mcp/Dependencies.txt`, including the MIT and zlib notices for the pako compressor. Archives that bundle Node.js also include `bin/LICENSE`.

The 22 makeup, lash and bite illustrations in `public/thumbs/features/` are Anime Atelier artwork generated from text prompts with OpenAI Sunburst 2.6. No third-party images or character assets were used as generation inputs. The 12 eye preset illustrations in the same folder are original procedural artwork. The artwork exclusion above applies to both sets.

The Neutral and Sora 05 cards in `public/thumbs/faces/` are flattened still images rendered from Anime Atelier presets. The artwork exclusion above applies. The images contain no editable rig, character model or source maps. See the [publisher terms for rendered images](https://www.unrealengine.com/eula/content).

## Local inputs

| Package or input | License or notice |
| --- | --- |
| Anime Atelier Starter v3 | Built-in Anime Atelier preset code for Petite, Neutral, 32 clothing presets and six After Hours looks. Character data and optional fabric maps remain separate. |
| Silver jewelry v1 | Included procedural accessory recipes and editor previews. The reference photograph and character data are excluded. User-created packages retain their own terms. |
| Sora 05 v1 | Anime Atelier face controls and appearance maps, including generated lip detail. No reference photographs, preview, project or character mesh. See [content terms](public/licenses/index.html#library). |
| Shadow Blonde · Layered Waves v1 | Anime Atelier procedural curves, artist edits and mannequin preview. The original strand file was reproduced from authored lock paths without the portrait solver. See [content terms](public/licenses/index.html#library). |
| Soft Porcelain v1 | [MIT License](LICENSE) for `color.png`, `gray.png` and `normal.png` in `Addons/skin/porcelain/`. You may use, modify and redistribute these maps, including commercially and outside Anime Atelier. The reference photo and character model are excluded. |
| Character models, rig data and textures | [Publisher terms](public/licenses/Unreal-Engine.txt) and [OpenRigLogic license](public/licenses/OpenRigLogic.txt) for the corresponding components. |
| Momentum Human Rig, pose data and studio maps | [Apache 2.0](public/body/LICENSE.txt) and [Meta notice](public/body/NOTICE.txt) |
| Photo hair generation with SAFE-Hair | The [model and reference data licenses](public/licenses/SAFE-Hair.txt) limit this combination to internal noncommercial research. Companion downloads these inputs separately. |
| Face and pose landmark models | [MediaPipe model sources and notices](public/licenses/MediaPipe.txt) |
| Locally converted facial anatomy | [BodyParts3D, CC BY 4.0](public/licenses/BodyParts3D.txt) · [20130619 archive](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/20130619/) Attribute the database as "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International". |
| Local Stocking detail package in `Addons/stockings` and associated behavior | Adapted from Sakura Rabbit’s updated Stocking Tears project. Sources include `Wazi_Normal_Tension.psd`, `Fabric_Linen_Normal.png`, the `Resources/dong` stocking masks, the pull and contour scripts and the tear and fabric shaders. Third-party material. Distribution pending review. |
| Local After Hours textile detail v1 in `Addons/textiles` | Private material maps generated with Google Nano Banana from user-provided fabric samples. [Gemini API terms](https://ai.google.dev/gemini-api/terms) and the source owners’ rights apply. The references, generated images and derivatives have no redistribution clearance and are excluded from the source, web build and Companion installer. |
| Lip sync with LAM-A2E | [Apache 2.0 model and notice](public/licenses/LAM-A2E.txt). Companion downloads the ONNX conversion published at [chibifire/lam-a2e-onnx](https://huggingface.co/chibifire/lam-a2e-onnx) and verifies its SHA-256. The upstream authors have not published the training data. `scripts/speech/lam.py` ports their post-processing under Apache 2.0, and baked curves use the Unified Expressions shape names from VRCFaceTracking (Apache 2.0). |
| Open character pack | [Notice](public/licenses/Open-Character.txt). Companion downloads `momentum.fmr` (Momentum Human Rig v1.2.2, Meta, Apache 2.0, repacked unchanged by `scripts/body/pack.py`) and `momentum.skin`/`momentum.ao` (MIT, from `scripts/body/studio-maps.mjs`) from the `open-character-v1` GitHub release and verifies each SHA-256. Momentum characters need no Epic Games data. |
| MetaHuman Speech models and face mapping | Check the agreement supplied with the local speech package, including [publisher terms](public/licenses/Unreal-Engine.txt) for covered technology. |
| Cloth baking | The separately installed [NeDO Blender integration](https://github.com/Ni-zav/nedo-blender/blob/50feb2ca5fa6e9c20010ca0a78c32f7b3c757720/THIRD_PARTY_NOTICES.md) uses GPL-3.0-or-later and documents Apache-2.0 upstream components. [NeDO-Metal](https://github.com/eDeveloperOZ/NeDO-Metal/blob/6322482fb651c9f0c5016c982587b8d3acc442a2/LICENSE) uses Apache 2.0. The solver runs as a separate process in the user's data directory; none of it is inside the repository, the installers or the web build. Its pretrained checkpoint comes from [zhojyu/nedo](https://github.com/zhojyu/nedo), whose maintainers state in [issue 3](https://github.com/zhojyu/nedo/issues/3) that the weights and the example data are research only: the motion data derives from AMASS and the meshes from SMPL. The setup pins that checkpoint and, with the same pinned [pixi](https://github.com/prefix-dev/pixi) binary and committed `pixi.lock` hashes used elsewhere, installs the NumPy, SciPy and Warp packages the solver imports from conda-forge and PyPI; on Apple silicon it adds a separate Metal environment (MLX, Pillow, imageio-ffmpeg and PyYAML). None of these packages is inside the repository, the installers or the web build. |
| The character-conversion, SAFE-Hair and voice Python environments | Companion downloads a pinned [pixi](https://github.com/prefix-dev/pixi) binary, then installs CPython, NumPy, SciPy, PyTorch, ONNX Runtime and the related packages from conda-forge and PyPI into the user's data directory against committed `pixi.lock` hashes. Their own licenses apply (mostly BSD-3-Clause, Apache-2.0, MIT and PSF-2.0; conda-forge `libgfortran` is GPL-3.0-or-later with the GCC Runtime Library Exception). None of it is inside the repository, the installers or the web build. |

## Runtimes

| Component | License or notice |
| --- | --- |
| [Electron](https://github.com/electron/electron) 45.8.2, the desktop shell | MIT, with the notices for what it bundles |
| The Chromium runtime inside it | BSD-3-Clause for Chromium and V8, ICU for the locale data, MIT for SwiftShader, Apache 2.0 for libvulkan, and LGPL-2.1-or-later for ffmpeg as most builds configure it. `LICENSES.chromium.html` travels inside the runtime beside the executable. |
| Node.js runtimes the Companion downloads | MIT, with `bin/LICENSE` in each archive |
| The Microsoft Visual C runtime that conda-forge's Python carries on Windows | Microsoft's proprietary redistributable |

Each platform's archive carries the same Chromium runtime. ffmpeg, appimagetool, binutils and CPython are build tools and are not distributed. The pixi binary the Python setup uses is downloaded at runtime to the user's data directory, so it is not part of the archive either.
