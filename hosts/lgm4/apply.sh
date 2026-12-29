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

# Syncthing runs as Maria, since the Shared folder is in her home. Its settings and keys are outside of it,
# so that support can manage them.
syncthing_home=/usr/local/var/syncthing
syncthing_plist=/Library/LaunchAgents/net.syncthing.syncthing.plist
mini_id=GH5VODQ-6LTTY7O-NEJQNYG-DTQE3L5-SL7L66X-Z6LIRPQ-QBBU44N-62BDBQU

install_syncthing() {
  local owner service release version asset name
  owner="$(stat -f %Su /dev/console)"
  if [ "$owner" = root ] || [ "$owner" = support ]; then
    echo "Skipping Syncthing: Maria has to be logged in" >&2
    return 1
  fi
  service="gui/$(id -u "$owner")/net.syncthing.syncthing"

  release="$(curl -fsSL https://api.github.com/repos/syncthing/syncthing/releases/latest)"
  version="$(jq -r .tag_name <<<"$release")"
  if [ "$(/usr/local/bin/syncthing --version 2>/dev/null | cut -d' ' -f2)" = "$version" ]; then
    echo "Syncthing $version is up to date"
  else
    echo "Installing Syncthing $version"
    name="syncthing-macos-arm64-$version"
    asset="$(jq --arg name "$name.zip" '.assets[] | select(.name == $name)' <<<"$release")"
    curl -fsSL -o "$tmp/syncthing.zip" "$(jq -r .browser_download_url <<<"$asset")"
    shasum -a 256 -c - <<<"$(jq -r '.digest | ltrimstr("sha256:")' <<<"$asset")  $tmp/syncthing.zip" >/dev/null
    unzip -q "$tmp/syncthing.zip" -d "$tmp"
    sudo install -m 755 -o root -g wheel "$tmp/$name/syncthing" /usr/local/bin/syncthing
    if sudo launchctl print "$service" >/dev/null 2>&1; then sudo launchctl kickstart -k "$service"; fi
  fi

  if ! sudo test -e "$syncthing_home/config.xml"; then
    # Syncthing would send whatever is already in the folder to the other machines.
    if sudo test -e "/Users/$owner/Shared"; then
      echo "Maria already has a folder called Shared. Ask her to rename it first." >&2
      return 1
    fi
    sudo install -d -m 700 "$syncthing_home"
    sudo /usr/local/bin/syncthing generate --home="$syncthing_home" --no-port-probing >/dev/null
    sudo chown -R "$owner:staff" "$syncthing_home"
  fi

  cat >"$tmp/syncthing.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>net.syncthing.syncthing</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/local/bin/syncthing</string>
    <string>serve</string>
    <string>--no-browser</string>
    <string>--no-upgrade</string>
    <string>--home=$syncthing_home</string>
    <string>--log-file=$syncthing_home/syncthing.log</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/dev/null</string>
</dict>
</plist>
EOF
  if ! cmp -s "$tmp/syncthing.plist" "$syncthing_plist"; then
    sudo launchctl bootout "$service" 2>/dev/null || true
    sudo install -m 644 -o root -g wheel "$tmp/syncthing.plist" "$syncthing_plist"
  fi
  if ! sudo launchctl print "$service" >/dev/null 2>&1; then
    sudo launchctl bootstrap "${service%/*}" "$syncthing_plist"
  fi

  configure_syncthing
}

configure_syncthing() {
  local key
  key="$(sudo sed -n 's/.*<apikey>\(.*\)<\/apikey>.*/\1/p' "$syncthing_home/config.xml")"
  api() {
    curl -fsS --retry 10 --retry-connrefused --retry-delay 1 -H @- -X "$1" "http://127.0.0.1:8384/rest/$2" \
      ${3:+-d "$3"} <<<"X-API-Key: $key"
  }

  # It only talks to mini, over Tailscale. Looking for devices on the local network would make macOS ask Maria.
  api PATCH config/options '{
    "localAnnounceEnabled": false, "globalAnnounceEnabled": false, "relaysEnabled": false, "natEnabled": false,
    "crashReportingEnabled": false, "urAccepted": -1, "startBrowser": false
  }'
  api PUT "config/devices/$mini_id" '{
    "deviceID": "'"$mini_id"'", "name": "mini", "addresses": ["tcp://100.125.122.18:22000"]
  }'
  api PUT config/folders/shared '{
    "id": "shared", "label": "Shared", "path": "~/Shared", "devices": [{"deviceID": "'"$mini_id"'"}]
  }'
  echo "Syncthing device ID: $(api GET system/status | jq -r .myID)"
}

install_tailscale
if ! sudo /usr/local/bin/tailscale wait --timeout=30s >/dev/null 2>&1; then
  echo "Tailscale is not connected. If this is a new install, see docs/lgm4.md to join." >&2
fi
install_syncthing
