// The assistant contract, shared by the page, the API route and the backend.
// Documented for the API side in docs/assistant-api.md.
import { z } from "zod";

/** Where a passage is in its PDF, on one page (from the chunk's block_refs) */
export const pdfRegionSchema = z.object({
  /** 1 = first page */
  page: z.number().int().min(1),
  page_width_pt: z.number().positive(),
  page_height_pt: z.number().positive(),
  /** [x0, y0, x1, y1] in PDF points, origin top-left */
  bboxes: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])),
});
export type PdfRegion = z.infer<typeof pdfRegionSchema>;

/**
 * One retrieved passage. Field names match `RerankedResult` in the retrieval
 * notebook, so its results can be sent as they are.
 */
export const sourceSchema = z.object({
  chunk_id: z.string(),
  regulation_id: z.string(),
  regulation_title_ar: z.string().nullish(),
  article_label: z.string().nullish(),
  article_number: z.string().nullish(),
  page_start: z.number().nullish(),
  page_end: z.number().nullish(),
  official_source_url: z.string().nullish(),
  chunk_text: z.string(),
  /** 0 to 1 */
  reranker_score: z.number().nullish(),
  /** The exact words the answer relies on, copied from chunk_text */
  quote: z.string().nullish(),
  /** The regulation PDF: raw/regulations/{regulator}/<file>.pdf */
  file: z.string().nullish(),
  /** Where to highlight the passage in `file` */
  regions: z.array(pdfRegionSchema).nullish(),
  /** Who issued the regulation: SAMA or SDAIA */
  issuer: z.enum(["SAMA", "SDAIA"]).nullish().catch(null),
});
export type AssistantSource = z.infer<typeof sourceSchema>;

const unit = z.number().min(0).max(1);

export const highlightSchema = z.object({
  /** 1 = first page */
  page_number: z.number().int().min(1),
  /** The words as written in the document (the notebook's Clause.text) */
  text: z.string(),
  /**
   * Where it is on the page: [left, top, right, bottom], each from 0 to 1.
   * Without boxes the page looks for `text` itself.
   */
  boxes: z.array(z.tuple([unit, unit, unit, unit])).nullish(),
  status: z
    .enum(["compliant", "needs-review", "non-compliant"])
    .nullish()
    .catch(null),
  /** Why it's highlighted, in the answer's language */
  note: z.string().nullish(),
});
export type DocumentHighlight = z.infer<typeof highlightSchema>;

/**
 * - highlights: parts of the attached document. [D1] in the text is the first.
 * - sources: sent once, before the text. [1] in the text is the first one.
 * - text: the next piece of the answer (Markdown).
 */
export const eventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("sources"), sources: z.array(sourceSchema) }),
  z.object({
    type: z.literal("highlights"),
    highlights: z.array(highlightSchema),
  }),
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({
    type: z.literal("error"),
    code: z.enum(["unavailable", "not_connected"]).catch("unavailable"),
  }),
  z.object({ type: z.literal("done") }),
]);
export type AssistantEvent = z.infer<typeof eventSchema>;
export type AssistantError = Extract<AssistantEvent, { type: "error" }>["code"];

export const askSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(20_000),
      }),
    )
    .max(20),
  language: z.enum(["en", "ar"]),
  /** Ask about one submitted request, or null */
  request_id: z.string().max(50).nullable(),
  /** Search only these regulations, or null for all of them */
  regulation_ids: z.array(z.string().max(200)).max(100).nullable(),
});
export type AskRequest = z.infer<typeof askSchema>;

export interface RegulationOption {
  id: string;
  title: string;
}
