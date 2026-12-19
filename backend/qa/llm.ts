// One call to the chat model (OpenAI-compatible), answered as JSON.

import "server-only";

import { llmSettings } from "./config";

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** The model's reply, as text (JSON expected) */
export async function chatJson(
  messages: LlmMessage[],
  signal?: AbortSignal,
  /** A JSON schema the reply must follow (structured output) */
  schema?: { name: string; schema: object },
): Promise<string> {
  const { baseUrl, apiKey, model } = llmSettings();
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: schema
        ? { type: "json_schema", json_schema: { ...schema, strict: true } }
        : { type: "json_object" },
      messages,
    }),
    signal: signal ?? AbortSignal.timeout(90_000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Chat model returned HTTP ${response.status}`);
  }
  const body = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return body.choices?.[0]?.message?.content ?? "";
}

/** Parses the reply; some models wrap JSON in ```json fences. */
export function parseJson(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw.replace(/^\s*```(?:json)?|```\s*$/g, ""));
    if (value && typeof value === "object") return value;
  } catch {
    // below
  }
  throw new Error("Chat model didn't return JSON");
}
