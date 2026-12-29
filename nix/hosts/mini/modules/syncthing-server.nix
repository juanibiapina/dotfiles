{
  imports = [
    ../../../modules/syncthing.nix
  ];

  services.syncthing = {
    user = "juan";
    dataDir = "/home/juan/Sync";
    configDir = "/home/juan/.config/syncthing";
    openDefaultPorts = true;
    # Someone else can delete files here, so keep what other machines change or delete for a year.
    settings.folders.shared.versioning = {
      type = "staggered";
      params.maxAge = "31536000";
    };
  };
}
