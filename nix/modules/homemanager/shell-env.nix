{ config, ... }:

{
  # Exported variables, sourced by assets/zsh/zshrc.sh in interactive shells.
  age.secrets.shell-env = {
    file = ../../secrets/shell-env.age;
    path = "${config.xdg.configHome}/zsh/secrets.zsh";
    mode = "600";
    symlink = false;
  };
}
