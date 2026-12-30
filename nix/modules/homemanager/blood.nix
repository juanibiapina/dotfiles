{ config, lib, ... }:

let
  # Each Blood release refuses pins older than its `OLDEST_CHECKOUT_PIN`, so
  # raise this only when every project's pin is new enough for it.
  version = "0.0.23";
  root = "${config.home.homeDirectory}/.blood";
  link = config.lib.file.mkOutOfStoreSymlink;
in
{
  home.file.".local/bin/blood".source = link "${root}/bin/blood";
  home.file.".agents/skills/blood".source = link "${root}/default/share/skill";
  home.file.".claude/skills/blood".source =
    link "${config.home.homeDirectory}/.agents/skills/blood";

  home.activation.blood = lib.hm.dag.entryAfter [ "writeBoundary" ] ''
    installBlood() (
      export PATH=/usr/bin:/bin:/usr/sbin:/sbin
      installer="$(mktemp)"
      trap 'rm -f "$installer"' EXIT
      curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/v${version}/tools/install/install.sh -o "$installer" \
        && sh "$installer" --version ${version}
    )
    if [ "$(readlink "${root}/default")" != "toolchains/v${version}" ]; then
      run installBlood || warnEcho "Could not install Blood ${version}"
    fi
  '';
}
