import { createReadToolDefinition, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

type Pending = { toolName: string; done: Promise<void>; finish: () => void };

export default function (pi: ExtensionAPI) {
	const pending = new Map<string, Pending>();
	const definition = createReadToolDefinition(process.cwd());

	pi.on("turn_start", async () => {
		pending.clear();
	});

	pi.on("tool_execution_start", async (event) => {
		if (event.parentToolCallId) return;
		let finish = () => {};
		const done = new Promise<void>((resolve) => {
			finish = resolve;
		});
		pending.set(event.toolCallId, { toolName: event.toolName, done, finish });
	});

	pi.on("tool_execution_end", async (event) => {
		if (event.parentToolCallId) return;
		pending.get(event.toolCallId)?.finish();
		pending.delete(event.toolCallId);
	});

	pi.registerTool({
		...definition,
		async execute(toolCallId, params, signal, onUpdate, ctx) {
			if (pending.has(toolCallId)) {
				const earlier: Promise<void>[] = [];
				for (const [id, entry] of pending) {
					if (id === toolCallId) break;
					if (entry.toolName !== "read") earlier.push(entry.done);
				}
				await Promise.all(earlier);
			}
			return definition.execute(toolCallId, params, signal, onUpdate, ctx);
		},
	});
}
