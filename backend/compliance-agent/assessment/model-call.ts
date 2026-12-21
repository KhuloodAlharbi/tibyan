import "server-only";

import { setTimeout as delay } from "node:timers/promises";

import { ZodError } from "zod";

import { logEvent } from "../../logs";
import { chatJson, type LlmMessage, parseJson } from "../../qa/llm";
import { agentConfig } from "../config";
import { classifyFailure } from "./summarizer";

const ATTEMPTS = 2;

/**
 * The model could not be asked, or never gave a usable answer. This says
 * nothing about the submitted documents, so it must never become a finding.
 * The code is fixed text, safe to store and log.
 */
export class TechnicalFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * Why a reply was unusable, safe to log: our own fixed codes, or the names of
 * the fields that had the wrong shape. Never the reply's text.
 */
function rejection(error: unknown): string {
  if (error instanceof ZodError) {
    return `INVALID_SHAPE ${error.issues.map((issue) => issue.path.join(".")).join(" ")}`;
  }
  if (error instanceof SyntaxError) return "INVALID_JSON";
  const message = error instanceof Error ? error.message : "";
  if (message === "Chat model didn't return JSON") return "NO_JSON_REPLY";
  return /^[A-Z_]+$/.test(message) ? message : "OTHER";
}

/** One validated reply. Throws TechnicalFailure when there isn't one. */
export async function validatedReply<T>(
  messages: LlmMessage[],
  output: { name: string; schema: object },
  maxTokens: number,
  temperature: number,
  /** Parses and checks the reply; throws if it is unusable */
  parse: (reply: Record<string, unknown>) => T,
  signal?: AbortSignal,
): Promise<T> {
  let code = "MODEL_FAILED";

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    signal?.throwIfAborted();

    let raw: string;
    try {
      raw = await chatJson(messages, signal, output, {
        temperature,
        timeoutMs: agentConfig.llm.timeoutMs,
        maxTokens,
        // Retries are counted here, so the client must not add its own.
        retryConnection: false,
      });
    } catch (error) {
      signal?.throwIfAborted();

      const failure = classifyFailure(error, "GENERATION");
      code = failure.code.replace("SUMMARY_GENERATION_", "MODEL_");
      void logEvent("llm", "assessment.reply.failed", {
        step: output.name, attempt: attempt + 1, code, reason: rejection(error),
      });
      if (failure.retryInMs === null) break;
      if (attempt + 1 < ATTEMPTS) await delay(failure.retryInMs, undefined, { signal });
      continue;
    }

    try {
      return parse(parseJson(raw));
    } catch (error) {
      code = "MODEL_INVALID_OUTPUT";
      void logEvent("llm", "assessment.reply.failed", {
        step: output.name, attempt: attempt + 1, code, reason: rejection(error),
      });
    }
  }

  throw new TechnicalFailure(code);
}
