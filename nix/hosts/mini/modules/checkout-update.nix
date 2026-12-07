{ callPackage, writeShellApplication, git, git-crypt, gnupg, openssh, jq, util-linux, coreutils }:
writeShellApplication {
  name = "checkout-update";
  runtimeInputs = [
    (callPackage ../../../packages/gitbutler-nightly.nix { })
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
