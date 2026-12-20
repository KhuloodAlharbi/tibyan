// One call to the chat model (OpenAI-compatible), answered as JSON.

import "server-only";

import { setTimeout as delay } from "node:timers/promises";

import { logEvent } from "../logs";
import { llmSettings } from "./config";

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const RETRYABLE_CONNECTION_CODES = new Set([
  "EAI_AGAIN",
  "ECONNRESET",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
]);

const CONNECTION_CODES = new Set([
  ...RETRYABLE_CONNECTION_CODES,
  "ENOTFOUND",
  "ECONNREFUSED",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

/** Fetch causes can contain endpoint details. Expose only known error codes. */
function connectionCode(error: unknown): string {
  const cause = error instanceof Error ? error.cause : null;
  const code = cause && typeof cause === "object" && "code" in cause
    ? cause.code
    : null;
  return typeof code === "string" && CONNECTION_CODES.has(code)
    ? code
    : "UNKNOWN";
}

/** The model's reply, as text (JSON expected) */
export async function chatJson(
  messages: LlmMessage[],
  signal?: AbortSignal,
  /** A JSON schema the reply must follow (structured output) */
  schema?: { name: string; schema: object },
  {
    temperature = 0,
    maxTokens,
    timeoutMs = 90_000,
  }: { temperature?: number; maxTokens?: number; timeoutMs?: number } = {},
): Promise<string> {
  const { baseUrl, apiKey, model } = llmSettings();
  const timeout = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const request: RequestInit = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature,
      ...(maxTokens && { max_tokens: maxTokens }),
      response_format: schema
        ? { type: "json_schema", json_schema: { ...schema, strict: true } }
        : { type: "json_object" },
      messages,
    }),
    signal: requestSignal,
    cache: "no-store",
  };
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, request);
  } catch (error) {
    requestSignal.throwIfAborted();
    const code = connectionCode(error);
    if (!RETRYABLE_CONNECTION_CODES.has(code)) {
      void logEvent("llm", "chatbot.connection.failed", { code });
      throw new Error(`Chat model connection failed (${code})`);
    }
    void logEvent("llm", "chatbot.connection.retry", { code });
    await delay(250, undefined, { signal: requestSignal });
    try {
      response = await fetch(`${baseUrl}/chat/completions`, request);
    } catch (retryError) {
      requestSignal.throwIfAborted();
      const retryCode = connectionCode(retryError);
      void logEvent("llm", "chatbot.connection.failed", { code: retryCode });
      throw new Error(`Chat model connection failed (${retryCode})`);
    }
  }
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
