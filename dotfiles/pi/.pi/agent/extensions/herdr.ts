import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Labels pi's Herdr terminal pi.session=<session file>, so Herdr's move mod
// can continue the conversation in another folder (pi --fork).
export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (_event, ctx) => {
		const terminal = process.env.HC_TERMINAL_ID;
		if (!terminal) return;
		const file = ctx.sessionManager.getSessionFile() ?? "";
		await pi.exec("hc", ["label", terminal, `pi.session=${file}`], { timeout: 10_000 }).catch(() => {});
	});
}
