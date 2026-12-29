// The first page of each letter, as Drive draws it, kept in the app home, the
// only place image() reads.

import { exec, appHome } from "herdr";

const DIR = "data/letters";

// Resolves with { path, width, height }. Drive's links expire, so a copy that
// is there is used without asking for it again. sips makes a PNG of whatever
// Drive sends and prints its size.
export async function loadPreview({ id, thumbnailLink }) {
  const path = `${DIR}/${id}.png`;
  const r = await exec("sh", ["-c", `set -e
    if [ ! -s "$1" ]; then
      [ -n "$2" ] || { echo "Drive has no preview of this file yet" >&2; exit 1; }
      mkdir -p "\${1%/*}"
      tmp=$(mktemp "$1.XXXXXX")
      trap 'rm -f "$tmp"' EXIT
      curl -fsSL -m 25 -o "$tmp" "$2"
      sips -s format png "$tmp" --out "$tmp" >/dev/null
      mv "$tmp" "$1"
    fi
    sips -g pixelWidth -g pixelHeight "$1"`, "sh", `${appHome()}/${path}`, (thumbnailLink ?? "").replace(/=s\d+$/, "=s1600")]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || "Couldn't load the preview");
  const size = (name) => Number(r.stdout.match(new RegExp(name + ": (\\d+)"))?.[1]);
  return { path, width: size("pixelWidth"), height: size("pixelHeight") };
}

// Deletes the copies of letters that no longer wait.
export function prunePreviews(ids) {
  return exec("sh", ["-c", `cd "$1" 2>/dev/null || exit 0
    shift
    for file in *.png; do
      case " $* " in *" \${file%.png} "*) ;; *) rm -f "$file" ;; esac
    done`, "sh", `${appHome()}/${DIR}`, ...ids]);
}
