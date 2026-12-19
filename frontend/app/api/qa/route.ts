import { type ChatMessage, writeAnswer } from "@backend/qa/answer";
import { toPlainText } from "@backend/qa/plain-text";
import { rewriteQuestion } from "@backend/qa/rewrite";
import { type RegulationHit, searchRegulations } from "@backend/qa/search";
import { z } from "zod";

/**
 * The regulations Q&A API.
 *
 * 1. Ask TIBYAN (docs/assistant-api.md): set ASSISTANT_API_URL to
 *    http://localhost:3000/api/qa. The page posts a form (`ask` as JSON, maybe
 *    a `file`) and reads the answer as NDJSON events.
 * 2. Anything else: POST JSON {"question": "..."} and get back
 *    {"answer": "..." | null, "citations": [...]}. answer is null when no
 *    regulation answers the question.
 */

const askSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(20_000),
      }),
    )
    .max(20)
    .default([]),
  language: z.enum(["en", "ar"]).default("ar"),
  regulation_ids: z.array(z.string().max(200)).max(100).nullish(),
});
type Ask = z.infer<typeof askSchema>;

const NOT_FOUND = {
  ar: "ما لقيت في الأنظمة المتوفرة نصاً يجاوب على هذا السؤال. جرّب تعيد صياغته أو تحدد النظام.",
  en: "I couldn't find a passage in the available regulations that answers this question. Try rephrasing it or choosing a regulation.",
};

export async function POST(request: Request) {
  const type = request.headers.get("content-type") ?? "";

  if (type.includes("application/json")) {
    const ask = askSchema.safeParse(await request.json().catch(() => null));
    if (!ask.success) return new Response(null, { status: 400 });
    try {
      const { text, sources } = await answer(ask.data, request.signal);
      return Response.json({
        answer: text,
        citations: sources.map(toCitation),
      });
    } catch (error) {
      logFailure(error);
      return Response.json({ error: "unavailable" }, { status: 502 });
    }
  }

  // The chat page: a form, answered with one JSON event per line.
  const form = await request.formData().catch(() => null);
  const ask = askSchema.safeParse(parseJson(form?.get("ask")));
  if (!ask.success) return new Response(null, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        const { text, sources } = await answer(ask.data, request.signal);
        send({ type: "sources", sources: sources.map(toSource) });
        send({ type: "text", text: text ?? NOT_FOUND[ask.data.language] });
        send({ type: "done" });
      } catch (error) {
        if (!request.signal.aborted) {
          logFailure(error);
          send({ type: "error", code: "unavailable" });
        }
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

async function answer(ask: Ask, signal: AbortSignal) {
  const extraQueries = await rewriteQuestion(ask.question, signal);
  const hits = await searchRegulations(ask.question, {
    regulationIds: ask.regulation_ids?.length ? ask.regulation_ids : null,
    extraQueries,
    signal,
  });
  const result = await writeAnswer(ask.question, hits, {
    history: ask.history as ChatMessage[],
    language: ask.language,
    signal,
  });

  // Shown in the `npm run dev` terminal, so "not found" can be explained.
  if (process.env.NODE_ENV !== "production") {
    const top = hits
      .map((hit) => `${hit.chunk_id} ${hit.score.toFixed(2)}`)
      .join(", ");
    console.info(`[qa] queries: ${JSON.stringify(extraQueries)}`);
    console.info(
      `[qa] passages=${hits.length} (${top || "none"})\n     ` +
        `cited=${result.sources.length}` +
        (result.dropped ? ` dropped=${result.dropped}` : "") +
        (result.reason ? ` reason=${result.reason}` : ""),
    );
    if (result.reason && result.raw) {
      console.info(`[qa] model reply: ${result.raw.slice(0, 600)}`);
    }
  }
  return result;
}

/** A source for the chat page (backend/assistant/types.ts), plus PDF boxes. */
function toSource(hit: RegulationHit) {
  return {
    chunk_id: hit.chunk_id,
    regulation_id: hit.regulation_id,
    regulation_title_ar: hit.regulation_title_ar,
    article_label: hit.article_label,
    article_number: hit.article_number,
    page_start: hit.page_start,
    page_end: hit.page_end,
    official_source_url: hit.official_source_url,
    chunk_text: toPlainText(hit.chunk_text),
    // Extra fields, ignored by the page for now: where to highlight.
    similarity: hit.score,
    file: hit.file,
    regions: hit.regions,
    issuer: issuerOf(hit),
  };
}

/** The regulator folder decides the issuer; the id prefix is the fallback. */
const ISSUERS = { sama: "SAMA", pdpl: "SDAIA", sdaia: "SDAIA" } as const;

function issuerOf(hit: RegulationHit) {
  const folder = hit.file?.match(/^raw\/regulations\/([^/]+)\//)?.[1];
  const prefix = hit.regulation_id.match(/^[A-Za-z]+/)?.[0];
  for (const key of [folder, prefix]) {
    const issuer = key && ISSUERS[key.toLowerCase() as keyof typeof ISSUERS];
    if (issuer) return issuer;
  }
  return null;
}

/** The citation format agreed for the Q&A API. */
function toCitation(hit: RegulationHit) {
  const first = hit.regions[0];
  return {
    chunk_id: hit.chunk_id,
    regulation_id: hit.regulation_id,
    regulation_title: hit.regulation_title_ar ?? hit.regulation_id,
    article_label: hit.article_label,
    chunk_text: toPlainText(hit.chunk_text),
    file: hit.file,
    page: first?.page ?? hit.page_start,
    page_width_pt: first?.page_width_pt ?? null,
    page_height_pt: first?.page_height_pt ?? null,
    bboxes: first?.bboxes ?? [],
    /** Every page the passage is on (a passage can cross pages) */
    regions: hit.regions,
  };
}

function parseJson(value: FormDataEntryValue | null | undefined): unknown {
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function logFailure(error: unknown) {
  // The message only: it never holds the question or the tokens.
  console.error(
    "[qa] answer failed:",
    error instanceof Error ? error.message : "unknown",
  );
}
