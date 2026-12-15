import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Labels pi's Herdr terminal with two labels:
// - pi.session=<session file>, so Herdr's move mod can continue the
//   conversation in another folder (pi --fork), and viewers of session data
//   know which file to read with `dev pi entries`.
// - pi.data=<ms since epoch>-<n>, a new value each time an extension emits
//   "session-data" on pi.events after recording data in the session, so those
//   viewers read again. A plain counter would repeat a value after pi -c.
export default function (pi: ExtensionAPI) {
	const terminal = process.env.HC_TERMINAL_ID;
	if (!terminal) return;
	const label = (value: string) =>
		pi.exec("hc", ["label", terminal, value], { timeout: 10_000 }).catch(() => {});

	pi.on("session_start", async (_event, ctx) => {
		await label(`pi.session=${ctx.sessionManager.getSessionFile() ?? ""}`);
	});

	let bumps = 0;
	pi.events.on("session-data", () => {
		void label(`pi.data=${Date.now()}-${++bumps}`);
	});
}
