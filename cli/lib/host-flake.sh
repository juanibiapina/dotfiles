# Clones the repository that builds a host, moves it to the latest dotfiles, and prints the clone's path.
host_flake() {
  local dir
  dir="$(mktemp -d)"
  git clone -q "git@github.com:juanibiapina/$1.git" "$dir"
  nix flake update dotfiles --flake "$dir" >&2
  if ! git -C "$dir" diff --quiet; then
    git -C "$dir" commit -qam "Update dotfiles" >&2
    git -C "$dir" push -q >&2
  fi
  echo "$dir"
}
