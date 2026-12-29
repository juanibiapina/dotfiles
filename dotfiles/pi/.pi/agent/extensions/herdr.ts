import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import type { ExtensionAPI, SessionEntry } from "@earendil-works/pi-coding-agent";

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
// /spinoff <prompt> starts a fork of the session in a new tab of the same
// space, through an hc terminal labelled with that space and a new tab id,
// and records it as a "spinoff" custom message in the session that ran it.
// The fork records a "spinoff-origin" message naming the session it came from.
// /subsession <prompt> does the same, but the fork's terminal is a child of
// this one without a tab, so it shows as a sub-session and ends with this one.
// /return [message] in either fork sends its last reply to the session it came
// from, which starts a turn there, and quits the fork.
export default function (pi: ExtensionAPI) {
	registerSpinoff(pi);
	registerReturn(pi);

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

type SpinoffData = {
	prompt: string;
	// Session id of the fork, absent when nothing was forked.
	session?: string;
};

type SpinoffOriginData = {
	// File of the session that ran /spinoff, absent when it had none.
	parent?: string;
};

function spinoffOrigin(parent?: string): string {
	const origin = parent ? `session ${parent}` : "another session, which has no saved file,";
	return `This session was spun off from ${origin} to work on the task in the latest user message. Call set_session_name in your first tool batch with a 2-5 word title for that task.`;
}

// Registered outside Herdr too, so the commands there show a notice instead of
// reaching the model as a message.
function registerSpinoff(pi: ExtensionAPI) {
	pi.registerFlag("spinoff", {
		description: "Started by /spinoff or /subsession: record the parent session and name the session for its new task",
		type: "boolean",
		default: false,
	});

	// The fork starts from a copy of the parent's file, which usually already
	// holds the spinoff message; in the fork it would claim its own task was
	// handed off.
	pi.on("context", (event, ctx) => {
		const own = ctx.sessionManager.getSessionId();
		const messages = event.messages.filter(
			(m) => !(m.role === "custom" && m.customType === "spinoff" && (m.details as SpinoffData | undefined)?.session === own),
		);
		if (messages.length !== event.messages.length) return { messages };
	});

	// Only the process a command below started has reason "startup" with the flag;
	// resuming the fork later starts pi without --spinoff.
	pi.on("session_start", (event, ctx) => {
		if (event.reason !== "startup" || !pi.getFlag("spinoff")) return;
		// pi --fork records the source file here; a plain pi leaves it unset.
		const parent = ctx.sessionManager.getHeader()?.parentSession || undefined;
		pi.sendMessage<SpinoffOriginData>({
			customType: "spinoff-origin",
			content: spinoffOrigin(parent),
			display: true,
			details: { parent },
		});
	});

	registerForkCommand(pi, "spinoff", "Start a fork of this session in a new Herdr tab", async () => {
		const space = await herdrSpace(pi);
		return space && [
			"--no-parent",
			"--label", `herdr.space=${space}`,
			"--label", `herdr.tab=tb${randomBytes(16).toString("hex")}`,
		];
	});

	// Without --no-notify, hc would type the fork's news into this session and
	// start turns in it.
	registerForkCommand(pi, "subsession", "Start a fork of this session as its sub-session in Herdr", async () => {
		const terminal = process.env.HC_TERMINAL_ID;
		return terminal && ["--parent", terminal, "--no-notify"];
	});
}

// A command that starts a fork of the session on a prompt. placement gives the
// hc run options that decide where Herdr shows the fork, or nothing outside Herdr.
function registerForkCommand(
	pi: ExtensionAPI,
	name: string,
	description: string,
	placement: () => Promise<string[] | "" | undefined>,
) {
	pi.registerCommand(name, {
		description: `${description} (usage: /${name} <prompt>)`,
		handler: async (args, ctx) => {
			const prompt = args.trim();
			if (!prompt) {
				ctx.ui.notify(`Usage: /${name} <prompt>`, "error");
				return;
			}
			const place = await placement();
			if (!place) {
				ctx.ui.notify(`/${name} needs a pi running in Herdr`, "error");
				return;
			}
			const file = ctx.sessionManager.getSessionFile();
			// Without --fork, pi warns about an unknown --session-id before its TUI starts.
			const session = file && existsSync(file) ? randomUUID() : undefined;
			const fork = session ? ["--fork", file!, "--session-id", session] : [];
			const result = await pi.exec(
				"hc",
				[
					"run", "--bg", "--keep", "--cwd", ctx.cwd, ...place,
					"--", "login-exec", process.env.CODING_AGENT || "pi", ...fork,
					// pi reads `--spinoff <word>` as the flag's value and drops it,
					// so `--` must come between the flag and the prompt.
					"--spinoff", "--", prompt,
				],
				{ timeout: 10_000 },
			);
			if (result.code !== 0) {
				ctx.ui.notify(`/${name} failed: ${result.stderr.trim() || `hc exited ${result.code}`}`, "error");
				return;
			}
			pi.sendMessage<SpinoffData>(
				{
					customType: "spinoff",
					content: `Spun off this task to ${session ? `forked session ${session}` : "a new session"}:\n\n${prompt}`,
					display: true,
					details: { prompt, session },
				},
				{ triggerTurn: false },
			);
		},
	});
}

function registerReturn(pi: ExtensionAPI) {
	pi.registerCommand("return", {
		description: "Send this fork's last reply to the session it came from and quit (usage: /return [message])",
		handler: async (args, ctx) => {
			const fail = (reason: string) => ctx.ui.notify(`/return: ${reason}`, "error");
			if (!ctx.isIdle()) return fail("this session is still working");

			const branch = ctx.sessionManager.getBranch();
			// A fork of a fork also holds its parent's origin, so the last one is its own.
			const start = branch.findLastIndex((e) => e.type === "custom_message" && e.customType === "spinoff-origin");
			const origin = branch[start];
			if (origin?.type !== "custom_message") return fail("this session was not started by /spinoff or /subsession");
			const parent = (origin.details as SpinoffOriginData | undefined)?.parent;
			if (!parent) return fail("the session this one came from has no saved file");

			const terminal = await sessionTerminal(pi, parent);
			if (!terminal) return fail("the session this one came from is not running");

			const message = returnMessage(args.trim(), lastReply(branch.slice(start + 1)), ctx.sessionManager.getSessionFile());
			// hc holds the message while the parent has an unfinished draft, 60 seconds by default.
			const sent = await pi.exec("hc", ["send", terminal, message], { timeout: 90_000 });
			if (sent.code !== 0) return fail(sent.stderr.trim() || `hc exited ${sent.code}`);

			// Fails where no Herdr window runs, such as on a remote machine.
			await pi
				.exec("herdr-app", ["do", "agent.focus", JSON.stringify({ terminal })], { timeout: 5_000 })
				.catch(() => {});
			ctx.shutdown();
		},
	});
}

function returnMessage(message: string, reply: string | undefined, file: string | undefined): string {
	const parts = [`The session you spun off has concluded${file ? ` (${file})` : ""}.`];
	if (message) parts.push(`Message from the user:\n\n${message}`);
	if (reply) parts.push(`Its last reply:\n\n${reply}`);
	return parts.join("\n\n");
}

function lastReply(entries: SessionEntry[]): string | undefined {
	for (const entry of entries.toReversed()) {
		if (entry.type !== "message" || entry.message.role !== "assistant") continue;
		const text = entry.message.content
			.flatMap((part) => (part.type === "text" ? [part.text] : []))
			.join("\n\n")
			.trim();
		if (text) return text;
	}
}

// The terminal running a session, by the label set at its start.
async function sessionTerminal(pi: ExtensionAPI, file: string): Promise<string | undefined> {
	const result = await pi.exec("hc", ["ls", "--label", `pi.session=${file}`, "--json"], { timeout: 10_000 });
	if (result.code !== 0) return;
	try {
		return JSON.parse(result.stdout).terminals[0]?.address;
	} catch {
		return;
	}
}

// The space of the nearest terminal up the parent chain that has one: a
// sub-agent pi lives in its parent's tab and has no herdr.space of its own.
async function herdrSpace(pi: ExtensionAPI): Promise<string | undefined> {
	let address: string | null | undefined = process.env.HC_TERMINAL_ID;
	while (address) {
		const result = await pi.exec("hc", ["get", address, "--json"], { timeout: 10_000 }).catch(() => undefined);
		if (!result || result.code !== 0) return;
		let info: { parent?: string | null; labels?: Record<string, string> };
		try {
			info = JSON.parse(result.stdout);
		} catch {
			return;
		}
		const space = info.labels?.["herdr.space"];
		if (space) return space;
		address = info.parent;
	}
}
