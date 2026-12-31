// Finding and filtering the projects in a machine's ~/workspace. The phone's
// new-session mod links this file, so it must import nothing.

// fzf-style subsequence match: null if no match, else a score (higher is better).
export function score(text, query) {
  if (!query) return 0;
  const t = text.toLowerCase();
  const q = query.toLowerCase().replace(/\s+/g, "");
  let at = 0, s = 0, run = 0;
  for (const ch of q) {
    const i = t.indexOf(ch, at);
    if (i < 0) return null;
    run = i === at ? run + 1 : 0;
    const boundary = i === 0 || "/-_. ".includes(t[i - 1]);
    s += 1 + run * 2 + (boundary ? 3 : 0) - Math.min(i - at, 5) * 0.2;
    at = i + 1;
  }
  return s - t.length * 0.01;
}

// Prints ~/workspace's path, then each <owner>/<repo> folder in it.
export const LIST_ARGV = ["sh", ["-c", 'cd && root="$PWD/workspace" && printf "%s\\n" "$root" && for d in "$root"/*/*; do [ -d "$d" ] && printf "%s\\n" "${d#$root/}"; done']];

export function parseList(stdout) {
  const [root, ...projects] = stdout.split("\n").filter(Boolean);
  return { root, projects };
}
