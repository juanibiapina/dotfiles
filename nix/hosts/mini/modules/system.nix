{ config, ... }:

{
  imports = [ ../../../modules/nixos/system.nix ];

  # pixel-7 is a test phone, allowed to log in to mini only.
  users.users.juan.openssh.authorizedKeys.keys = [ (import ../../../modules/ssh-keys.nix).phones.pixel-7 ];

  # Boot loader
  boot.loader.systemd-boot.enable = true;
  boot.loader.systemd-boot.consoleMode = "max";
  boot.loader.efi.canTouchEfiVariables = true;
  # Enable netboot.xyz entry in systemd-boot
  boot.loader.systemd-boot.netbootxyz.enable = true;
  # Enable zfs during boot
  boot.supportedFilesystems = ["zfs"];
  boot.kernelParams = [ "zfs.zfs_arc_max=1073741824" "zfs.zfs_arc_dnode_limit_percent=25" ];

  nix.gc = {
    automatic = true;
    dates = "weekly";
  };
  systemd.services.nix-gc.preStart = "${config.nix.package}/bin/nix-env --profile /nix/var/nix/profiles/system --delete-generations +2";

  # Add certificates
  security.pki.certificates = [
  ''
    -----BEGIN CERTIFICATE-----
    MIIBpDCCAUqgAwIBAgIRANWqZHwqnqAxWF+MS7iCU48wCgYIKoZIzj0EAwIwMDEu
    MCwGA1UEAxMlQ2FkZHkgTG9jYWwgQXV0aG9yaXR5IC0gMjAyNCBFQ0MgUm9vdDAe
    Fw0yNDA1MjQyMzQwNTlaFw0zNDA0MDIyMzQwNTlaMDAxLjAsBgNVBAMTJUNhZGR5
    IExvY2FsIEF1dGhvcml0eSAtIDIwMjQgRUNDIFJvb3QwWTATBgcqhkjOPQIBBggq
    hkjOPQMBBwNCAATpsEPGh82ZcviySAycgHB0RuDVbNbCPs9qyHD604k3PaF9xr5J
    B5PCkCnjtnxz1XRWHVcDLCPWess6du/JQt5oo0UwQzAOBgNVHQ8BAf8EBAMCAQYw
    EgYDVR0TAQH/BAgwBgEB/wIBATAdBgNVHQ4EFgQU7fzebtTYvDw/fPurXrWvHOUc
    FdgwCgYIKoZIzj0EAwIDSAAwRQIgE+p0qhdBbdO/81aH6McjHK8kh7JNIyaB8EB4
    ue8EieECIQC4JGOodCDQLunq6A0lxIRNxtZ1KrnG+qmp3kOmozSS+Q==
    -----END CERTIFICATE-----
  ''
  ];

  # Configure ssh aliases
  programs.ssh.extraConfig = ''
    Host mini
      User juan
      HostName mini.home.arpa
  '';
}
