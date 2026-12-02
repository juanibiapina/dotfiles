{ pkgs, ... }:

let
  volume = "/var/lib/containers/storage/volumes/home-assistant/_data";
  dir = "/home/juan/Sync/home-assistant-backups";
in
{
  systemd.services.home-assistant-backup = {
    description = "Replace the Home Assistant config backup in ~/Sync";
    path = with pkgs; [ coreutils gnutar gzip sqlite ];
    serviceConfig.Type = "oneshot";
    script = ''
      shopt -s nullglob
      stage=$(mktemp -d)
      trap 'rm -rf "$stage" "${dir}/.home-assistant.tar.gz.tmp"' EXIT
      tar -C ${volume} --exclude='./*.db' --exclude='./*.db-wal' --exclude='./*.db-shm' --exclude='./*.log*' --exclude='./.ha_run.lock' -cf - . | tar -C "$stage" -xf -
      for db in ${volume}/*.db; do
        sqlite3 "$db" ".backup '$stage/$(basename "$db")'"
      done
      install -d -m 700 -o juan -g users ${dir}
      tar -C "$stage" -czf ${dir}/.home-assistant.tar.gz.tmp .
      chown juan:users ${dir}/.home-assistant.tar.gz.tmp
      chmod 600 ${dir}/.home-assistant.tar.gz.tmp
      mv ${dir}/.home-assistant.tar.gz.tmp ${dir}/home-assistant.tar.gz
    '';
  };

  systemd.timers.home-assistant-backup = {
    wantedBy = [ "timers.target" ];
    timerConfig = {
      OnCalendar = "*-*-* 01:30:00";
      Persistent = true;
    };
  };
}
