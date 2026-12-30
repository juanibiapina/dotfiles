import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import { Container, getImageDimensions, Image, Spacer, Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";

type Mime = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

type ShowImagesData = {
	title: string | null;
	images: { path: string; caption: string | null; mime: Mime; width: number; height: number }[];
};

const MAX_BYTES = 5 * 1024 * 1024;

function mimeOf(bytes: Buffer): Mime | undefined {
	if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
	const head = bytes.subarray(0, 6).toString("latin1");
	if (head === "GIF87a" || head === "GIF89a") return "image/gif";
	if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
	return undefined;
}

function checkImage(path: string): { mime: Mime; width: number; height: number } {
	let size: number;
	try {
		size = statSync(path).size;
	} catch {
		throw new Error(`${path} does not exist`);
	}
	if (size > MAX_BYTES) {
		throw new Error(`${path} is ${(size / 1024 / 1024).toFixed(1)} MiB; downscale or compress it to 5 MiB or less`);
	}
	const bytes = readFileSync(path);
	const mime = mimeOf(bytes);
	if (!mime) throw new Error(`${path} is not a PNG, JPEG, GIF or WebP image; convert it to PNG`);
	const dimensions = getImageDimensions(bytes.toString("base64"), mime);
	if (!dimensions) throw new Error(`${path} looks like ${mime} but its size can't be read; convert it to PNG`);
	return { mime, width: dimensions.widthPx, height: dimensions.heightPx };
}

// One Image per shown file and entry, reused when pi rebuilds the transcript
// (a resize, a theme change), so the file is read and sent to the terminal
// once. null: the file is gone.
const shown = new Map<string, { widthCells: number; images: (Image | null)[] }>();

function imagesOf(entryId: string, data: ShowImagesData, widthCells: number, theme: Theme): (Image | null)[] {
	const cached = shown.get(entryId);
	if (cached?.widthCells === widthCells) return cached.images;
	const images = data.images.map((image) => {
		let bytes: Buffer;
		try {
			bytes = readFileSync(image.path);
		} catch {
			return null;
		}
		return new Image(
			bytes.toString("base64"),
			image.mime,
			{ fallbackColor: (text: string) => theme.fg("toolOutput", text) },
			{ maxWidthCells: widthCells, filename: image.path },
			{ widthPx: image.width, heightPx: image.height },
		);
	});
	shown.set(entryId, { widthCells, images });
	return images;
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", () => shown.clear());

	pi.registerTool({
		name: "show_images",
		label: "Show images",
		description: [
			"Show images to the user: inline in this terminal, and in Herdr's image viewer on desktop and phone, where they can zoom.",
			"Use it only when the user asks to see something. They can often already see the result on their own screen, so for images you make or capture along the way, report what they show in text.",
			"Give the files where they are; nothing is copied, so keep them out of folders you clean up afterwards.",
			"Images you only need to show don't need a read first.",
			"Accepts PNG, JPEG, GIF and WebP files up to 5 MiB each.",
		].join(" "),
		promptSnippet: "Show images when the user asks to see something",
		parameters: Type.Object({
			images: Type.Array(
				Type.Object({
					path: Type.String({ description: "Image file, absolute or relative to the working directory" }),
					caption: Type.Optional(Type.String({ description: "What the image shows" })),
				}),
				{ minItems: 1 },
			),
			title: Type.Optional(Type.String({ description: "A title for this group of images" })),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			const images = params.images.map((image) => {
				const path = resolve(ctx.cwd, image.path);
				return { path, caption: image.caption ?? null, ...checkImage(path) };
			});
			pi.appendEntry<ShowImagesData>("show-images", { title: params.title ?? null, images });
			// appendEntry returns nothing, but appends synchronously and makes the
			// entry the leaf.
			pi.events.emit("session-data", { kind: "custom:show-images", unseen: ctx.sessionManager.getLeafId() });
			const count = images.length === 1 ? "1 image" : `${images.length} images`;
			return { content: [{ type: "text", text: `Showed ${count} to the user.` }], details: undefined };
		},
	});

	pi.registerEntryRenderer<ShowImagesData>("show-images", (entry, _options, theme) => {
		const data = entry.data;
		if (!data) return undefined;
		const widthCells = pi.getSettings().terminal?.imageWidthCells ?? 60;
		const images = imagesOf(entry.id, data, widthCells, theme);
		const container = new Container();
		if (data.title) container.addChild(new Text(theme.bold(data.title), 1, 0));
		data.images.forEach((image, index) => {
			if (index > 0 || data.title) container.addChild(new Spacer(1));
			container.addChild(images[index] ?? new Text(theme.fg("dim", `No longer at ${image.path}`), 1, 0));
			if (image.caption) container.addChild(new Text(theme.fg("muted", image.caption), 1, 0));
		});
		return container;
	});
}
