# Toolchains

The installers build on Linux. This records what that means for each platform,
what the Nix shell provides, and where a Mac or a Windows machine is still needed.

## MacOS from Linux

[OSXCross](https://github.com/tpoechtrager/osxcross) is a cross toolchain: a host compiler, a packaged macOS SDK, the Darwin binary utilities, and a wrapper that sets the target triple, the sysroot and the deployment target. Godot uses it the same way — `export OSXCROSS_ROOT=…` and then `scons platform=macos`.

| Flavour | Tools | Note |
| --- | --- | --- |
| `stable` | cctools 986, ld64 711 | The well-tested default |
| `latest` | cctools 1035.1.102, ld64 957.1 | Slowest to build |
| `llvm` | LLVM tools and `ld64.lld` | Easiest to build; arm64, arm64e and x86_64 |

The SDK is Apple's, extracted from Xcode or the command line tools and packaged into `tarballs/`, or the OSXCross open SDK, which is not a full replacement.

The build dependencies, in the names OSXCross uses: bash, clang, cmake, python3, git, make, patch, sed, tar, gzip, xz, bzip2, cpio, and the development headers for libxml2, openssl, zlib, xz and bzip2. On Fedora:

```sh
sudo dnf install -y bash clang cmake python3 git make patch sed tar gzip xz \
  bzip2 cpio libxml2-devel openssl-devel zlib-devel xz-devel bzip2-devel
sudo tools/get_dependencies.sh
```

Then `./build.sh`, put `target/bin` on `PATH`, and the wrappers are `x86_64-apple-darwinXX-clang` and `aarch64-apple-darwinXX-clang`. `osxcross-conf` prints the target, and OSXCross also wraps `xcrun` and `xcodebuild`.

### Signing on Linux

`codesign` and `notarytool` are Apple binaries and do not run on Linux. From nixpkgs:

| Tool | Does |
| --- | --- |
| `cctools` | `lipo`, `otool`, `ar`, `strip` and `install_name_tool` for universal binaries |
| `ldid` | Writes an `LC_CODE_SIGNATURE` into a Mach-O, including an entitlements blob |
| `xar` | Builds and reads `.pkg` archives |

A Linux build can therefore produce a universal bundle and sign it ad hoc. A Developer ID signature and a notarisation ticket need one of:

- a macOS runner for the signing and notarisation step, which is what the release workflow uses today;
- Apple's notary service directly — an App Store Connect API key signs a JWT that `curl` submits, so notarisation itself is not bound to a Mac;
- `ldid` for the bundle signature, which Gatekeeper accepts ad hoc but not as a Developer ID identity.

## Windows from Linux

Godot's Windows toolchain is the reference for what a Linux host needs:

- **mingw-w64** with GCC, configured for the `posix` thread model. GCC 12 or later for the current branch. x86_64 and x86_32 only.
- **llvm-mingw** with clang, as an alternative, clang 14 or later, and the only one of the three that reaches arm64.
- **Visual Studio** with the MSVC build tools and the Windows 11 SDK, on Windows.

```sh
sudo dnf install -y mingw64-gcc mingw64-crt-liberation mingw64-headers \
  mingw64-winpthreads scons python3
```

For this repository the Windows work is not compilation — the Electron runtime is downloaded and the application is JavaScript. What a Linux host needs are the two things Visual Studio provides:

| Windows tool | Linux equivalent |
| --- | --- |
| `rcedit`, to stamp the icon and the version resource | `scripts/stamp-pe.mjs`, a JavaScript edit of the `.rsrc` section |
| `signtool`, to sign the PE files | `osslsigncode`, which does Authenticode with an RFC 3161 timestamp |

`osslsigncode` takes the certificate as PEM, so a `.pfx` is converted once:

```sh
openssl pkcs12 -in cert.pfx -nodes -out cert.pem
osslsigncode sign -pkcs12 cert.pem -pass '' \
  -tr http://timestamp.digicert.com -ts sha256 -hashes sha256 \
  -in atelier-0.1.0-setup.exe -out atelier-0.1.0-setup-signed.exe
```

Squirrel's own `--signWithParams` still uses `signtool` and runs on Windows; `osslsigncode` is the path for a build that never touches Windows.

## What the Nix Shell Provides

`nix develop` puts these on `PATH`: `nodejs_24`, `zip`, `unzip`, `xz`, `binutils`, `ffmpeg`, `mono` for Squirrel's release CLI, `reuse` for the licensing check, `osslsigncode` for Authenticode, `cctools`, `ldid` and `xar` for Mach-O bundles, and the mingw-w64 cross compiler.

OSXCross is not in nixpkgs. Building it is a derivation that fetches the repository and an SDK tarball; until then it runs outside the shell, as the Godot documentation describes.

## Where a Mac is Still Needed

- A Developer ID signature with Apple's `codesign`, and `xcrun stapler`.
- `notarytool`, if you want Apple's CLI rather than the API.

Everything else — the bundle, the universal binary, the ZIP, the ad hoc signature and the notarisation submission — runs on Linux.
