// Writes the answer from the retrieved passages with the chat model
// (OpenAI-compatible API: OpenAI by default, or a Databricks serving
// endpoint through LLM_BASE_URL).
//
// The model cites passages by chunk_id only. Every cited id is checked
// against the passages it was given; unknown ids are dropped, and an answer
// with no valid citation counts as "not found".

import "server-only";

import { llmSettings } from "./config";
import type { RegulationHit } from "./search";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface Answer {
  /** Markdown with [1], [2] pointing into `sources`. Null: nothing relevant. */
  text: string | null;
  /** Only the passages the answer cites, in the order [1], [2], ... */
  sources: RegulationHit[];
  /** Why there's no answer, for the server log */
  reason?: "no_passages" | "model_said_not_found" | "no_valid_citation";
  /** The model's reply as it came, for debugging (never sent to the page) */
  raw?: string;
}

const SYSTEM = `You are TIBYAN, an assistant for compliance officers at Saudi banks.
Answer ONLY from the regulation passages given to you. Each passage starts with its id in square brackets, like [CH-0123abcd].

Rules:
- Cite every statement with the id of the passage it comes from, in square brackets, right after the statement: [CH-0123abcd]. Use only ids from the passages given. Never invent an id, an article number or a regulation name.
- If the passages don't answer the question, set "found" to false and leave "answer" empty. Do not answer from general knowledge.
- Be concise and precise. Use the regulation's own terms. Markdown lists and bold are fine; no tables.
- Write the answer in LANGUAGE.

Return JSON only: {"found": true or false, "answer": "..."}`;

export async function writeAnswer(
  question: string,
  hits: RegulationHit[],
  {
    history = [],
    language = "ar",
    signal,
  }: {
    history?: ChatMessage[];
    language?: "ar" | "en";
    signal?: AbortSignal;
  } = {},
): Promise<Answer> {
  if (hits.length === 0) {
    return { text: null, sources: [], reason: "no_passages" };
  }

  const passages = hits
    .map(
      (hit) =>
        `[${hit.chunk_id}] ${hit.regulation_title_ar ?? hit.regulation_id}` +
        (hit.article_label ? ` | ${hit.article_label}` : "") +
        `\n${hit.chunk_text}`,
    )
    .join("\n\n---\n\n");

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
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: SYSTEM.replace(
            "LANGUAGE",
            language === "en" ? "English" : "Arabic",
          ),
        },
        // Earlier turns help with follow-up questions ("and for banks?").
        ...history.slice(-6),
        {
          role: "user",
          content: `Regulation passages:\n\n${passages}\n\n===\n\nQuestion: ${question}`,
        },
      ],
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
  const raw = body.choices?.[0]?.message?.content ?? "";
  let reply: { found?: unknown; answer?: unknown };
  try {
    // Some models wrap JSON in ```json fences.
    reply = JSON.parse(raw.replace(/^\s*```(?:json)?|```\s*$/g, ""));
  } catch {
    throw new Error("Chat model didn't return JSON");
  }

  if (
    reply.found === false ||
    typeof reply.answer !== "string" ||
    !reply.answer.trim()
  ) {
    return { text: null, sources: [], reason: "model_said_not_found", raw };
  }
  return { ...checkCitations(reply.answer, hits), raw };
}

const ID = String.raw`CH-[A-Za-z0-9]+`;
/**
 * [CH-...], [CH-..., CH-...], (CH-...) or a bare CH-...: models don't always
 * keep the exact format.
 */
const CITATION = new RegExp(
  String.raw`[\[(【]\s*(${ID}(?:\s*[,،;]\s*${ID})*)\s*[\])】]|(${ID})`,
  "g",
);

/**
 * Keeps only citations of passages the model was given, and turns them into
 * [1], [2] in order of first use (the format the chat page reads).
 */
export function checkCitations(text: string, hits: RegulationHit[]): Answer {
  const byId = new Map(hits.map((hit) => [hit.chunk_id, hit]));
  const order: string[] = [];

  const rewritten = text.replace(
    CITATION,
    (_, group?: string, bare?: string) => {
      const numbers = (group ?? bare ?? "")
        .split(/[,،;]/)
        .map((id) => id.trim())
        .filter((id) => byId.has(id))
        .map((id) => {
          if (!order.includes(id)) order.push(id);
          return order.indexOf(id) + 1;
        });
      const unique = [...new Set(numbers)];
      return unique.length ? `[${unique.join(", ")}]` : "";
    },
  );

  // No valid citation: the answer isn't grounded, so it isn't shown.
  if (order.length === 0) {
    return { text: null, sources: [], reason: "no_valid_citation" };
  }

  return {
    text: rewritten.replace(/[ \t]+([.,،:;])/g, "$1").trim(),
    sources: order.map((id) => byId.get(id)!),
  };
}
