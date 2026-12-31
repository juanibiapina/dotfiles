import { Glob } from "bun";
import { homedir } from "node:os";
import { join } from "node:path";

export type Message = { us: number; bytes: number[] };
export type Session = { id: string; messages: Message[]; notes: number; seconds: number };

const PAUSE_US = 5 * 60 * 1_000_000;

export const isNoteOn = ({ bytes }: Message) => bytes[0] >> 4 === 0x9 && bytes[2] > 0;

// Splits a recorded packet into its channel messages, dropping system messages.
function channelMessages(us: number, packet: number[]): Message[] {
  const messages: Message[] = [];
  for (let i = 0; i < packet.length; ) {
    const status = packet[i];
    const length = status >= 0x80 && status < 0xf0 ? ([0xc, 0xd].includes(status >> 4) ? 2 : 3) : 1;
    if (length > 1 && i + length <= packet.length) messages.push({ us, bytes: packet.slice(i, i + length) });
    i += length;
  }
  return messages;
}

function localId(us: number): string {
  const date = new Date(us / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join("-");
  return `${day}T${[date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join("-")}`;
}

export async function readSessions(): Promise<Session[]> {
  const root = join(homedir(), "Sync/piano");
  const messages: Message[] = [];
  for await (const path of new Glob("events/*/*.tsv").scan({ cwd: root, absolute: true })) {
    for (const line of (await Bun.file(path).text()).split("\n")) {
      const [us, event, bytes] = line.split("\t");
      if (event === "midi" && bytes) {
        messages.push(...channelMessages(Number(us), bytes.split(" ").map((byte) => parseInt(byte, 16))));
      }
    }
  }
  messages.sort((a, b) => a.us - b.us);

  const groups: Message[][] = [];
  for (const message of messages) {
    const group = groups.at(-1);
    if (group && message.us - group.at(-1)!.us < PAUSE_US) group.push(message);
    else groups.push([message]);
  }
  return groups
    .filter((group) => group.some(isNoteOn))
    .map((group) => ({
      id: localId(group[0].us),
      messages: group,
      notes: group.filter(isNoteOn).length,
      seconds: Math.round((group.at(-1)!.us - group[0].us) / 1_000_000),
    }));
}
