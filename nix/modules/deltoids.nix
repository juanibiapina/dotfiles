{ pkgs, inputs, lib, ... }:

let
  deltoids = pkgs.rustPlatform.buildRustPackage {
    pname = "deltoids";
    version = (pkgs.lib.importTOML "${inputs.deltoids}/Cargo.toml").workspace.package.version;

    src = inputs.deltoids;

    cargoHash = "sha256-d/SUCkJ5G0+n8FXwXM4nY9JRTYSoN7d33lvDJCwCijk=";

    cargoBuildFlags = [ "-p" "deltoids-cli" ];

    # syntect's regex-onig feature -> onig_sys links the system oniguruma,
    # found through pkg-config (nixpkgs sets RUSTONIG_SYSTEM_LIBONIG=1)
    nativeBuildInputs = [ pkgs.pkg-config ];
    buildInputs = [ pkgs.oniguruma ];

    # Tests touch the filesystem and aren't needed for packaging
    doCheck = false;

    meta = with pkgs.lib; {
      description = "Diff pager and scrolling TUI with scope-expanded hunks";
      homepage = "https://github.com/juanibiapina/deltoids";
      license = licenses.mit;
      platforms = platforms.all;
    };
  };
in
{
  options.packages.deltoids = lib.mkOption {
    type = lib.types.package;
    default = deltoids;
    readOnly = true;
    description = "The deltoids package";
  };

  config.environment.systemPackages = [ deltoids ];
}
