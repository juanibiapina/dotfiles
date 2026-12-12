export const HOSTS = ["macm1", "mb5p", "mini", "hetzner"];
export const POLLS = 20;
const NEEDS_ANSWER = ["hc_missing", "incompatible", "login_needed", "auth_failed", "host_key"];

function failure(r) {
  try {
    return JSON.parse(r.stdout || r.stderr).error ?? { message: (r.stderr || r.stdout).trim() };
  } catch {
    return { message: (r.stderr || r.stdout || "it didn't answer").trim() };
  }
}

export function createMachines({ hc, exec }) {
  const busy = {};
  const error = {};
  const polls = {};
  let self = null;
  let added = null;

  const entry = (host) => added?.find((m) => m.name === host || m.target === host || m.host === host);

  async function refresh() {
    const r = await hc(["machine", "ls", "--json"]).catch(() => null);
    try {
      added = r?.code === 0 ? (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary) : [];
    } catch {
      added = [];
    }
  }

  return {
    async load() {
      const r = await exec("hostname", ["-s"]).catch(() => null);
      self = r?.stdout.trim() || "";
      await refresh();
    },

    loaded: () => added !== null,

    hosts() {
      if (added === null) return [];
      const mine = HOSTS.filter((h) => h !== self);
      const names = new Set(mine.map((h) => entry(h)?.name));
      return [...mine, ...added.map((m) => m.name).filter((n) => !names.has(n))];
    },

    row(host) {
      const m = entry(host);
      const [label, tone] = busy[host] ? [busy[host], "busy"]
        : !m ? ["off", "off"]
        : m.state === "connected" ? ["on", "on"]
        : [[m.state?.replace(/_/g, " "), m.why].filter(Boolean).join(": "), "problem"];
      return { host, label, tone, error: error[host] ?? null };
    },

    toggle(host) {
      if (!host || busy[host]) return Promise.resolve();
      const m = entry(host);
      busy[host] = m ? "disconnecting…" : "connecting…";
      delete error[host];
      return (async () => {
        const args = m ? ["machine", "rm", m.name, "--json"] : ["machine", "add", host, "--json"];
        const r = await hc(args).catch((e) => ({ code: 1, stdout: "", stderr: String(e) }));
        if (r.code !== 0) {
          const why = failure(r);
          error[host] = !m && (NEEDS_ANSWER.includes(why.kind) || /password|passphrase|host key|permission denied|login/i.test(why.message ?? ""))
            ? `Needs an answer: run \`hc machine add ${host}\` in a terminal.`
            : [why.message || "it didn't work", why.hint].filter(Boolean).join(" ");
        }
        await refresh();
        delete busy[host];
        if (!m && r.code === 0 && entry(host)?.state === "connecting") polls[host] = POLLS;
      })();
    },

    polling: () => Object.keys(polls).length > 0,

    async poll() {
      await refresh();
      for (const h of Object.keys(polls)) {
        polls[h] -= 1;
        if (entry(h)?.state !== "connecting" || polls[h] <= 0) delete polls[h];
      }
    },
  };
}
