{ config, ... }:

{
  # Master password of the KeePass database, read by kp and dev pi scrub.
  age.secrets.kp-password = {
    file = ../../secrets/kp-password.age;
    path = "${config.xdg.configHome}/kp/password";
    mode = "600";
    symlink = false;
  };
}
