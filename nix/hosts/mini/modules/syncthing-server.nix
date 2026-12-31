{
  imports = [
    ../../../modules/syncthing.nix
  ];

  services.syncthing = {
    user = "juan";
    dataDir = "/home/juan/Sync";
    configDir = "/home/juan/.config/syncthing";
    openDefaultPorts = true;
    # Maria's Mac syncs only with mini. The ID changes when it is reinstalled; `dev lgm4 apply` prints it.
    settings.devices.lgm4.id = "MSQP3YO-2YA7PJU-ZJHCAP4-VW6DI5C-ZG3JVRV-3WHYKGU-RTCCIEM-G4ZIMAL";
    settings.folders.shared = {
      devices = [ "lgm4" ];
      # Maria can delete files here, so keep what other machines change or delete for a year.
      versioning = {
        type = "staggered";
        params.maxAge = "31536000";
      };
    };
    # The recordings cannot be made again, so keep what is changed or deleted forever.
    settings.folders.piano.versioning = {
      type = "staggered";
      params.maxAge = "0";
    };
  };
}
