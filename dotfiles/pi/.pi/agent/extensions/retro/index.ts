import { parseSkillBlock, type ExtensionAPI, type ExtensionContext, type SessionEntry } from "@earendil-works/pi-coding-agent";
import { judge, TAGS, type Tag, type Turn } from "./judge.ts";

const textOf = (content: unknown): string =>
	typeof content === "string"
		? content
		: Array.isArray(content)
			? content
					.filter((part) => part?.type === "text")
					.map((part) => part.text)
					.join("\n")
			: "";

function skillsReadBy(content: unknown): string[] {
	if (!Array.isArray(content)) return [];
	const names: string[] = [];
	for (const part of content) {
		if (part?.type !== "toolCall") continue;
		const file = String(part.arguments?.path ?? "");
		const read = file.match(/([^/]+)\/SKILL\.md$/);
		if (read) names.push(read[1]);
		for (const match of String(part.arguments?.code ?? "").matchAll(/skills\/([\w-]+)\/SKILL\.md/g)) names.push(match[1]);
	}
	return names;
}

function turnOf(branch: SessionEntry[], userMessage: string): Turn | undefined {
	let earlierRequest: string | undefined;
	let agentReply: string | undefined;
	let skills: string[] = [];
	for (const entry of branch) {
		if (entry.type !== "message") continue;
		const message = entry.message as { role: string; content: unknown };
		if (message.role === "assistant") {
			const text = textOf(message.content);
			if (text.trim()) agentReply = text;
			skills.push(...skillsReadBy(message.content));
		} else if (message.role === "user") {
			const text = textOf(message.content);
			if (!text.trim()) continue;
			const skill = parseSkillBlock(text);
			if (skill && !skill.userMessage) {
				skills.push(skill.name);
				continue;
			}
			earlierRequest = skill?.userMessage ?? text;
			agentReply = undefined;
			skills = skill ? [skill.name] : [];
		}
	}
	if (earlierRequest === undefined || agentReply === undefined) return undefined;
	return { earlierRequest, agentReply, skillsLoaded: [...new Set(skills)], userMessage };
}

const isHuman = (text: string) => text.trim() !== "" && !text.startsWith("<hc from=");

const isJudged = (text: string) => isHuman(text) && !/^\/skill:\S+\s*$/.test(text);

function isSentAs(input: string, text: string): boolean {
	if (text === input) return true;
	const skill = parseSkillBlock(text);
	return skill?.userMessage !== undefined && input.replace(/^\/skill:\S+\s*/, "").trim() === skill.userMessage;
}

const labelOf = (tags: Tag[]) => TAGS.filter((tag) => tags.includes(tag)).join(",");

function latestTags(branch: SessionEntry[]): Tag[] {
	let tags: Tag[] = [];
	for (const entry of branch) {
		if (entry.type === "message" && entry.message.role === "user" && isHuman(textOf(entry.message.content))) tags = [];
		else if (entry.type === "custom" && entry.customType === "retro") tags = (entry.data as { tags?: Tag[] } | undefined)?.tags ?? [];
	}
	return tags;
}

export default function (pi: ExtensionAPI) {
	let generation = 0;
	let warned = false;
	let labelling = Promise.resolve();
	let pending: string[] = [];
	let sent = 0;
	let shown: string | undefined;

	const label = (tags: Tag[]) => {
		const terminal = process.env.HC_TERMINAL_ID;
		const value = labelOf(tags);
		if (!terminal || value === shown) return;
		shown = value;
		labelling = labelling
			.then(() => pi.exec("hc", ["label", terminal, `pi.retro=${value}`], { timeout: 10_000 }))
			.then(
				() => {},
				() => {},
			);
		return labelling;
	};

	const warn = (ctx: ExtensionContext, message: string) => {
		if (warned) return;
		warned = true;
		ctx.ui.notify(`retro: ${message}`, "warning");
	};

	pi.on("session_start", async (_event, ctx) => {
		warned = false;
		await label(latestTags(ctx.sessionManager.getBranch()));
	});
	pi.on("session_tree", async (_event, ctx) => label(latestTags(ctx.sessionManager.getBranch())));
	pi.on("session_shutdown", async () => {
		generation++;
		pending = [];
	});

	pi.on("input", (event) => {
		if (event.source !== "extension" && isJudged(event.text)) pending.push(event.text);
		return { action: "continue" };
	});

	pi.on("message_end", (event, ctx) => {
		if (event.message.role !== "user") return;
		const text = textOf(event.message.content);
		if (!isHuman(text)) return;
		const message = ++sent;
		label([]);
		if (!pending.length) return;
		const at = pending.findIndex((input) => isSentAs(input, text));
		if (at < 0) return;
		const input = pending[at];
		pending = pending.slice(at + 1);
		const turn = turnOf(ctx.sessionManager.getBranch(), input);
		if (!turn) return;
		const apiKey = process.env.TYPESAFE_API_KEY;
		if (!apiKey) {
			warn(ctx, "TYPESAFE_API_KEY is not set, messages are not judged");
			return;
		}
		const started = generation;
		judge(turn, apiKey).then(
			async (judgment) => {
				if (generation !== started) return;
				pi.appendEntry("retro", { ...judgment, text: turn.userMessage });
				if (sent === message) await label(judgment.tags);
			},
			(error) => {
				if (generation === started) warn(ctx, `Jev failed: ${error instanceof Error ? error.message : error}`);
			},
		);
	});
}
