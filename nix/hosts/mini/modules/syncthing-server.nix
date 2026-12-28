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
    # Hetzner's Minecraft backups: it keeps the newest two, and its deletions reach here too.
    settings.folders.minecraft-backups = {
      path = "~/Sync/minecraft-backups";
      devices = [ "hetzner" ];
      type = "receiveonly";
    };
  };
}
