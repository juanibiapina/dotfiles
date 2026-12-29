// The scanned letters in Juan's Google Drive, through gog on this Mac. A file
// directly in the Letters folder waits for him; a reviewed one is in its Done
// folder. gog finds its account and keyring only through GOG_* variables that
// ~/.zshenv exports and Herdr's exec doesn't pass, so it runs under zsh.
//
// exec comes from the caller, since node --test can't load "herdr".
// scripts/link-dotfiles.bash copies this file into the notices mod.

const WAITING = "1GikiIkTplb2Zbqbmu2FB340rQ9WsVv5f";
const DONE = "1lbbTnfS8MMFqbz-crX9eYQIfW--cawT6";
const LIST_MAX = 100;

export function createLetters(exec) {
  async function gog(args) {
    const r = await exec("zsh", ["-c", 'exec gog "$@"', "zsh", ...args, "--json"], { timeout: 60_000 });
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").slice(-3).join("\n") || "gog drive failed");
    return JSON.parse(r.stdout);
  }

  // A letter's moves run in order, so an undo can't overtake the move it takes
  // back. Different letters don't wait for each other: closing the dialog drops
  // a move that hasn't started, but one that has started finishes.
  const moves = new Map();
  const move = (id, folder) => {
    const next = (moves.get(id) ?? Promise.resolve()).then(() => gog(["drive", "move", id, "--parent", folder]));
    moves.set(id, next.catch(() => {}));
    return next;
  };

  return {
    // The waiting letters, newest first; more when Drive holds others.
    async list() {
      const r = await gog(["drive", "ls", "--parent", WAITING, "--max", String(LIST_MAX), "--sort", "createdTime",
        "--query", "mimeType != 'application/vnd.google-apps.folder'",
        "--fields", "files(id,name,createdTime,thumbnailLink,webViewLink),nextPageToken"]);
      return { files: r.files ?? [], more: Boolean(r.has_more) };
    },
    toDone: (id) => move(id, DONE),
    toWaiting: (id) => move(id, WAITING),
  };
}
