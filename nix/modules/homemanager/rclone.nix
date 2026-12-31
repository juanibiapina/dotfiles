{ config, ... }:

{
  # Remotes of rclone. The restic backup on mini reads this file.
  age.secrets.rclone-conf = {
    file = ../../secrets/rclone-conf.age;
    path = "${config.xdg.configHome}/rclone/rclone.conf";
    mode = "600";
    symlink = false;
  };
}
