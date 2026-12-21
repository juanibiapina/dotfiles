# Dictate is Juan's own client for the Wispr Flow dictation service. It lives
# in the menu bar, has no window, and uses the Flow sign-in that the Wispr Flow
# app saved. docs/dictate.md says how to use it and how the service works.
{ pkgs, lib, config, ... }:

let
  cfg = config.modules.system;
  home = config.users.users.${cfg.username}.home;
  bundleName = "Dictate.app";
  installedApp = "${home}/.local/share/dictate/${bundleName}";
  label = "org.nixos.dictate";

  dictateApp = pkgs.swiftPackages.stdenv.mkDerivation {
    name = "dictate";
    src = ./dictate;
    nativeBuildInputs = [ pkgs.swift ];
    buildPhase = ''
      swiftc -O *.swift -o dictate
    '';
    installPhase = ''
      mkdir -p "$out/${bundleName}/Contents/MacOS"
      cp Info.plist "$out/${bundleName}/Contents/Info.plist"
      cp dictate "$out/${bundleName}/Contents/MacOS/"
    '';
  };

  installSignedApp = pkgs.callPackage ../install-signed-app.nix { };

  # The Microphone and Accessibility grants follow the signing identity, so
  # the agent runs a signed copy at a fixed path. launchd keeps running the old
  # code until the agent restarts, so restart it when the installed copy
  # changes.
  installDictate = pkgs.writeShellApplication {
    name = "install-dictate";
    runtimeInputs = [ installSignedApp ];
    text = ''
      source_app="${dictateApp}/${bundleName}"
      installed_app="${installedApp}"
      if [ -d "$installed_app" ] && [ "$(cat "$(dirname "$installed_app")/source" 2>/dev/null)" = "$source_app" ]; then
        exit 0
      fi
      install-signed-app "$source_app" "$installed_app" com.juanibiapina.dictate
      launchctl kickstart -k "gui/$(id -u)/${label}"
    '';
  };
in
{
  # Dictate's shortcut is the Fn key, which opens the emoji picker by default.
  system.defaults.hitoolbox.AppleFnUsageType = "Do Nothing";

  launchd.user.agents.dictate.serviceConfig = {
    ProgramArguments = [ "${installedApp}/Contents/MacOS/dictate" ];
    RunAtLoad = true;
    KeepAlive = true;
    ProcessType = "Interactive";
    StandardOutPath = "${home}/Library/Logs/dictate.log";
    StandardErrorPath = "${home}/Library/Logs/dictate.log";
  };

  system.activationScripts.postActivation.text = lib.mkAfter ''
    launchctl asuser "$(id -u ${cfg.username})" sudo -H -u ${cfg.username} \
      ${installDictate}/bin/install-dictate \
      || echo "dictate: could not install the app" >&2
  '';
}
