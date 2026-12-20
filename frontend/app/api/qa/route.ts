import { type DocumentText, readDocuments } from "@backend/assistant/documents";
import { documentRefSchema } from "@backend/assistant/types";
import { requestConfig } from "@backend/config/requests";
import { type ChatMessage, writeAnswer } from "@backend/qa/answer";
import { findClauses } from "@backend/qa/clauses";
import { toPlainText } from "@backend/qa/plain-text";
import { checkQuestion, type QuestionKind } from "@backend/qa/question";
import { documentQueries } from "@backend/qa/rewrite";
import {
  type RegulationHit,
  searchForDocuments,
  searchRegulations,
} from "@backend/qa/search";
import { TOPICS } from "@backend/qa/topics";
import { requestFacts } from "@backend/requests/store";
import { getTranslations } from "next-intl/server";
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
  request_id: z
    .string()
    .regex(/^REQ-\d{1,9}$/)
    .nullish()
    .catch(null),
  documents: z.array(documentRefSchema).max(4).default([]),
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
  const upload = form?.get("file");
  const file = upload instanceof File ? upload : null;
  if (
    !ask.success ||
    (file && file.size > requestConfig.files.maxBytes) ||
    // Documents are only read for the request the question is about.
    ask.data.documents.some((ref) => !ref.startsWith(`${ask.data.request_id}/`))
  ) {
    return new Response(null, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        // The message alone is checked first. Nothing is read until it is clear.
        const { kind, question } = await checkQuestion(ask.data.question, {
          history: ask.data.history,
          hasDocuments: ask.data.documents.length > 0 || file !== null,
          signal: request.signal,
        });
        if (kind !== "clear") {
          send({ type: "text", text: await askAgain(kind, ask.data.language) });
          send({ type: "done" });
          controller.close();
          return;
        }
        const documents = await readDocuments(ask.data.documents, file);
        const { text, sources, highlights, reason } = await answer(
          { ...ask.data, question },
          request.signal,
          documents,
        );
        const notes = await documentNotes(documents, ask.data.language);
        send({ type: "sources", sources: sources.map(toSource) });
        if (highlights.length) send({ type: "highlights", highlights });
        send({
          type: "text",
          text: [
            text ??
              (reason === "documents_unread"
                ? await nothingRead(ask.data.language)
                : NOT_FOUND[ask.data.language]),
            ...notes,
          ].join("\n\n"),
        });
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

async function answer(
  ask: Ask,
  signal: AbortSignal,
  documents: DocumentText[] = [],
) {
  const start = performance.now();
  const scope = {
    regulationIds: ask.regulation_ids?.length ? ask.regulation_ids : null,
    signal,
  };
  // "Check this contract" doesn't say which rules apply: the contract does.
  const excerpt = documents
    .map(({ pages }) => pages.map(({ text }) => text).join("\n"))
    .filter(Boolean)
    .map((text) => text.slice(0, 4000))
    .join("\n\n---\n\n");
  const plan = excerpt
    ? await documentQueries(ask.question, excerpt, signal)
    : null;
  // A question about the regulations alone isn't mixed with the contract.
  const aboutDocuments = plan?.kind !== "regulations";
  const review = plan?.kind === "review";
  const [facts, clauses, found, rules] = await Promise.all([
    ask.request_id && aboutDocuments ? requestFacts(ask.request_id) : null,
    plan && aboutDocuments
      ? findClauses(
          {
            question: ask.question,
            review,
            lookingFor: plan.lookingFor,
            earlier: ask.history
              .filter(({ role }) => role === "user")
              .slice(-2)
              .map(({ content }) => content),
          },
          documents,
          signal,
        )
      : [],
    review
      ? null
      : plan && aboutDocuments
        ? searchForDocuments([ask.question, ...plan.queries], scope)
        : searchRegulations(ask.question, scope),
    review
      ? Promise.all(
          TOPICS.map(
            async (topic) =>
              [
                topic,
                await searchRegulations(topic.query, { ...scope, topK: 4 }),
              ] as const,
          ),
        ).then((rules) => new Map(rules))
      : null,
  ]);
  const hits = found ?? [
    ...new Map(
      [...rules!.values()].flat().map((hit) => [hit.chunk_id, hit]),
    ).values(),
  ];
  const answerStart = performance.now();
  const result = await writeAnswer(ask.question, hits, {
    history: ask.history as ChatMessage[],
    language: ask.language,
    request: {
      facts,
      documents: aboutDocuments ? documents : [],
      clauses,
      rules,
    },
    signal,
  });

  // Shown in the `npm run dev` terminal, so "not found" can be explained.
  if (process.env.NODE_ENV !== "production") {
    const end = performance.now();
    console.info(
      `[qa] answer_generation=${(end - answerStart).toFixed(1)}ms ` +
        `total=${(end - start).toFixed(1)}ms passages=${hits.length} ` +
        `cited=${result.sources.length}` +
        (result.dropped ? ` dropped=${result.dropped}` : "") +
        (result.reason ? ` reason=${result.reason}` : ""),
    );
  }
  return result;
}

async function askAgain(
  kind: Exclude<QuestionKind, "clear">,
  locale: Ask["language"],
) {
  const t = await getTranslations({ locale, namespace: "assistant" });
  return t(kind === "unclear" ? "unclearQuestion" : "unrelatedQuestion");
}

async function nothingRead(locale: Ask["language"]) {
  const t = await getTranslations({ locale, namespace: "assistant.unread" });
  return t("nothing");
}

/** Says which documents weren't read, or not to the end. */
async function documentNotes(
  documents: DocumentText[],
  locale: Ask["language"],
) {
  if (!documents.some((doc) => doc.problem || doc.cut)) return [];
  const t = await getTranslations({ locale, namespace: "assistant.unread" });
  const labels = await getTranslations({
    locale,
    namespace: "requests.form.documents",
  });
  return documents.flatMap(({ ref, problem, cut, pages }) => {
    const slot = ref?.split("/")[1];
    const key = requestConfig.requiredDocuments.find(
      (k) => requestConfig.storage.blobNames[k] === slot,
    );
    const name = key ? labels(key) : t("attached");
    if (problem === "no-text") return [t("noText", { name })];
    if (problem === "failed") return [t("failed", { name })];
    return cut ? [t("cut", { name, page: pages.at(-1)!.page })] : [];
  });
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
    final_rank: hit.final_rank,
    rrf_score: hit.rrf_score,
    similarity: hit.similarity_score ?? null,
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
