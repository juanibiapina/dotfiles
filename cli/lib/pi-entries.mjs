import { closeSync, fstatSync, openSync, readSync } from "node:fs";

const SESSION_VERSION = 3;
const NEWLINE = 0x0a;

function readRange(fd, start, end) {
  const buffer = Buffer.alloc(end - start);
  let read = 0;
  while (read < buffer.length) {
    const n = readSync(fd, buffer, read, buffer.length - read, start + read);
    if (n === 0) break;
    read += n;
  }
  return buffer.subarray(0, read);
}

function headerVersion(fd, size) {
  let end = Math.min(size, 4096);
  let chunk = readRange(fd, 0, end);
  while (chunk.indexOf(NEWLINE) === -1 && end < size) {
    end = Math.min(size, end * 2);
    chunk = readRange(fd, 0, end);
  }
  const newline = chunk.indexOf(NEWLINE);
  if (newline === -1) return { version: null, length: 0 };
  let header;
  try {
    header = JSON.parse(chunk.subarray(0, newline).toString("utf8"));
  } catch {
    throw new Error("not a pi session: its first line is not JSON");
  }
  if (header?.type !== "session") throw new Error("not a pi session: its first line is not a session header");
  if (header.version !== SESSION_VERSION) throw new Error(`unsupported pi session version ${header.version}`);
  return { version: header.version, length: newline + 1 };
}

function sessionData(entry) {
  if (entry?.type === "custom" && typeof entry.customType === "string") {
    return { kind: `custom:${entry.customType}`, data: entry.data };
  }
  const message = entry?.type === "message" ? entry.message : undefined;
  if (message?.role === "toolResult" && message.details != null) {
    return { kind: `tool:${message.toolName}`, data: message.details, isError: message.isError === true };
  }
  return undefined;
}

export function readEntries(file, { since = 0, kinds = [] } = {}) {
  let fd;
  try {
    fd = openSync(file, "r");
  } catch (error) {
    if (error.code === "ENOENT") return { offset: 0, version: null, ...(since > 0 ? { reset: true } : {}), entries: [] };
    throw error;
  }
  try {
    const size = fstatSync(fd).size;
    const { version, length } = headerVersion(fd, size);
    if (version === null) return { offset: 0, version: null, entries: [] };

    const rewritten = since > size || (since > 0 && readRange(fd, since - 1, since)[0] !== NEWLINE);
    const start = rewritten ? 0 : Math.max(since, length);
    const chunk = readRange(fd, start, size);
    const complete = chunk.lastIndexOf(NEWLINE) + 1;
    const wanted = new Set(kinds);
    const entries = [];
    for (const line of chunk.subarray(0, complete).toString("utf8").split("\n")) {
      if (!line) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const found = sessionData(entry);
      if (!found || (wanted.size > 0 && !wanted.has(found.kind))) continue;
      entries.push({
        id: entry.id,
        parentId: entry.parentId ?? null,
        timestamp: entry.timestamp,
        ...found,
      });
    }
    return { offset: start + complete, version, ...(rewritten ? { reset: true } : {}), entries };
  } finally {
    closeSync(fd);
  }
}
