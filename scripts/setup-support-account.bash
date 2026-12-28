#!/usr/bin/env bash
#
# Lets agents maintain someone else's Mac over SSH, through a "support" account that can't open the
# files of the person who uses it. Run it in that person's session; macOS asks for their password.
# Safe to run again. See docs/maria-mac.md.

set -euo pipefail

owner="$(id -un)"
if [ "$owner" = root ] || [ "$owner" = support ]; then
  echo "Run this from the account of the person who uses this Mac, without sudo." >&2
  exit 1
fi

# The hosts that run agents: mini, macm1 and mb5p in nix/modules/ssh-keys.nix.
keys='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIF2qYif3WLMgZsmggdVAZ0wQ23mTArj2YX3TZOFNINRq mini
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKL4qfJmDIiV9DBSdua91qsfbOGEnjSBR4AZkFpT6Bqt macm1
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIM59gDT4gfeRFtamXL56j++qWLsv8PpJyy2n4PUqihSR mb5p'

echo "Type the password you use to unlock this Mac, then press Enter. It stays invisible while you type."
sudo -v

# macOS lets every account on the Mac look inside a home folder by default.
sudo chmod 700 "$HOME"

if ! id support >/dev/null 2>&1; then
  # Nobody knows this password: the account signs in with SSH keys only.
  sudo sysadminctl -addUser support -fullName "Support" -shell /bin/zsh -admin \
    -password "$(openssl rand -base64 32)"
fi
sudo install -d -o support -g staff -m 700 /Users/support /Users/support/.ssh
printf '%s\n' "$keys" | sudo tee /Users/support/.ssh/authorized_keys >/dev/null
sudo chown support:staff /Users/support/.ssh/authorized_keys
sudo chmod 600 /Users/support/.ssh/authorized_keys

sudoers="$(mktemp)"
trap 'rm -f "$sudoers"' EXIT
cat >"$sudoers" <<'EOF'
support ALL=(ALL) NOPASSWD: ALL
EOF
sudo visudo -cqf "$sudoers"
sudo install -o root -g wheel -m 440 "$sudoers" /etc/sudoers.d/support

# sshd keeps the first value it reads, so this file sorts before the one from macOS.
sudo tee /etc/ssh/sshd_config.d/050-support.conf >/dev/null <<'EOF'
AllowUsers support
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
EOF

# `systemsetup -setremotelogin on` needs Full Disk Access.
sudo launchctl enable system/com.openssh.sshd
if ! sudo launchctl print system/com.openssh.sshd >/dev/null 2>&1; then
  sudo launchctl bootstrap system /System/Library/LaunchDaemons/ssh.plist
fi

cat <<EOF

All done! Send this line to Juan:

  ssh support@$(scutil --get LocalHostName).local

EOF
