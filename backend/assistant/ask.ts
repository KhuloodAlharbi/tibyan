// Sends a question, and the attached document if there is one, to the
// assistant API (docs/assistant-api.md).

import "server-only";

import { z } from "zod";

import { readEvents } from "./stream";
import {
  type AskRequest,
  type AssistantEvent,
  highlightSchema,
  sourceSchema,
} from "./types";

/** The whole answer at once, for an API that doesn't stream. */
const answerSchema = z.object({
  answer: z.string(),
  sources: z.array(sourceSchema).default([]),
  highlights: z.array(highlightSchema).default([]),
});

function toForm(ask: AskRequest, file: File | null) {
  const form = new FormData();
  form.set("ask", JSON.stringify(ask));
  if (file) form.set("file", file, file.name);
  return form;
}

export function isAssistantConnected() {
  return Boolean(process.env.ASSISTANT_API_URL);
}

export async function* askAssistant(
  ask: AskRequest,
  file: File | null,
  signal: AbortSignal,
): AsyncGenerator<AssistantEvent> {
  const url = process.env.ASSISTANT_API_URL;
  if (!url) {
    yield { type: "error", code: "not_connected" };
    return;
  }

  try {
    const key = process.env.ASSISTANT_API_KEY;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/x-ndjson, text/event-stream, application/json",
        ...(key && { Authorization: `Bearer ${key}` }),
      },
      body: toForm(ask, file),
      signal,
      cache: "no-store",
    });
    if (!response.ok || !response.body) {
      console.error(`[assistant] API returned HTTP ${response.status}`);
      yield { type: "error", code: "unavailable" };
      return;
    }

    const type = response.headers.get("content-type") ?? "";
    if (type.includes("application/json")) {
      const { answer, sources, highlights } = answerSchema.parse(
        await response.json(),
      );
      yield { type: "sources", sources };
      yield { type: "highlights", highlights };
      yield { type: "text", text: answer };
      yield { type: "done" };
      return;
    }

    for await (const event of readEvents(response.body)) {
      yield event;
      if (event.type === "done" || event.type === "error") return;
    }
    // Closed without "done": the answer may be cut off.
    yield { type: "error", code: "unavailable" };
  } catch (error) {
    if (signal.aborted) return;
    // The name only: messages can contain the question or the URL.
    console.error(
      "[assistant] request failed:",
      error instanceof Error ? error.name : "unknown",
    );
    yield { type: "error", code: "unavailable" };
  }
}
