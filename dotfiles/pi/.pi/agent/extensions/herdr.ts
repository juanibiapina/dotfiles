import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Labels pi's Herdr terminal with these labels:
// - pi.session=<session file>, so Herdr's move mod can continue the
//   conversation in another folder (pi --fork), and viewers of session data
//   know which file to read with `dev pi entries`.
// - pi.data=<ms since epoch>-<n>, a new value each time an extension emits
//   "session-data" on pi.events after recording data in the session, so those
//   viewers read again. A plain counter would repeat a value after pi -c.
// - pi.unseen.<entry id>=1, when the event carries unseen: <entry id>, for an
//   entry no Herdr client has opened yet. It is set in the same hc call as
//   pi.data, so a viewer that reads the new entry sees the label too; the
//   viewer removes it when the entry is opened.
export default function (pi: ExtensionAPI) {
	const terminal = process.env.HC_TERMINAL_ID;
	if (!terminal) return;
	const label = (...values: string[]) =>
		pi.exec("hc", ["label", terminal, ...values], { timeout: 10_000 }).catch(() => {});

	pi.on("session_start", async (_event, ctx) => {
		await label(`pi.session=${ctx.sessionManager.getSessionFile() ?? ""}`);
	});

	let bumps = 0;
	pi.events.on("session-data", (event) => {
		const unseen = (event as { unseen?: unknown } | undefined)?.unseen;
		const values = [`pi.data=${Date.now()}-${++bumps}`];
		if (typeof unseen === "string" && unseen) values.push(`pi.unseen.${unseen}=1`);
		void label(...values);
	});
}
