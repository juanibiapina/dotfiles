{
  description = "Systems configuration";

  inputs = {
    agenix = {
      url = "github:ryantm/agenix";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    disko = {
      url = "github:nix-community/disko";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    nixpkgs = {
      url = "github:NixOS/nixpkgs/nixos-unstable";
    };

    neovim-nightly = {
      url = "github:nix-community/neovim-nightly-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    nix-darwin = {
      url = "github:LnL7/nix-darwin";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    home-manager = {
      url = "github:nix-community/home-manager";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    sub = {
      url = "github:juanibiapina/sub";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    ghostty = {
      url = "github:ghostty-org/ghostty";
    };

    # Flameshot source for nix/packages/flameshot.nix, which patches it. Check
    # the patches still apply after `nix flake update flameshot`.
    flameshot = {
      url = "github:flameshot-org/flameshot";
      flake = false;
    };

    gh-cleanup-notifications = {
      url = "github:awendt/gh-cleanup-notifications";
      flake = false;
    };

    gh-notify-await = {
      url = "github:juanibiapina/gh-notify-await";
      flake = false;
    };

    gh-pr-await = {
      url = "github:juanibiapina/gh-pr-await";
      flake = false;
    };

    browse-cli = {
      url = "github:juanibiapina/browse-cli";
      flake = false;
    };

    websearch = {
      url = "github:juanibiapina/websearch/v2.3.0";
      flake = false;
    };

    todo = {
      url = "github:juanibiapina/todo";
      flake = false;
    };

    zero = {
      url = "github:juanibiapina/zero";
      flake = false;
    };

    tmux-src = {
      url = "github:tmux/tmux";
      flake = false;
    };

    tree-sitter-blood = {
      url = "github:anomalyco/tree-sitter-blood";
      flake = false;
    };

    deltoids = {
      url = "github:juanibiapina/deltoids";
      flake = false;
    };

    pi-gob = {
      url = "github:juanibiapina/pi-gob";
      flake = false;
    };

    pi-extension-settings = {
      url = "github:juanibiapina/pi-extension-settings";
      flake = false;
    };

    pi-tokyonight = {
      url = "github:juanibiapina/pi-tokyonight";
      flake = false;
    };

    pi-powerbar = {
      url = "github:juanibiapina/pi-powerbar";
      flake = false;
    };

    pi-usage = {
      url = "github:juanibiapina/pi-usage";
      flake = false;
    };

    gogcli = {
      url = "github:openclaw/gogcli/v0.48.1";
      flake = false;
    };





    impeccable-skills = {
      url = "github:pbakaus/impeccable";
      flake = false;
    };

    shadcn-ui-skills = {
      url = "github:shadcn-ui/ui";
      flake = false;
    };


    cloudflare-skill = {
      url = "github:dmmulroy/cloudflare-skill";
      flake = false;
    };


    slidev-skills = {
      url = "github:slidevjs/slidev";
      flake = false;
    };

    simple-english-skill = {
      url = "github:AminBlg/SimpleEnglish";
      flake = false;
    };

    expo-skills = {
      url = "github:expo/skills";
      flake = false;
    };

    typesafe-ai-skills = {
      url = "github:typesafe-ai/skills";
      flake = false;
    };

    claude-code = {
      url = "github:sadjow/claude-code-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    pi = {
      url = "github:earendil-works/pi/v1.11.0";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    qmk-zsa = {
      url = "git+https://github.com/zsa/qmk_firmware?ref=firmware25&submodules=1";
      flake = false;
    };

  };

  outputs = inputs@{ self, nixpkgs, nix-darwin, agenix, disko, sub, home-manager, ... }:
  let
    mkSpecialArgs = {
      inherit inputs sub self;
    };
  in {
    # Local Android build toolchain for the Expo app in juanibiapina/zero.
    # `nix develop <dotfiles>#android` — no system change, exact Expo-58 versions.
    # Available on mini (x86_64-linux) and macm1 (aarch64-darwin).
    devShells = nixpkgs.lib.genAttrs [ "x86_64-linux" "aarch64-darwin" ] (system:
      let
        pkgs = import nixpkgs {
          inherit system;
          config = {
            allowUnfree = true;
            android_sdk.accept_license = true;
          };
        };
      in {
        android = import ./nix/shells/android.nix { inherit pkgs; };
      });

    packages = nixpkgs.lib.genAttrs [ "x86_64-linux" "aarch64-darwin" ] (system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
      in {
        moonlander-firmware = import ./nix/packages/moonlander-firmware.nix {
          inherit pkgs;
          qmkSrc = inputs.qmk-zsa;
          keymap = ./keyboards/moonlander/keymap;
        };
        moonlander-keymap = import ./nix/packages/moonlander-keymap.nix {
          inherit pkgs;
          qmkSrc = inputs.qmk-zsa;
          keymap = ./keyboards/moonlander/keymap;
          drawing = ./keyboards/moonlander/drawing;
        };
        moonlander-recorder = import ./nix/packages/moonlander-recorder.nix {
          inherit pkgs;
        };
        piano-recorder = import ./nix/packages/piano-recorder.nix {
          inherit pkgs;
        };
      });

    nixosConfigurations."mini" = nixpkgs.lib.nixosSystem {
      specialArgs = mkSpecialArgs;

      modules = [
        ./nix/hosts/mini/configuration.nix

        agenix.nixosModules.default

        home-manager.nixosModules.home-manager {
          home-manager.useGlobalPkgs = true;
          home-manager.useUserPackages = true;
          home-manager.extraSpecialArgs = { inherit inputs; };
          home-manager.users.juan = import ./nix/hosts/mini/home-manager.nix;
          home-manager.sharedModules = [
            agenix.homeManagerModules.default
          ];
        }
      ];
    };

    nixosConfigurations."hetzner" = nixpkgs.lib.nixosSystem {
      specialArgs = mkSpecialArgs;

      modules = [
        ./nix/hosts/hetzner/configuration.nix

        disko.nixosModules.disko
        agenix.nixosModules.default

        home-manager.nixosModules.home-manager {
          home-manager.useGlobalPkgs = true;
          home-manager.useUserPackages = true;
          home-manager.extraSpecialArgs = { inherit inputs; };
          home-manager.users.juan = import ./nix/hosts/hetzner/home-manager.nix;
          home-manager.sharedModules = [
            agenix.homeManagerModules.default
          ];
        }
      ];
    };

    # Built by github:juanibiapina/maria-laptop.
    nixosModules."maria-laptop" = {
      imports = [
        ./nix/hosts/maria-laptop/configuration.nix

        agenix.nixosModules.default
        disko.nixosModules.disko
      ];
    };

    darwinConfigurations."macm1" = nix-darwin.lib.darwinSystem {
      specialArgs = mkSpecialArgs;

      modules = [
        ./nix/hosts/macm1/configuration.nix

        agenix.nixosModules.default

        home-manager.darwinModules.home-manager {
          home-manager.useGlobalPkgs = true;
          home-manager.useUserPackages = true;
          home-manager.extraSpecialArgs = { inherit inputs; };
          home-manager.users.juan = import ./nix/hosts/macm1/home-manager.nix;
          home-manager.sharedModules = [
            agenix.homeManagerModules.default
            ./nix/modules/homemanager/agenix-darwin.nix
          ];
        }
      ];
    };

    darwinConfigurations."mb5p" = nix-darwin.lib.darwinSystem {
      specialArgs = mkSpecialArgs;

      modules = [
        ./nix/hosts/mb5p/configuration.nix

        agenix.nixosModules.default

        home-manager.darwinModules.home-manager {
          home-manager.useGlobalPkgs = true;
          home-manager.useUserPackages = true;
          home-manager.extraSpecialArgs = { inherit inputs; };
          home-manager.users.juan = import ./nix/hosts/mb5p/home-manager.nix;
          home-manager.sharedModules = [
            agenix.homeManagerModules.default
            ./nix/modules/homemanager/agenix-darwin.nix
          ];
        }
      ];
    };
  };
}
