# SPDX-FileCopyrightText: 2026 chibifire
# SPDX-License-Identifier: MIT
# SPDX-License-Identifier: MIT
# One tree, four entry points: the static editor, the web server, the
# Companion and the Electron desktop shell. The editor's assets are built once
# here so the service and the window read the same files.
{
  lib
, stdenv
, buildNpmPackage
, makeWrapper
, nodejs_24
, electron
, symlinkJoin
, source
}:

buildNpmPackage rec {
  pname = "atelier";
  version = "0.1.0";

  src = source;

  # npm ci resolves package-lock.json; the hash covers that locked tree.
  npmDepsHash = "sha256-4Db7qS4H29AUx6WRpKmk1WDvSGrLd7lmxl0dNu2PawE=";

  dontNpmBuild = true;

  buildPhase = ''
    runHook preBuild
    npm run build:web
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    mkdir -p $out/lib/atelier $out/bin $out/share/applications $out/share/icons/hicolor/256x256/apps
    cp -r . $out/lib/atelier
    chmod -R u+w $out/lib/atelier

    local bin="$out/bin"
    makeWrapper ${nodejs_24}/bin/node $bin/atelier-web \
      --add-flags "$out/lib/atelier/deploy/web.mjs"
    makeWrapper ${nodejs_24}/bin/node $bin/atelier-companion \
      --add-flags "$out/lib/atelier/companion/main.mjs"
    makeWrapper ${nodejs_24}/bin/node $bin/atelier-mcp \
      --add-flags "$out/lib/atelier/mcp/server.mjs"
    makeWrapper ${lib.getBin electron}/bin/electron $bin/atelier \
      --add-flags "$out/lib/atelier/electron" \
      --set-default ELECTRON_DISABLE_SANDBOX 1

    # The icon is a build input, not a committed file: this repository keeps
    # images out of Git, and the web build emits it.
    local icon=""
    if [ -f output/web/atelier.png ]; then
      mkdir -p $out/share/icons/hicolor/256x256/apps
      cp output/web/atelier.png $out/share/icons/hicolor/256x256/apps/atelier.png
      icon="Icon=atelier"
    fi
    cat > $out/share/applications/atelier.desktop <<DESKTOP
    [Desktop Entry]
    Type=Application
    Name=Anime Atelier
    Comment=Shape, dress and animate 3D characters
    Exec=$bin/atelier
    $icon
    Categories=Graphics;3DGraphics;
    Terminal=false
    DESKTOP

    runHook postInstall
  '';

  meta = with lib; {
    description = "Shape, dress and animate 3D characters in the browser or on the desktop";
    homepage = "https://anime-atelier.chibifire.com/";
    license = licenses.mit;
    mainProgram = "atelier";
    platforms = platforms.linux ++ platforms.darwin;
  };
}
