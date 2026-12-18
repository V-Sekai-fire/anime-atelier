<!-- SPDX-FileCopyrightText: 2026 chibifire -->
<!-- SPDX-License-Identifier: MIT -->
# Downloads

Anime Atelier ships as one archive per platform. Each holds the Electron runtime, the built editor and the Companion, so unpacking it is the whole install. Each archive has a `.sha256` beside it to check the download.

| Platform | File | What it is |
| --- | --- | --- |
| Linux | `atelier-<version>-linux-x64.appimage` | A single file that runs from anywhere; it mounts and runs |
| Windows | `atelier-<version>-win32-x64.zip` | The runtime unpacked flat, run `atelier.exe` |
| macOS | `atelier-<version>-darwin-arm64.zip` | Holds `Anime Atelier.app`; move it to `/Applications` |

The application does not update itself. To move to a new version, download the current archive and replace the copy you unpacked. Your projects and Companion data live under your own account, not inside the archive, so replacing the application leaves them untouched.

## Windows

Unzip the archive and run `atelier.exe`. The executable carries Electron's own icon and version, and Windows prompts on first run because the archive is unsigned.

## MacOS

Unzip the archive and move `Anime Atelier.app` to `/Applications`. The bundle is unsigned, so the first launch is through **Finder → right-click → Open**, which lets macOS run an application it cannot verify.

## Linux

The AppImage runs from anywhere and installs nothing. Mark it executable and run it:

```sh
chmod +x atelier-*-linux-x64.appimage
./atelier-*-linux-x64.appimage
```

## Building

```sh
nix develop -c npm run package:app -- --platform linux --arch x64
```

`--platform` is `linux`, `win32` or `darwin`; `--arch` is `x64` or `arm64`. The command downloads the official Electron runtime for the target, overlays the built editor and the Companion, and writes the archive and its `.sha256` to `./out`. Every platform builds on Linux: the Windows and macOS archives are the downloaded runtime repacked, so no Windows or Mac is involved. `nix run .` runs the same command against the checkout it is invoked from.

The Nix shell provides the toolchain: `zip` to pack the Windows and macOS archives, `xz` and `binutils` for the AppImage payload, and `ffmpeg` to rebuild the application icon from the product mark. The release workflow runs every platform in the same Nix dev shell.
