{ config, inputs, pkgs, ... }:

let
  recorder = inputs.self.packages.${pkgs.stdenv.hostPlatform.system}.piano-recorder;
  log = "${config.home.homeDirectory}/Library/Logs/piano-recorder.log";
in
{
  launchd.agents.piano-recorder = {
    enable = true;
    config = {
      ProgramArguments = [ "${recorder}/bin/piano-recorder" "ARIUS" "${config.home.homeDirectory}/Sync/piano" ];
      RunAtLoad = true;
      KeepAlive = true;
      ProcessType = "Background";
      StandardOutPath = log;
      StandardErrorPath = log;
    };
  };
}
