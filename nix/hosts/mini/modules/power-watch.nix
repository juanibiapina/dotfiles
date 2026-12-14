{ pkgs, ... }:

let
  secrets = "/home/juan/Sync/secrets";
  state = "/var/lib/power-watch";
in
{
  systemd.services.power-watch = {
    description = "Record whether mini lost power before this boot";
    wantedBy = [ "multi-user.target" ];
    path = with pkgs; [ coreutils gawk ];
    serviceConfig = {
      Type = "oneshot";
      RemainAfterExit = true;
      StateDirectory = "power-watch";
      ExecStop = "${pkgs.coreutils}/bin/touch ${state}/clean";
    };
    script = ''
      if [ -e ${state}/clean ] || [ ! -e ${state}/alive ]; then
        rm -f ${state}/clean
        touch ${state}/report-ok
        exit 0
      fi

      last=$(stat -c %Y ${state}/alive)
      boot=$(awk '/^btime/ { print $2 }' /proc/stat)
      minutes=$(( (boot - last) / 60 ))
      echo "Power was out at home from about $(date -d "@$last" '+%a %d %b %H:%M') to $(date -d "@$boot" '+%H:%M') ($minutes min): mini shut down without a clean shutdown and booted again at $(date -d "@$boot" '+%H:%M')." > ${state}/report-fail
    '';
  };

  systemd.services.home-online-ping = {
    description = "Ping healthchecks.io that the house is online";
    after = [ "power-watch.service" "network-online.target" ];
    wants = [ "network-online.target" ];
    path = with pkgs; [ coreutils curl ];
    serviceConfig = {
      Type = "oneshot";
      StateDirectory = "power-watch";
    };
    script = ''
      touch ${state}/alive

      ping() {
        curl -fsS -m 10 --retry 2 -o /dev/null "$@"
      }

      if ! ping "https://hc-ping.com/$(cat ${secrets}/mini.healthchecks.home-online.uuid)"; then
        echo "No internet, keeping any power report for the next ping"
        exit 0
      fi

      power="https://hc-ping.com/$(cat ${secrets}/mini.healthchecks.home-power.uuid)"
      if [ -e ${state}/report-fail ]; then
        if ping --data-binary @${state}/report-fail "$power/fail"; then
          rm ${state}/report-fail
          touch ${state}/report-ok
          exit 0
        fi
      fi
      if [ -e ${state}/report-ok ]; then
        ping "$power" && rm ${state}/report-ok
      fi
    '';
  };

  systemd.timers.home-online-ping = {
    wantedBy = [ "timers.target" ];
    timerConfig = {
      OnCalendar = "minutely";
      AccuracySec = "5s";
    };
  };
}
