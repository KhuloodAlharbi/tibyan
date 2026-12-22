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

/** Provider error codes worth telling apart. Anything else is dropped. */
const PROVIDER_CODES = new Set([
  "billing_hard_limit_reached",
  "context_length_exceeded",
  "insufficient_quota",
  "invalid_api_key",
  "invalid_request_error",
  "model_not_found",
  "rate_limit_exceeded",
]);

/**
 * A failed call. The extra fields let a caller decide whether to retry. They
 * never hold headers, response text, the URL or the key, so they're safe to log.
 */
export class ChatModelError extends Error {
  /** HTTP status; undefined when no response arrived */
  readonly status?: number;
  readonly providerCode?: string;
  readonly retryAfterMs?: number;
  /** A connection failure that may pass if tried again */
  readonly transient: boolean;

  constructor(
    message: string,
    details: { status?: number; providerCode?: string; retryAfterMs?: number; transient?: boolean } = {},
  ) {
    super(message);
    this.status = details.status;
    this.providerCode = details.providerCode;
    this.retryAfterMs = details.retryAfterMs;
    this.transient = details.transient ?? false;
  }
}

function connectionError(code: string) {
  return new ChatModelError(`Chat model connection failed (${code})`, {
    transient: RETRYABLE_CONNECTION_CODES.has(code),
  });
}

/** The provider's error code, if it is one we know. */
async function providerCode(response: Response): Promise<string | undefined> {
  try {
    // A stalled error body must not delay the failure for long.
    const body = (await Promise.race([
      response.json(),
      delay(2_000, null, { ref: false }),
    ])) as { error?: { code?: unknown; type?: unknown } } | null;
    return [body?.error?.code, body?.error?.type].find(
      (value): value is string => typeof value === "string" && PROVIDER_CODES.has(value),
    );
  } catch {
    return undefined;
  }
}

/** Retry-After is either seconds or an HTTP date. */
function retryAfterMs(response: Response): number | undefined {
  const value = response.headers.get("retry-after")?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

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

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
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
    retryConnection = true,
    onUsage,
  }: {
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
    /** false for callers that count and retry attempts themselves */
    retryConnection?: boolean;
    /** Told the tokens used, if the provider reports them */
    onUsage?: (usage: TokenUsage) => void;
  } = {},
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
    if (!retryConnection || !RETRYABLE_CONNECTION_CODES.has(code)) {
      void logEvent("llm", "chatbot.connection.failed", { code });
      throw connectionError(code);
    }
    void logEvent("llm", "chatbot.connection.retry", { code });
    await delay(250, undefined, { signal: requestSignal });
    try {
      response = await fetch(`${baseUrl}/chat/completions`, request);
    } catch (retryError) {
      requestSignal.throwIfAborted();
      const retryCode = connectionCode(retryError);
      void logEvent("llm", "chatbot.connection.failed", { code: retryCode });
      throw connectionError(retryCode);
    }
  }
  if (!response.ok) {
    throw new ChatModelError(`Chat model returned HTTP ${response.status}`, {
      status: response.status,
      providerCode: await providerCode(response),
      retryAfterMs: retryAfterMs(response),
    });
  }
  const body = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  if (body.usage) {
    onUsage?.({
      input_tokens: Number(body.usage.prompt_tokens) || 0,
      output_tokens: Number(body.usage.completion_tokens) || 0,
    });
  }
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
