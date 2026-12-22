import "server-only";

import { setTimeout as delay } from "node:timers/promises";

import { ZodError } from "zod";

import { logEvent } from "../../logs";
import { chatJson, type LlmMessage, parseJson, type TokenUsage } from "../../qa/llm";
import { agentConfig } from "../config";
import { record, runFields } from "../metrics";
import { classifyFailure } from "./summarizer";

const ATTEMPTS = 2;
/** Waiting is what throttling asks for, so it gets one more try, later. */
const THROTTLED_ATTEMPTS = 3;

/** The stage each kind of reply is counted under. */
const STAGES: Record<string, string> = {
  compliance_assessment: "evaluation",
  compliance_assessment_batch: "evaluation",
  finding_verification: "verification",
  finding_verification_batch: "verification",
  requirement_grounding: "verification",
  final_assessment: "narrative",
};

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
export function rejection(error: unknown): string {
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
  timeoutMs = agentConfig.llm.timeoutMs,
  {
    unusable = ATTEMPTS,
    correction,
  }: {
    /** How many unusable or late replies to accept before giving up */
    unusable?: number;
    /** What to tell the model about its unusable reply */
    correction?: (error: unknown) => string;
  } = {},
): Promise<T> {
  let code = "MODEL_FAILED";
  const stage = STAGES[output.name] ?? output.name;

  let conversation = messages;
  let rejected = 0;
  let limit = ATTEMPTS;

  for (let attempt = 0; attempt < limit; attempt++) {
    signal?.throwIfAborted();
    if (attempt) record(stage, { retries: 1 });

    const start = Date.now();
    let usage: TokenUsage | undefined;
    // Counted per attempt: a reply that cannot be used is still paid for.
    const count = () => {
      const ms = Date.now() - start;
      record(stage, { calls: 1, call_ms: ms, ...usage });
      return ms;
    };
    let raw: string;
    try {
      raw = await chatJson(conversation, signal, output, {
        temperature,
        timeoutMs,
        maxTokens,
        // Retries are counted here, so the client must not add its own.
        retryConnection: false,
        onUsage: (value) => { usage = value; },
      });
      const ms = count();
      void logEvent("llm", "assessment.model.call", {
        ...runFields(), step: output.name, attempt: attempt + 1, ...usage, ms,
      });
    } catch (error) {
      count();
      signal?.throwIfAborted();

      const failure = classifyFailure(error, "GENERATION");
      code = failure.code.replace("SUMMARY_GENERATION_", "MODEL_");
      void logEvent("llm", "assessment.reply.failed", {
        ...runFields(), step: output.name, attempt: attempt + 1, code, reason: rejection(error),
      });
      if (failure.retryInMs === null) break;
      if (code === "MODEL_TIMEOUT" && ++rejected >= unusable) break;
      if (code === "MODEL_HTTP_429") limit = THROTTLED_ATTEMPTS;
      if (attempt + 1 < limit) await delay(failure.retryInMs * 2 ** attempt, undefined, { signal });
      continue;
    }

    try {
      return parse(parseJson(raw));
    } catch (error) {
      code = "MODEL_INVALID_OUTPUT";
      void logEvent("llm", "assessment.reply.failed", {
        ...runFields(), step: output.name, attempt: attempt + 1, code, reason: rejection(error),
      });
      if (++rejected >= unusable) break;
      if (correction) conversation = [...messages, { role: "user", content: correction(error) }];
    }
  }

  record(stage, { failed: 1 });
  throw new TechnicalFailure(code);
}
