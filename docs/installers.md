# Installers

Anime Atelier ships as one file per platform. Each one puts the application under the user's own account, needs no administrator rights and replaces itself in place.

## Windows

`atelier-<version>-setup.exe` is a Squirrel.Windows bootstrapper. Running it installs the runtime into `%LOCALAPPDATA%\atelier\app-<version>` and leaves `Update.exe` beside that folder.

```text
%LOCALAPPDATA%\atelier\
  app-0.1.0\          the runtime, resources\app and atelier.exe
  Update.exe          applies the next release
  PrivateAssets\      grants and downloaded character files
  cloth-bake\         the optional solver
  safe-hair\          the optional portrait runtime
```

The application folders and the data folders are siblings, so an update replaces `app-<version>` and leaves the data alone. Removing the application from **Apps & features** removes the application folders and keeps the data.

The shortcut and the entry in **Programs and features** are named **Anime Atelier**. The taskbar groups the window by `com.chibifire.atelier`, which the application sets when it starts.

## MacOS

The update is `atelier-<version>-mac-<arm64>.zip`, holding `Anime Atelier.app`. Squirrel.Mac, which Electron carries, downloads it from the feed and replaces the copy in `/Applications`. The bundle carries the identifier `com.chibifire.atelier`, so an update replaces the installed application instead of adding a second one.

macOS refuses to replace an application it cannot verify. Sign the bundle before publishing a release that people will update into.

## Linux

Three artifacts, for three different expectations.

| Artifact | What it is | Installs where |
| --- | --- | --- |
| atelier-&lt;version&gt;-linux-x64.appimage | One file that runs from anywhere | Nowhere; it mounts and runs |
| atelier-&lt;version&gt;-linux-amd64.deb | The Debian package, for apt and dpkg | /usr/lib/atelier |
| atelier-&lt;version&gt;-1.x86_64.rpm | The RPM package, for dnf and rpm | /usr/lib/atelier |

The .deb and the .rpm are the same tree in two container formats. The .deb is an ar archive of a control tarball and a data tarball. The .rpm is a lead, a signature header, a main header and a cpio payload, written without rpmbuild. Both carry the same post-install step, which makes chrome-sandbox root-owned and setuid, because Chromium will not start the renderer otherwise.

The AppImage stays the option that installs nothing. The .deb and the .rpm register with the package system, so a package manager knows about the installed version.

## Updating

The application checks the feed once shortly after the window opens and then hourly. Squirrel decides whether an update applies; the application only reports what it found.

| Platform | Feed | Client reads |
| --- | --- | --- |
| Windows | `https://atelier-updates.fly.dev/windows/` | `RELEASES`, then the release `.nupkg` |
| macOS | `https://atelier-updates.fly.dev/mac/` | the JSON beside the update `.zip` |
| Linux | `https://atelier-updates.fly.dev/linux/` | the `.deb` or the AppImage |

`atelier-<version>- updates.json` lists every release file with its URL, SHA-256 and size. Upload that set to the origin above; the Windows and macOS clients read from the same place.

## Hosting the Feed

The feed is a small Fly app in ` deploy/updates/`. The smallest instance Fly runs — one shared vCPU with 256 MB — serves it, and the machine stops when idle.

```sh
node scripts/package-squirrel.mjs --platform all
flyctl deploy --config fly.updates.toml
```

The server answers range requests, which Squirrel. Mac needs to resume an interrupted download, and it names `RELEASES` and the package types the clients expect. The feed moves to `atelier.chibifire.com/updates` when that name has a record; `ATELIER_FEED` overrides the origin for a test channel.

## Signing

Windows and macOS sign with the project's own certificates. Without them the
packages still install and update; Windows prompts on first run and macOS
quarantines the first launch.

| Variable | Meaning |
| --- | --- |
| ` ATELIER_WINDOWS_PFX` | The .pfx or .p12 Squirrel hands to ` signtool` |
| `ATELIER_WINDOWS_PASSWORD` | Its password |
| ` ATELIER_WINDOWS_TIMESTAMP` | The RFC 3161 authority; DigiCert by default |
| `ATELIER_WINDOWS_ALGORITHM` | `sha256` by default |
| ` ATELIER_MACOS_IDENTITY` | The ` codesign` identity, for example ` Developer ID Application: …` |
| `ATELIER_MACOS_KEYCHAIN_PROFILE` | The `notarytool` profile |
| `ATELIER_MACOS_TEAM_ID` | Optional, for the submission |

The Windows signature carries a timestamp, so it stays valid after the
certificate expires. The macOS bundle is signed with the hardened runtime and a
secure timestamp, notarised, and stapled, so an updated application can be
verified without contacting Apple. The feed's ` sha256` and ` size` describe
the notarised ZIP, because the packer hashes it after stapling.

macOS signing and notarisation run on macOS; a build elsewhere leaves the
bundle unsigned and says so when the identity is set.

## Building

```sh
nix develop -c npm run package:installers
```

The Nix shell provides the toolchain: `zip`, `xz`, `ar`, `binutils` and `ffmpeg` for the icon, and Mono to run the Squirrel release CLI off Windows. `nix run .#installers` runs the same command against the checkout it is invoked from and writes the artifacts to `./out`.

The icon and the version are written into `atelier.exe` by a JavaScript PE edit, so the taskbar, the shortcut and the Details tab agree on every platform and no wine is involved. Squirrel's release CLI has a Mono build, so the Windows package is built on Linux too. The release workflow runs every platform in the same Nix dev shell.
