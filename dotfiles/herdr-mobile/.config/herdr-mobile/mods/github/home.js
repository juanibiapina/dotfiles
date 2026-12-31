// The home space, where new sessions start, as desktop's ctrl-space I does on
// the Mac (mods/home): the dotfiles space, ~/workspace/juanibiapina/dotfiles,
// cloned there when missing. A space made here has only pi; the next
// `dev herdr session` on a Mac adds its nvim and deltoids tabs. Each machine
// has its own; the definition machine's is the default.
// The classic, mail, images and new-session mods link this file.

import { spaces, machines, exec, run } from "herdr";
import { startArgv } from "./routing.js";

const HOME_REPO = "juanibiapina/dotfiles";

export const homeMachine = () => machines().find((m) => m.definition)?.name ?? null;

// Names of the machines whose spaces and sessions the phone lists: connected,
// or connecting again (as after the phone slept). The app keeps an offline
// machine's last spaces and sessions; those stay hidden.
export const onlineMachines = () => new Set(machines().filter((m) => m.state === "connected" || m.state === "connecting").map((m) => m.name));
// dev factory pickup labels its terminals herdr.space=factory-<clone>.
export const isFactory = (s) => s.id.split("/").pop().startsWith("factory-");
export const isHome = (s) => (s.folder ?? "").replace(/\/+$/, "").endsWith(`/workspace/${HOME_REPO}`);
const homeSpace = (machine = homeMachine()) => spaces().find((s) => s.machine === machine && isHome(s)) ?? null;

// ~/workspace/<owner>/<name> on the machine, cloned with gh when missing.
export async function ensureClone(repo, machine) {
  const r = await exec("sh", ["-c", 'd="$HOME/workspace/$1"; [ -d "$d" ] || gh repo clone "$1" "$d" >&2 || exit 1; cd "$d" && pwd -P', "sh", repo], { on: machine });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `Could not clone ${repo} on ${machine}`);
  return r.stdout.trim();
}

// pi, after labelling its own terminal (`hc label`), like desktop's new-pi.
export const piArgv = (labels = [], text = null) => startArgv(["pi", ...(text ? [text] : [])], labels);

// Starts pi and shows it: in a new tab of the space, or without one in a new
// space in the folder. labels: key=value for its terminal; text: its first message.
export async function startIn({ space = null, machine, folder, labels = [], text = null, name = "pi" }) {
  const argv = piArgv(labels, text);
  const r = space
    ? await run("tab.new", { space, name, argv, ...(folder ? { folder } : {}) })
    : await run("space.new", { machine, folder, argv });
  await run("terminal.show", { terminal: r.terminal });
  return r.terminal;
}

// Starts pi in home on the machine, opening the space first when it isn't open, and shows it.
export async function startInHome({ machine = homeMachine(), ...options } = {}) {
  if (!machine) throw new Error("No definition machine");
  const open = homeSpace(machine);
  return startIn(open ? { ...options, space: open.id } : { ...options, machine, folder: await ensureClone(HOME_REPO, machine) });
}
