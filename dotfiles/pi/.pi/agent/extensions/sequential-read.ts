import { createReadToolDefinition, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

type Pending = { toolName: string; promise: Promise<void>; resolve: () => void };

export default function (pi: ExtensionAPI) {
	const pending = new Map<string, Pending>();
	const definition = createReadToolDefinition(process.cwd());

	pi.on("turn_start", async () => {
		pending.clear();
	});

	pi.on("tool_execution_start", async (event) => {
		if (event.parentToolCallId) return;
		pending.set(event.toolCallId, { toolName: event.toolName, ...Promise.withResolvers<void>() });
	});

	pi.on("tool_execution_end", async (event) => {
		if (event.parentToolCallId) return;
		pending.get(event.toolCallId)?.resolve();
		pending.delete(event.toolCallId);
	});

	pi.registerTool({
		...definition,
		async execute(toolCallId, params, signal, onUpdate, ctx) {
			if (pending.has(toolCallId)) {
				const earlier: Promise<void>[] = [];
				for (const [id, entry] of pending) {
					if (id === toolCallId) break;
					if (entry.toolName !== "read") earlier.push(entry.promise);
				}
				await Promise.all(earlier);
			}
			return definition.execute(toolCallId, params, signal, onUpdate, ctx);
		},
	});
}
