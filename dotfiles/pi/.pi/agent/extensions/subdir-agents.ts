import { isReadToolResult, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const LOADED_ENTRY_TYPE = "subdir-agents-loaded";
const INSTRUCTIONS_MESSAGE_TYPE = "subdir-agents-instructions";
const AGENTS_FILE = "AGENTS.md";

async function canonicalPath(path: string): Promise<string> {
	try {
		return await realpath(path);
	} catch {
		return resolve(path);
	}
}

async function findAgentsFiles(target: string, skipDirectories: Set<string>): Promise<string[]> {
	const files: string[] = [];
	for (let directory = dirname(target); ; directory = dirname(directory)) {
		if (!skipDirectories.has(directory)) {
			const agentsPath = join(directory, AGENTS_FILE);
			try {
				if ((await stat(agentsPath)).isFile()) files.push(agentsPath);
			} catch {
				// Missing, unreadable, and non-file instruction paths do not affect the Read result.
			}
		}
		if (dirname(directory) === directory) break;
	}
	return files.reverse();
}

function expandHome(path: string): string {
	if (path === "~") return homedir();
	if (path.startsWith("~/")) return join(homedir(), path.slice(2));
	return path;
}

function restoredPaths(entries: unknown[]): Set<string> {
	const paths = new Set<string>();
	for (const entry of entries) {
		if (!entry || typeof entry !== "object") continue;
		const value = entry as { type?: unknown; customType?: unknown; data?: unknown };
		if (value.type === "custom" && value.customType === LOADED_ENTRY_TYPE && typeof value.data === "string") {
			paths.add(value.data);
		}
	}
	return paths;
}

export default function (pi: ExtensionAPI) {
	let loaded = new Set<string>();
	let contextDirectories = new Set<string>();
	const loading = new Set<string>();

	pi.registerMessageRenderer(INSTRUCTIONS_MESSAGE_TYPE, (message, { expanded, outputPad }, theme) => {
		if (expanded) {
			const text =
				typeof message.content === "string"
					? message.content
					: message.content.map((part) => (part.type === "text" ? part.text : "")).join("");
			return new Text(text, outputPad, 0);
		}
		const details = message.details as { path?: string } | undefined;
		return new Text(theme.fg("dim", `Loaded instructions from ${details?.path ?? AGENTS_FILE}`), outputPad, 0);
	});

	pi.on("session_start", async (_event, ctx) => {
		loaded = restoredPaths(ctx.sessionManager.getEntries());
		loading.clear();
	});

	pi.on("before_agent_start", async (event) => {
		const directories = await Promise.all(event.systemPromptOptions.contextFiles.map((file) => canonicalPath(dirname(file.path))));
		contextDirectories = new Set(directories);
	});

	function markLoaded(path: string) {
		loaded.add(path);
		try {
			pi.appendEntry(LOADED_ENTRY_TYPE, path);
		} catch {
			// The current extension instance remains deduplicated if persistence fails.
		}
	}

	pi.on("tool_result", async (event, ctx) => {
		if (!isReadToolResult(event) || event.isError || typeof event.input.path !== "string") return;

		const target = await canonicalPath(resolve(ctx.cwd, expandHome(event.input.path)));
		if (basename(target) === AGENTS_FILE) {
			if (event.input.offset === undefined && event.input.limit === undefined && !loaded.has(target)) markLoaded(target);
			return;
		}

		const agentsFiles = await findAgentsFiles(target, contextDirectories);

		for (const agentsPath of agentsFiles) {
			const canonicalAgentsPath = await canonicalPath(agentsPath);
			if (loaded.has(canonicalAgentsPath) || loading.has(canonicalAgentsPath)) continue;
			loading.add(canonicalAgentsPath);

			try {
				const instructions = await readFile(agentsPath, "utf8");
				pi.sendMessage(
					{
						customType: INSTRUCTIONS_MESSAGE_TYPE,
						content: `Instructions from ${agentsPath} apply to files under ${dirname(agentsPath)}:\n\n<project_instructions path="${agentsPath}">\n${instructions}\n</project_instructions>`,
						display: true,
						details: { path: agentsPath },
					},
					{ triggerTurn: false },
				);
				markLoaded(canonicalAgentsPath);
			} catch {
				if (ctx.mode === "tui") ctx.ui.notify(`Could not read nested instructions: ${agentsPath}`, "warning");
			} finally {
				loading.delete(canonicalAgentsPath);
			}
		}
	});
}
