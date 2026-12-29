# Warn while fseventsd holds too much memory. A macOS bug makes it grow until it
# is restarted: docs/fseventsd.md.
{ config, pkgs, ... }:

let
  log = "${config.home.homeDirectory}/Library/Logs/fseventsd-check.log";

  check = pkgs.writeShellScript "fseventsd-check" ''
    set -eu
    limit_mb="''${1:-1024}"

    # ps leaves out compressed memory, which is most of it once it has grown.
    mem=$(/usr/bin/top -l 1 -pid "$(/usr/bin/pgrep -x fseventsd)" -stats mem | /usr/bin/tail -1)
    mb=$(/usr/bin/awk -v mem="$mem" 'BEGIN {
      if (mem !~ /^[0-9.]+[BKMG]/) exit 1
      unit = mem; gsub(/[^BKMG]/, "", unit)
      split("B 0.00000095 K 0.00098 M 1 G 1024", scale, " ")
      for (i = 1; i < 8; i += 2) if (scale[i] == unit) printf "%d", mem * scale[i + 1]
    }')

    if [ "$mb" -ge "$limit_mb" ]; then
      echo "$(/bin/date '+%F %T') fseventsd uses $mb MB"
      /usr/bin/osascript -e 'on run argv' \
        -e 'display notification (item 1 of argv) with title "fseventsd is growing"' \
        -e 'end run' "It uses $mb MB. Restart it or the Mac: dotfiles/docs/fseventsd.md"
    fi
  '';
in
{
  launchd.agents.fseventsd-check = {
    enable = true;
    config = {
      ProgramArguments = [ "${check}" ];
      RunAtLoad = true;
      StartInterval = 1800;
      ProcessType = "Background";
      StandardOutPath = log;
      StandardErrorPath = log;
    };
  };
}
