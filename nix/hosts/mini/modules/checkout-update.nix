{ callPackage, writeShellApplication, git, gnupg, openssh, jq, util-linux, coreutils }:
writeShellApplication {
  name = "checkout-update";
  runtimeInputs = [
    (callPackage ../../../packages/gitbutler-cli.nix { })
    git
    gnupg
    openssh
    jq
    util-linux
    coreutils
  ];
  text = builtins.readFile ./checkout-update.bash;
}
