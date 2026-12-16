{ writeShellApplication, git, git-crypt, gnupg, openssh, jq, util-linux, coreutils }:
writeShellApplication {
  name = "checkout-update";
  runtimeInputs = [
    git
    git-crypt
    gnupg
    openssh
    jq
    util-linux
    coreutils
  ];
  text = builtins.readFile ./checkout-update.bash;
}
