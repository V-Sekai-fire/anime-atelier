# SPDX-License-Identifier: MIT
# Humanoit as a NixOS service: the static editor over HTTP and the Companion
# that fetches character packages onto this machine. The desktop shell is a
# package (bin/humanoit), not a service — it needs a screen.
{ config, lib, pkgs, ... }:

let
  cfg = config.services.humanoit;
in {
  options.services.humanoit = {
    enable = lib.mkEnableOption "the Humanoit editor and Companion";

    package = lib.mkPackageOption pkgs "humanoit" { nullable = true; };

    user = lib.mkOption {
      type = lib.types.str;
      default = "humanoit";
      description = "Account both services run as. Its home holds the packages Companion downloads.";
    };

    group = lib.mkOption {
      type = lib.types.str;
      default = "humanoit";
    };

    web = {
      enable = lib.mkEnableOption "the static editor web server" // { default = true; };
      host = lib.mkOption { type = lib.types.str; default = "127.0.0.1"; };
      port = lib.mkOption { type = lib.types.port; default = 5850; };
    };

    companion = {
      enable = lib.mkEnableOption "the Humanoit Companion" // { default = true; };
      # The Companion listens on 127.0.0.1:5868 and the editor's CORS allow-list
      # names the editor ports below, so neither port is configurable here.
    };
  };

  config = lib.mkIf cfg.enable (lib.mkMerge [
    {
      assertions = [
        {
          assertion = cfg.web.port != 5868;
          message = "services.humanoit.web.port must not be 5868: that is the Companion's port.";
        }
      ];

      users.users.${cfg.user} = {
        isSystemUser = true;
        group = cfg.group;
        home = "/var/lib/${cfg.user}";
        createHome = true;
        description = "Humanoit editor and Companion";
      };
      users.groups.${cfg.group} = { };
    }

    (lib.mkIf cfg.web.enable {
      systemd.services.humanoit-web = {
        description = "Humanoit static editor";
        wantedBy = [ "multi-user.target" ];
        after = [ "network.target" ];
        serviceConfig = {
          ExecStart = "${cfg.package}/bin/humanoit-web";
          User = cfg.user;
          Group = cfg.group;
          Restart = "on-failure";
          StateDirectory = cfg.user;
          WorkingDirectory = "/var/lib/${cfg.user}";
          Environment = [
            "PORT=${toString cfg.web.port}"
            "HUMANOIT_WEB_HOST=${cfg.web.host}"
            "HOME=/var/lib/${cfg.user}"
          ];
          NoNewPrivileges = true;
          ProtectSystem = "strict";
          ProtectHome = true;
          ReadWritePaths = [ "/var/lib/${cfg.user}" ];
          PrivateTmp = true;
        };
      };
    })

    (lib.mkIf cfg.companion.enable {
      systemd.services.humanoit-companion = {
        description = "Humanoit Companion (package downloads and local solvers)";
        wantedBy = [ "multi-user.target" ];
        after = [ "network.target" ];
        serviceConfig = {
          ExecStart = "${cfg.package}/bin/humanoit-companion";
          User = cfg.user;
          Group = cfg.group;
          Restart = "on-failure";
          # Companion keeps grants and downloaded character files under
          # $HOME/Humanoit/PrivateAssets, so HOME is the state directory.
          StateDirectory = cfg.user;
          WorkingDirectory = "/var/lib/${cfg.user}";
          Environment = [ "HOME=/var/lib/${cfg.user}" ];
          NoNewPrivileges = true;
          ProtectSystem = "strict";
          ProtectHome = true;
          ReadWritePaths = [ "/var/lib/${cfg.user}" ];
          PrivateTmp = true;
        };
      };
    })
  ]);
}
