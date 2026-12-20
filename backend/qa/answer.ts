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

import { logEvent } from "../logs";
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
  /**
   * sentence, lead_in (ends with ":"), item (one entry of a list) or
   * heading (a short title above a group of items)
   */
  kind?: "sentence" | "lead_in" | "item" | "heading";
  text: string;
  chunk_ids: string[];
}

const SYSTEM = `You are TIBYAN, an assistant for compliance officers at Saudi banks.
Answer ONLY from the regulation passages given to you. Each passage starts with its id in square brackets, like [CH-0123abcd].

How to answer:
- Give the answer as a list of parts, in reading order. Each part has a kind: "sentence", "lead_in" (a short line ending with ":" that introduces a list), "item" (one entry of a list) or "heading" (a short section title, see below).
- Start with a one-sentence direct answer. When there are several requirements, conditions, documents or steps, write a lead_in followed by one "item" part per entry, never as running sentences. Write item text without a number or bullet: numbering is added for you.
- Each part lists in chunk_ids the ids of the passages it comes from. Use only ids from the passages given. A lead-in line may have no ids; every other part needs at least one.
- Be complete: when a passage lists items (requirements, conditions, documents, steps), include every item as its own part. Never stop after a lead-in like "as follows:".
- If the passages answer the question fully or in part, set found to true and answer what they support; add one part saying what they don't cover, if anything. The question may use other words than the regulations (for example "ساما" = "المؤسسة" = the Saudi Central Bank, "جوهرية" ≈ "أساسية", "إبلاغ" ≈ "إشعار" or "عدم ممانعة").
- Only if no passage is relevant, set found to false with no parts. Never answer from general knowledge, and never invent an article number or a regulation name.
- When there are more than five items and they fall into clearly different groups (for example items about choosing a provider and items about following up on the agreement), put a "heading" part before each group: 2 to 6 words, no colon, no number, no ids (use an empty chunk_ids). Short answers, and lists with one theme, have no headings. Don't write Markdown headings (#) inside any text.
- Use the regulations' own terms. Bold (**...**) is fine; no tables.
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
            kind: {
              type: "string",
              enum: ["sentence", "lead_in", "item", "heading"],
            },
            text: { type: "string" },
            chunk_ids: { type: "array", items: { type: "string" } },
          },
          required: ["kind", "text", "chunk_ids"],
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
  const start = Date.now();
  if (hits.length === 0) {
    await logEvent("llm", "chatbot.skipped", { reason: "no_passages" });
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

  void logEvent("llm", "chatbot.start", { language, passages: hits.length });
  let raw: string;
  let reply: Record<string, unknown>;
  try {
    raw = await chatJson(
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
    reply = parseJson(raw);
  } catch (error) {
    await logEvent("llm", "chatbot.failed", { ms: Date.now() - start });
    throw error;
  }
  const parts = Array.isArray(reply.parts)
    ? (reply.parts as unknown[]).filter(isPart)
    : [];
  const answer: Answer = reply.found !== true || parts.length === 0
    ? { text: null, sources: [], reason: "model_said_not_found" }
    : buildAnswer(parts, hits);
  await logEvent("llm", "chatbot.done", {
    ms: Date.now() - start,
    output: answer.text,
    citations: answer.sources.map((source) => source.chunk_id),
    dropped: answer.dropped,
    reason: answer.reason,
  });
  return { ...answer, raw };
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
  const kept: {
    text: string;
    ids: string[];
    item: boolean;
    leadIn: boolean;
    heading: boolean;
  }[] = [];
  let dropped = 0;

  for (const part of parts) {
    const text = part.text.replace(INLINE_IDS, "").trim();
    if (!text) continue;

    // A heading cites nothing: it is only a title for the items after it.
    if (part.kind === "heading") {
      const title = text.replace(/^#+\s*/, "").replace(/\s*[:：]$/, "").trim();
      if (title && title.length <= 120) {
        kept.push({ text: title, ids: [], item: false, leadIn: false, heading: true });
      }
      continue;
    }

    const ids = [...new Set(part.chunk_ids.map((id) => id.trim()))].filter(
      (id) => byId.has(id),
    );
    const leadIn =
      (part.kind === "lead_in" || LEAD_IN.test(text)) && text.length <= 300;
    if (ids.length === 0 && !leadIn) {
      dropped += 1;
      continue;
    }
    const item = part.kind === "item" || LIST_ITEM.test(text);
    kept.push({
      // Numbers are added below: drop the model's own "- ", "1. ", "أ) ".
      text: item ? text.replace(LIST_ITEM, "").trim() : text,
      ids,
      item,
      leadIn,
      heading: false,
    });
  }

  // A heading needs content under it: not last, not followed by another.
  for (let i = kept.length - 1; i >= 0; i--) {
    if (kept[i].heading && (i === kept.length - 1 || kept[i + 1].heading)) {
      kept.splice(i, 1);
    }
  }
  // A lead-in with nothing after it would read as cut off.
  while (kept.length && kept[kept.length - 1].leadIn) kept.pop();

  const order: string[] = [];
  const marker = (ids: string[]) => {
    const numbers = ids.map((id) => {
      if (!order.includes(id)) order.push(id);
      return order.indexOf(id) + 1;
    });
    return numbers.length ? ` [${numbers.join(", ")}]` : "";
  };
  const same = (a: string[], b: string[] | undefined) =>
    !!b && a.length === b.length && a.every((id) => b.includes(id));

  // Sentences in a row form one paragraph; list items are numbered, one per
  // line, each with its own citation. Inside a paragraph, a citation shared
  // by sentences in a row is shown once, at the end of the run.
  let markdown = "";
  let number = 0;
  kept.forEach((part, i) => {
    const prev = kept[i - 1];
    const next = kept[i + 1];
    if (prev) {
      markdown +=
        part.heading || prev.heading
          ? "\n\n"
          : part.item
            ? prev.item
              ? "\n"
              : "\n\n"
            : prev.item || prev.leadIn || part.leadIn
              ? "\n\n"
              : " ";
    }
    // Numbering goes on under a heading: 1-4, heading, 5-7.
    number = part.item ? number + 1 : part.heading ? number : 0;
    const runGoesOn =
      !part.item &&
      !part.leadIn &&
      !part.heading &&
      next &&
      !next.item &&
      !next.leadIn &&
      !next.heading &&
      same(part.ids, next.ids);
    // The marker goes before a closing full stop: "... الخدمة [1]."
    const text =
      runGoesOn || part.heading
        ? part.text
        : part.text.replace(/([.!?؟:])?$/, (end = "") => marker(part.ids) + end);
    markdown += part.heading
      ? `## ${text}`
      : part.item
        ? `${number}. ${text}`
        : text;
  });

  if (order.length === 0) {
    return { text: null, sources: [], reason: "no_valid_citation", dropped };
  }

  return {
    text: markdown.trim(),
    sources: order.map((id) => byId.get(id)!),
    dropped,
  };
}
