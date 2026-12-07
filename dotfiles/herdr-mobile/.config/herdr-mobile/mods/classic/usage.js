// Claude and Codex plan usage for the Spaces screen. `dev herdr usage` asks
// both on the definition machine with pi's tokens; Claude's answer is read
// as desktop's workbench reads them (claude-usage.js links its usage.js).
// Anthropic rate limits the endpoint and desktop asks it too, so a check
// waits 5 minutes after the last attempt and doubles that after a failure,
// up to 30 minutes, or longer when a 429's Retry-After says so. A 429 keeps
// the last windows without a failure: the row turns stale after 30 minutes.
// When the machine connects again, as when the phone comes back from the
// background, a check runs at once unless every plan answered in the last
// 5 minutes: the check that ran on the dead line has failed by then.
// The state lives in shared("usage"), kept across restarts.

import { exec } from "herdr";
import { claudeWindows, codexWindows } from "./claude-usage.js";

export const USAGE_KEY = "usage";
const EVERY = 5 * 60_000;
const MAX_WAIT = 30 * 60_000;
const STALE = 30 * 60_000;

export const usageDue = (state, now) => state?.attemptAt == null || now - state.attemptAt >= (state.waitMs ?? EVERY);

// Every plan answered within the last 5 minutes.
export const usageFresh = (state, now) => PLANS.every(([key]) => now - (state?.[key]?.fetchedAt ?? 0) < EVERY);

const PLANS = [["claude", "Claude", claudeWindows], ["codex", "Codex", codexWindows]];

// One attempt on the machine. Resolves to the next state; never rejects.
// A plan that fails keeps its last windows and records why.
export async function fetchUsage(state, machine, now) {
  const attemptAt = state?.attemptAt ?? now;
  let answers = null;
  try {
    const r = await exec("dev", ["herdr", "usage"], { on: machine });
    if (r.code === 0) answers = JSON.parse(r.stdout);
  } catch {}
  const next = { ...state, attemptAt };
  let failed = !answers;
  let retryMs = 0;
  for (const [key, , parse] of PLANS) {
    const a = answers?.[key];
    if (a?.status === 200 && a.body) {
      next[key] = { windows: parse(a.body), fetchedAt: now, failure: null };
    } else if (a?.status === 429) {
      failed = true;
      retryMs = Math.max(retryMs, (a.retry_after ?? 0) * 1000);
      next[key] = { ...state?.[key], failure: null };
    } else {
      failed = true;
      const failure = a?.status === -1 || a?.status === 401 ? "sign in again" : "refresh failed";
      next[key] = { ...state?.[key], failure };
    }
  }
  next.waitMs = Math.max(retryMs, failed ? Math.min(MAX_WAIT, 2 * (state?.waitMs ?? EVERY)) : EVERY);
  return next;
}

// What the screen draws: a row per plan with windows, or with a failure.
export function usageRows(state, now) {
  return PLANS.flatMap(([key, name]) => {
    const p = state?.[key];
    if (!p?.windows?.length && !p?.failure) return [];
    return [{ key, name, windows: p.windows ?? [], failure: p.failure ?? null, stale: now - (p.fetchedAt ?? 0) > STALE }];
  });
}
