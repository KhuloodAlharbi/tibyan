// Regulation search over rag.regulation_chunks (PostgreSQL + pgvector).
//
// One function, `searchRegulations`, so it can later be swapped for the
// team's search + reranker without touching the API route.
// Hybrid, like the retrieval notebook: exact cosine search for the question
// and each rewritten query, plus a keyword search (PostgreSQL full text,
// Arabic stemming), fused with Reciprocal Rank Fusion. Current and indexable
// chunks only.

import "server-only";

import { query } from "@backend/db";

import { qaConfig } from "./config";
import { embedQueries } from "./embed";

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
  /** Best cosine similarity to the question or a rewrite, 0 to 1 */
  score: number;
  /** raw/regulations/{regulator}/<file>.pdf, as the pipeline recorded it */
  source_blob_path: string | null;
  /** The PDF in storage: the original file name in the same folder */
  file: string | null;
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
  source_file: string | null;
  block_refs: unknown;
  document_id: string | null;
  chunk_index: number | null;
}

const COLUMNS = `chunk_id, regulation_id, regulation_title_ar, article_label,
  article_number, page_start, page_end, official_source_url, chunk_text,
  metadata ->> 'source_blob_path' AS source_blob_path,
  metadata ->> 'source_file' AS source_file,
  coalesce(metadata -> 'block_refs', metadata -> 'block_refs_json') AS block_refs,
  metadata ->> 'document_id' AS document_id,
  (metadata ->> 'chunk_index')::int AS chunk_index`;

const ELIGIBLE = `version_status = 'current'
  AND metadata ->> 'indexable' = 'true'
  AND ($3::text[] IS NULL OR regulation_id = ANY($3::text[]))`;

/** Candidates per list before fusion */
const POOL = 30;
/** Reciprocal Rank Fusion constant, as in the notebook */
const RRF_K = 60;

export async function searchRegulations(
  question: string,
  {
    topK = qaConfig.topK,
    minScore = qaConfig.minScore,
    regulationIds = null,
    extraQueries = [],
    signal,
  }: {
    topK?: number;
    minScore?: number;
    /** Search only these, or null for all */
    regulationIds?: string[] | null;
    /** The question in other words (for example the regulations' terms) */
    extraQueries?: string[];
    signal?: AbortSignal;
  } = {},
): Promise<RegulationHit[]> {
  const queries = [question, ...extraQueries];
  const vectors = (await embedQueries(queries, signal)).map(
    (v) => `[${v.join(",")}]`,
  );

  // Values always go in as params, never inside the SQL text.
  const semantic = vectors.map((vector) =>
    query<Row>(
      `SELECT ${COLUMNS}, 1 - (embedding <=> $1::vector) AS score
       FROM rag.regulation_chunks
       WHERE ${ELIGIBLE}
       ORDER BY embedding <=> $1::vector, chunk_id
       LIMIT $2`,
      [vector, POOL, regulationIds],
    ).then((rows) => rows.filter((row) => Number(row.score) >= minScore)),
  );

  // Any of the words, ranked by how often and how close together they are.
  const keyword = query<Row>(
    `WITH q AS (
       SELECT to_tsquery('arabic',
         replace(plainto_tsquery('arabic', $4)::text, ' & ', ' | ')) AS terms
     )
     SELECT ${COLUMNS}, 1 - (embedding <=> $1::vector) AS score
     FROM rag.regulation_chunks, q
     WHERE ${ELIGIBLE}
       AND to_tsvector('arabic', chunk_text) @@ q.terms
     ORDER BY ts_rank_cd(to_tsvector('arabic', chunk_text), q.terms) DESC, chunk_id
     LIMIT $2`,
    [vectors[0], POOL, regulationIds, queries.join(" ")],
  );

  const lists = await Promise.all([...semantic, keyword]);

  const fused = new Map<string, { row: Row; rrf: number; score: number }>();
  for (const rows of lists) {
    rows.forEach((row, i) => {
      const entry = fused.get(row.chunk_id) ?? { row, rrf: 0, score: 0 };
      entry.rrf += 1 / (RRF_K + i + 1);
      entry.score = Math.max(entry.score, Number(row.score));
      fused.set(row.chunk_id, entry);
    });
  }

  const top = [...fused.values()]
    .sort(
      (a, b) => b.rrf - a.rrf || a.row.chunk_id.localeCompare(b.row.chunk_id),
    )
    .slice(0, topK);

  const rows = await withFollowingChunks(top.map(({ row }) => row));
  return rows.map((row, i) => ({
    chunk_id: row.chunk_id,
    regulation_id: row.regulation_id,
    regulation_title_ar: row.regulation_title_ar,
    article_label: row.article_label,
    article_number: row.article_number,
    page_start: row.page_start,
    page_end: row.page_end,
    official_source_url: row.official_source_url,
    chunk_text: row.chunk_text,
    score: top[i].score,
    source_blob_path: row.source_blob_path,
    file: storedFile(row),
    regions: toRegions(row.block_refs),
  }));
}

