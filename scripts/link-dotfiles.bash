#!/usr/bin/env bash

# Directory where dotfiles are stored
prefix="dotfiles"

# A Herdr mod can only import files inside its own folder, so other mods get a
# copy of the inbox's shared files instead of a link to them. Copy before
# linking, so Stow links the copies in mods it doesn't fold.
echo "Copying shared Herdr mod files"
herdr_mods="dotfiles/herdr-app/.config/herdr-app/mods"
for mod in mail switch linear zero letters; do
  cp "$herdr_mods/inbox/session-picker.js" "$herdr_mods/$mod/session-picker.js"
done
for mod in mail linear zero letters slack images; do
  cp "$herdr_mods/inbox/help.js" "$herdr_mods/$mod/help.js"
done
cp "$herdr_mods/slack/slack.js" "$herdr_mods/slack/slack-cache.js" "$herdr_mods/images/session-data.js" "$herdr_mods/letters/letters.js" "$herdr_mods/notices/"

echo "Linking dotfiles"
for path in $prefix/*; do
  # Name of current package (first level directory inside prefix)
  name=${path##*/}

  # Skip if .skipstow exists
  if [ -f "$path/.skipstow" ]; then
    continue
  fi

  # ~/Library only exists on macOS
  if [ -d "$path/Library" ] && [ "$(uname)" != Darwin ]; then
    continue
  fi

  # Directories marked with .stow-fold are linked whole: Herdr only imports a
  # mod's sibling files when the mod folder itself resolves to the repository
  fold_dirs=$(find "$path" -name .stow-fold -exec dirname {} \;)

  # Stow only folds a folder that doesn't exist yet, so remove one left from
  # linking file by file when it holds nothing but links and generated types
  for dir in $fold_dirs; do
    target="$HOME/${dir#"$prefix/$name/"}"
    if [ -d "$target" ] && [ ! -L "$target" ]; then
      if [ -z "$(find "$target" -mindepth 1 ! -type l ! -name gpui-kit.d.ts ! -name jsconfig.json)" ]; then
        rm -r "$target"
      else
        echo "Not folding $target: it holds files that aren't links"
      fi
    fi
  done

  # Loop through all config files recursively (skip node_modules)
  while IFS= read -r file; do
    # Remove `prefix/name` to get the final relative path of the config file or directory
    file="${file#"$prefix/$name/"}"

    # The first entry is always `prefix/name/` which gets reduced to nothing
    if [ -z "$file" ]; then
      continue
    fi

    # Process file
    source_path="$prefix/$name/$file"
    destination_path="$HOME/$file"
    folded=false
    for dir in $fold_dirs; do
      case "$source_path" in "$dir" | "$dir"/*) folded=true ;; esac
    done
    if [ -d "$source_path" ] && [ "$folded" = false ]; then
      # In case it's a directory, create it, otherwise stow will link the
      # directory instead of the file, causing later added files to be tracked
      # by git
      mkdir -p "$destination_path"
    fi
  done < <(find "$path/" -not -path "*/node_modules/*" -not -name "node_modules")

  # Install dotfiles with stow
  # herdr-app check writes gpui-kit.d.ts and jsconfig.json into the mod folder
  # it checks, and Herdr writes its own into ~/.config, so Stow would conflict
  stow --ignore='node_modules' --ignore='gpui-kit\.d\.ts' --ignore='jsconfig\.json' -t "${HOME}" -d "$prefix" "$name"
done


echo "Copying Herdr icons"
mkdir -p "$HOME/.config/herdr-app/icons-juan"
cp assets/herdr-icons/*.svg "$HOME/.config/herdr-app/icons-juan/"

# node_modules directories for pi extensions have to be manually symlinked for now
