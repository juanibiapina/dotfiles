# Brings Maria's Mac to the state described here. Runs on it as support; `dev lgm4 apply` sends it over SSH.

set -euo pipefail

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

install_tailscale() {
  local formula version url sha
  formula="$(curl -fsSL https://formulae.brew.sh/api/formula/tailscale.json)"
  version="$(jq -r .versions.stable <<<"$formula")"
  if [ "$(/usr/local/bin/tailscale version 2>/dev/null | head -1)" = "$version" ] &&
    sudo launchctl print system/com.tailscale.tailscaled >/dev/null 2>&1; then
    echo "Tailscale $version is up to date"
    return
  fi

  echo "Installing Tailscale $version"
  # Built for macOS 27, but runs on 26.
  url="$(jq -r .bottle.stable.files.arm64_golden_gate.url <<<"$formula")"
  sha="$(jq -r .bottle.stable.files.arm64_golden_gate.sha256 <<<"$formula")"
  # GitHub's registry wants a token even for public files, and accepts this one.
  curl -fsSL -H "Authorization: Bearer QQ==" -o "$tmp/tailscale.tar.gz" "$url"
  shasum -a 256 -c - <<<"$sha  $tmp/tailscale.tar.gz" >/dev/null
  tar -xzf "$tmp/tailscale.tar.gz" -C "$tmp"

  sudo install -d /usr/local/bin
  sudo install -m 755 -o root -g wheel "$tmp/tailscale/$version/bin/tailscale" /usr/local/bin/tailscale
  if sudo launchctl print system/com.tailscale.tailscaled >/dev/null 2>&1; then
    sudo install -m 755 -o root -g wheel "$tmp/tailscale/$version/bin/tailscaled" /usr/local/bin/tailscaled
    # launchd does the restart, so it finishes even if this connection runs over Tailscale and drops.
    sudo launchctl kickstart -k system/com.tailscale.tailscaled
  else
    sudo "$tmp/tailscale/$version/bin/tailscaled" install-system-daemon
  fi
}

install_tailscale
if ! sudo /usr/local/bin/tailscale wait --timeout=30s >/dev/null 2>&1; then
  echo "Tailscale is not connected. If this is a new install, see docs/lgm4.md to join." >&2
fi