/**
 * The pipeline records source_blob_path with a hash added to the name
 * (<name>_92cc8c22.pdf), but the PDF is stored under its original name
 * (source_file) in that folder.
 */
function storedFile(row: Row) {
  const path = row.source_blob_path;
  const name = row.source_file;
  if (!path) return null;
  if (!name || name.includes("/") || !/\.pdf$/i.test(name)) return path;
  return `${path.slice(0, path.lastIndexOf("/") + 1)}${name}`;
}

/** "...as follows:" with the list in the next chunk */
const ENDS_WITH_LEAD_IN = /[:：]\s*$/;
/** At most this many following chunks are added to one */
const MAX_FOLLOWING = 2;

/**
 * A chunk that ends with ":" (a section intro: "على النحو الآتي:") gets the
 * next chunks of the same document added, so the list it introduces is
 * there for the model and the reader. Their boxes are added too.
 */
async function withFollowingChunks(rows: Row[]): Promise<Row[]> {
  const cut = rows.filter(
    (row) =>
      ENDS_WITH_LEAD_IN.test(row.chunk_text) &&
      row.document_id &&
      row.chunk_index !== null,
  );
  if (cut.length === 0) return rows;

  const next = await query<Row>(
    `SELECT ${COLUMNS}, 0 AS score
     FROM rag.regulation_chunks c
     JOIN unnest($1::text[], $2::int[]) AS want(document_id, chunk_index)
       ON c.metadata ->> 'document_id' = want.document_id
      AND (c.metadata ->> 'chunk_index')::int
          BETWEEN want.chunk_index + 1 AND want.chunk_index + $3
     WHERE version_status = 'current'
     ORDER BY (c.metadata ->> 'chunk_index')::int`,
    [
      cut.map((row) => row.document_id),
      cut.map((row) => row.chunk_index),
      MAX_FOLLOWING,
    ],
  );

  return rows.map((row) => {
    if (!cut.includes(row)) return row;
    const merged = { ...row, block_refs: blockRefs(row.block_refs) };
    for (let k = 1; k <= MAX_FOLLOWING; k++) {
      const following = next.find(
        (n) =>
          n.document_id === row.document_id &&
          n.chunk_index === row.chunk_index! + k,
      );
      if (!following) break;
      merged.chunk_text = `${merged.chunk_text}\n\n${following.chunk_text}`;
      merged.page_end = following.page_end ?? merged.page_end;
      merged.block_refs = [
        ...(merged.block_refs as unknown[]),
        ...blockRefs(following.block_refs),
      ];
      // Stop once the list is closed (the added chunk doesn't end with ":").
      if (!ENDS_WITH_LEAD_IN.test(following.chunk_text)) break;
    }
    return merged;
  });
}

function blockRefs(value: unknown): unknown[] {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
}

interface BlockRef {
  page?: number;
  bbox_pt?: number[];
  page_width_pt?: number;
  page_height_pt?: number;
}

/** block_refs (stage 03) grouped by page. Stored as JSON or as JSON text. */
export function toRegions(value: unknown): PdfRegion[] {
  const refs = blockRefs(value);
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
