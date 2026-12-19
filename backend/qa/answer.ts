// Writes the answer from the retrieved passages with the chat model
// (OpenAI-compatible API: OpenAI by default, or a Databricks serving
// endpoint through LLM_BASE_URL).
//
// Structured output: the model returns the answer as a list of parts, each
// with the chunk_ids it relies on. The code checks every id against the
// passages the model was given, drops unknown ones, and writes the [1], [2]
// markers itself. A part with no valid id is dropped (except a short lead-in
// line ending with ":"), and an answer with no valid citation counts as
// "not found".

import "server-only";

import { chatJson, parseJson } from "./llm";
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
  /** Parts dropped because they had no valid citation (for the log) */
  dropped?: number;
}

export interface AnswerPart {
  text: string;
  chunk_ids: string[];
}

const SYSTEM = `You are TIBYAN, an assistant for compliance officers at Saudi banks.
Answer ONLY from the regulation passages given to you. Each passage starts with its id in square brackets, like [CH-0123abcd].

How to answer:
- Give the answer as a list of parts, in reading order. A part is one sentence, or one list item starting with "- " or "1. ", or a short lead-in line ending with ":".
- Each part lists in chunk_ids the ids of the passages it comes from. Use only ids from the passages given. A lead-in line may have no ids; every other part needs at least one.
- Be complete: when a passage lists items (requirements, conditions, documents, steps), include every item as its own part. Never stop after a lead-in like "as follows:".
- If the passages answer the question fully or in part, set found to true and answer what they support; add one part saying what they don't cover, if anything. The question may use other words than the regulations (for example "ساما" = "المؤسسة" = the Saudi Central Bank, "جوهرية" ≈ "أساسية", "إبلاغ" ≈ "إشعار" or "عدم ممانعة").
- Only if no passage is relevant, set found to false with no parts. Never answer from general knowledge, and never invent an article number or a regulation name.
- Use the regulations' own terms. Bold (**...**) is fine; no tables, no headings.
- Write in LANGUAGE.`;

const SCHEMA = {
  name: "regulation_answer",
  schema: {
    type: "object",
    properties: {
      found: { type: "boolean" },
      parts: {
        type: "array",
        items: {
          type: "object",
          properties: {
            text: { type: "string" },
            chunk_ids: { type: "array", items: { type: "string" } },
          },
          required: ["text", "chunk_ids"],
          additionalProperties: false,
        },
      },
    },
    required: ["found", "parts"],
    additionalProperties: false,
  },
};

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

  const raw = await chatJson(
    [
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
    signal,
    SCHEMA,
  );
  const reply = parseJson(raw);
  const parts = Array.isArray(reply.parts)
    ? (reply.parts as unknown[]).filter(isPart)
    : [];
  if (reply.found !== true || parts.length === 0) {
    return { text: null, sources: [], reason: "model_said_not_found", raw };
  }
  return { ...buildAnswer(parts, hits), raw };
}

function isPart(value: unknown): value is AnswerPart {
  const part = value as AnswerPart;
  return (
    typeof part?.text === "string" &&
    Array.isArray(part.chunk_ids) &&
    part.chunk_ids.every((id) => typeof id === "string")
  );
}

/** "- ", "* ", "1. ", "1) ", "أ) ", "(أ) " */
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)]|[(]?[\u0621-\u064A][)])\s/;
/** Ids the model may also have written into the text: added below instead */
const INLINE_IDS =
  /\s*[[(【]\s*CH-[A-Za-z0-9]+(?:\s*[,،;]\s*CH-[A-Za-z0-9]+)*\s*[\])】]/g;
const LEAD_IN = /[:：]\s*$/;

/**
 * Joins the parts into Markdown and adds [1], [2] markers, numbered in order
 * of first use. Only ids of passages the model was given count.
 */
export function buildAnswer(
  parts: AnswerPart[],
  hits: RegulationHit[],
): Answer {
  const byId = new Map(hits.map((hit) => [hit.chunk_id, hit]));
  const order: string[] = [];
  const lines: { text: string; item: boolean }[] = [];
  let dropped = 0;

  for (const part of parts) {
    const text = part.text.replace(INLINE_IDS, "").trim();
    if (!text) continue;

    const ids = [...new Set(part.chunk_ids.map((id) => id.trim()))].filter(
      (id) => byId.has(id),
    );
    const leadIn = LEAD_IN.test(text) && text.length <= 200;
    if (ids.length === 0 && !leadIn) {
      dropped += 1;
      continue;
    }

    const numbers = ids.map((id) => {
      if (!order.includes(id)) order.push(id);
      return order.indexOf(id) + 1;
    });
    lines.push({
      text: numbers.length ? `${text} [${numbers.join(", ")}]` : text,
      item: LIST_ITEM.test(text),
    });
  }

  if (order.length === 0) {
    return { text: null, sources: [], reason: "no_valid_citation", dropped };
  }

  // A lead-in with nothing after it would read as cut off.
  while (lines.length && LEAD_IN.test(lines[lines.length - 1].text)) {
    lines.pop();
  }

  // List items one per line; other parts as paragraphs.
  const markdown = lines
    .map((line, i) =>
      i === 0 ? line.text : (line.item ? "\n" : "\n\n") + line.text,
    )
    .join("");

  return {
    text: markdown,
    sources: order.map((id) => byId.get(id)!),
    dropped,
  };
}
