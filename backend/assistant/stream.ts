import { type AssistantEvent, eventSchema } from "./types";

/**
 * Reads assistant events from a streamed response: one JSON object per line
 * (NDJSON), or the same objects as server-sent events ("data: {...}").
 * Lines that aren't a known event are skipped.
 */
export async function* readEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<AssistantEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = done ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        const event = parseLine(line);
        if (event) yield event;
      }
      if (done) return;
    }
  } finally {
    // Also runs when the caller stops early; closes the connection.
    await reader.cancel().catch(() => {});
  }
}

function parseLine(line: string): AssistantEvent | null {
  const json = line.trim().replace(/^data:\s*/, "");
  if (!json.startsWith("{")) return null;
  try {
    return eventSchema.safeParse(JSON.parse(json)).data ?? null;
  } catch {
    return null;
  }
}
