// Regulation search over rag.regulation_chunks (PostgreSQL + pgvector).
//
// One function, `searchRegulations`, so it can later be swapped for the
// team's hybrid search + reranker without touching the API route.
// Same rules as the retrieval notebook: exact cosine search, current and
// indexable chunks only.

import "server-only";

import { query } from "@backend/db";

import { qaConfig } from "./config";
import { embedQuery } from "./embed";

/** Where a chunk is in its PDF: one entry per page. */
export interface PdfRegion {
  /** 1 = first page */
  page: number;
  page_width_pt: number;
  page_height_pt: number;
  /** [x0, y0, x1, y1] in PDF points, origin top-left */
  bboxes: [number, number, number, number][];
}

export interface RegulationHit {
  chunk_id: string;
  regulation_id: string;
  regulation_title_ar: string | null;
  article_label: string | null;
  article_number: string | null;
  page_start: number | null;
  page_end: number | null;
  official_source_url: string | null;
  chunk_text: string;
  /** Cosine similarity, 0 to 1 */
  score: number;
  /** raw/regulations/{regulator}/<file>.pdf */
  source_blob_path: string | null;
  regions: PdfRegion[];
}

interface Row {
  chunk_id: string;
  regulation_id: string;
  regulation_title_ar: string | null;
  article_label: string | null;
  article_number: string | null;
  page_start: number | null;
  page_end: number | null;
  official_source_url: string | null;
  chunk_text: string;
  score: number;
  source_blob_path: string | null;
  block_refs: unknown;
}

export async function searchRegulations(
  question: string,
  {
    topK = qaConfig.topK,
    minScore = qaConfig.minScore,
    regulationIds = null,
    signal,
  }: {
    topK?: number;
    minScore?: number;
    /** Search only these, or null for all */
    regulationIds?: string[] | null;
    signal?: AbortSignal;
  } = {},
): Promise<RegulationHit[]> {
  const vector = await embedQuery(question, signal);

  // Values always go in as params, never inside the SQL text.
  const rows = await query<Row>(
    `SELECT chunk_id, regulation_id, regulation_title_ar, article_label,
            article_number, page_start, page_end, official_source_url,
            chunk_text,
            1 - (embedding <=> $1::vector) AS score,
            metadata ->> 'source_blob_path' AS source_blob_path,
            coalesce(metadata -> 'block_refs', metadata -> 'block_refs_json') AS block_refs
     FROM rag.regulation_chunks
     WHERE version_status = 'current'
       AND metadata ->> 'indexable' = 'true'
       AND ($3::text[] IS NULL OR regulation_id = ANY($3::text[]))
     ORDER BY embedding <=> $1::vector, chunk_id
     LIMIT $2`,
    [`[${vector.join(",")}]`, topK, regulationIds],
  );

  return rows
    .map((row) => ({
      chunk_id: row.chunk_id,
      regulation_id: row.regulation_id,
      regulation_title_ar: row.regulation_title_ar,
      article_label: row.article_label,
      article_number: row.article_number,
      page_start: row.page_start,
      page_end: row.page_end,
      official_source_url: row.official_source_url,
      chunk_text: row.chunk_text,
      score: Number(row.score),
      source_blob_path: row.source_blob_path,
      regions: toRegions(row.block_refs),
    }))
    .filter((hit) => hit.score >= minScore);
}

interface BlockRef {
  page?: number;
  bbox_pt?: number[];
  page_width_pt?: number;
  page_height_pt?: number;
}

/** block_refs (stage 03) grouped by page. Stored as JSON or as JSON text. */
export function toRegions(blockRefs: unknown): PdfRegion[] {
  let refs = blockRefs;
  if (typeof refs === "string") {
    try {
      refs = JSON.parse(refs);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(refs)) return [];

  const pages = new Map<number, PdfRegion>();
  for (const ref of refs as BlockRef[]) {
    const box = ref?.bbox_pt;
    if (
      typeof ref?.page !== "number" ||
      !ref.page_width_pt ||
      !ref.page_height_pt ||
      !Array.isArray(box) ||
      box.length !== 4
    ) {
      continue;
    }
    const region = pages.get(ref.page) ?? {
      page: ref.page,
      page_width_pt: ref.page_width_pt,
      page_height_pt: ref.page_height_pt,
      bboxes: [],
    };
    region.bboxes.push([box[0], box[1], box[2], box[3]]);
    pages.set(ref.page, region);
  }
  return [...pages.values()].sort((a, b) => a.page - b.page);
}
