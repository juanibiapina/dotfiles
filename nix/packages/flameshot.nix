# Flameshot from upstream master (the flameshot flake input), with a fix that
# gives focus back to the previous app when a capture closes
# (flameshot-org/flameshot#784). The fix is branch juan/macos-restore-focus on
# the fork juanibiapina/flameshot, cloned in ~/workspace/flameshot-org/flameshot.
#
# flameshot-nix-build.patch is nixpkgs' load-missing-deps.patch and
# macos-build.patch redone for this source: dependencies come from nixpkgs,
# and macdeployqt and codesign are left out of the build.
{
  lib,
  flameshot,
  kdePackages,
  src,
}:

let
  date = lib.concatStringsSep "-" [
    (builtins.substring 0 4 src.lastModifiedDate)
    (builtins.substring 4 2 src.lastModifiedDate)
    (builtins.substring 6 2 src.lastModifiedDate)
  ];
in
(flameshot.override { enableMonochromeIcon = true; }).overrideAttrs (old: {
  version = "15.0.0-unstable-${date}";
  inherit src;

  patches = [
    ./flameshot-nix-build.patch
    ./flameshot-restore-focus.patch
  ];

  # nixpkgs wraps the executable to set QT_PLUGIN_PATH. On macOS the wrapped
  # process no longer matches the bundle's identity, and the menu bar refuses
  # its status item. Qt finds qtbase's plugins on its own and looks in
  # Contents/PlugIns, so copy the SVG plugins there instead, as the official
  # app does, and sign the bundle.
  postFixup = ''
    plugins=$out/Applications/flameshot.app/Contents/PlugIns
    mkdir -p $plugins
    cp -R ${kdePackages.qtsvg}/lib/qt-6/plugins/{iconengines,imageformats} $plugins/
    chmod -R u+w $plugins
    /usr/bin/codesign --force --deep --sign - $out/Applications/flameshot.app
  '';
})
