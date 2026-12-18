# SPDX-FileCopyrightText: 2026 chibifire
# SPDX-License-Identifier: MIT
# SPDX-License-Identifier: MIT
#
# Anime Atelier in Nix: a dev shell, the static editor, the Companion and the
# desktop shell, plus a NixOS module that runs the editor and Companion as
# services. Node.js matches the version CI tests on; the README only promises
# 22.12 or newer, so the shell stays ahead of that floor.
{
  description = "Anime Atelier editor, Companion and desktop shell";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-25.05";

  outputs = { self, nixpkgs }:
    let
      inherit (nixpkgs) lib;
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (
        system: f nixpkgs.legacyPackages.${system} system
      );

      # The whole tree, minus what a build regenerates or a checkout carries:
      # the web build writes output/, npm writes node_modules/, and the QA
      # scripts' scratch dirs are not inputs. The build stages files by name
      # (AUTHORS, LICENSES.md, the package notices), so a hand-picked list of
      # directories drops more than it keeps.
      source = lib.cleanSourceWith {
        src = ./.;
        filter = path: _type:
          let base = baseNameOf path;
          in !(lib.hasSuffix "/.git" path || lib.hasSuffix "/node_modules" path ||
               lib.hasSuffix "/output" path || lib.hasSuffix "/dist" path ||
               lib.hasSuffix "/tmp" path || base == "output" || base == "node_modules");
      };
    in
    {
      devShells = forAllSystems (pkgs: system:
        let
          atelier = pkgs.callPackage ./nix/package.nix { inherit source; };
        in
        {
          default = pkgs.mkShell {
            packages = [
              pkgs.nodejs_24
              pkgs.git
              pkgs.uv # npm run setup:cloth builds its solver venv with uv
              # FoundationDB's pair for Python: black formats, flake8 judges.
              pkgs.python3
              pkgs.python3Packages.black
              pkgs.python3Packages.flake8
              # What the installers need, so a build does not depend on what
              # happens to be installed: zip and tar to pack the runtime, xz
              # for the Debian control and data archives, ar to write the
              # Debian container, ffmpeg to rebuild the Windows icon from the
              # product mark, and Mono to run the Squirrel release CLI off
              # Windows.
              pkgs.zip
              pkgs.unzip
              pkgs.xz
              pkgs.binutils
              pkgs.ffmpeg
            ] ++ lib.optionals pkgs.stdenv.isLinux [
              pkgs.electron
              pkgs.mono
            ];

            # The banner goes to stderr: `nix develop --command cmd` captures
            # stdout, and a greeting there would end up inside the command's
            # own output.
            shellHook = ''
              if [ -z "''${CI:-}" ]; then
                {
                  echo "Anime Atelier dev shell: $(node --version), npm $(npm --version)"
                  echo "  npm ci            install dependencies"
                  echo "  npm run dev       editor at localhost:5848/editor"
                  echo "  npm run test:public, npm run build:web, npm run packages:audit"
                  echo "  npm run package:app, npm run package:installers, npm run icons"
                  echo "The Playwright QA scripts drive Chrome through its channel, so"
                  echo "they need a Chrome installed on the host; nixpkgs Chromium is"
                  echo "not in the paths Playwright probes."
                } >&2
              fi
            '';
          };
        }
      );

      packages = forAllSystems (pkgs: system:
        {
          default = pkgs.callPackage ./nix/package.nix { inherit source; };
          atelier = self.packages.${system}.default;
        }
      );

      # The installers as a Nix tool: the toolchain above is on PATH and the
      # command runs against the checkout it is invoked from, so the artefacts
      # land in ./out next to the archives.
      apps = forAllSystems (pkgs: system:
        let
          tools = lib.makeBinPath ([
            pkgs.nodejs_24 pkgs.git pkgs.zip pkgs.unzip pkgs.xz pkgs.binutils pkgs.ffmpeg
          ] ++ lib.optionals pkgs.stdenv.isLinux [ pkgs.mono ]);
        in
        {
          default = {
            type = "app";
            # writeShellScript is a derivation; an app's program has to be a
            # string path, so the script is named inside its bin directory.
            program = "${pkgs.writeShellScriptBin "atelier-installers" ''
              export PATH="${tools}:$PATH"
              exec npm run package:installers -- "$@"
            ''}/bin/atelier-installers";
          };
          installers = self.apps.${system}.default;
        }
      );

      nixosModules = {
        default = import ./nix/module.nix;
        atelier = import ./nix/module.nix;
      };
    };
}
