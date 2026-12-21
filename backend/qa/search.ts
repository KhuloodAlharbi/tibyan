// Regulation search. The Python service (backend/app) ranks the passages; if it
// isn't running, the same table is searched from here instead. PDF resolution
// and continuation handling stay here.
import "server-only";

import { query } from "../db";
import { z } from "zod";

import { logEvent } from "../logs";
import { qaConfig } from "./config";
import { embedQueries } from "./embed";
import { rewriteQuestion } from "./rewrite";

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
  final_rank: number;
  rrf_score: number | null;
  similarity_score?: number | null;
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

const evidence = z.object({
  chunk_id: z.string(),
  regulation_id: z.string(),
  regulation_title_ar: z.string().nullable(),
  article_label: z.string().nullable(),
  article_number: z.string().nullable(),
  page_start: z.number().int().nullable(),
  page_end: z.number().int().nullable(),
  official_source_url: z.string().nullable(),
  chunk_text: z.string(),
  final_rank: z.number().int().positive(),
  rrf_score: z.number().nullable(),
  similarity_score: z.number().nullish(),
  metadata: z
    .object({
      source_blob_path: z.string().nullish(),
      source_file: z.string().nullish(),
      document_id: z.string().nullish(),
      chunk_index: z
        .union([z.number().int(), z.string().regex(/^\d+$/).transform(Number)])
        .nullish(),
      block_refs: z.unknown().optional(),
      block_refs_json: z.unknown().optional(),
    })
    .nullable(),
});

const retrievalResponse = z.object({ hits: z.array(evidence) });

/** Candidates per retrieval method before fusion */
const POOL = 30;
/** Reciprocal Rank Fusion constant, the same as the Python service */
const RRF_K = 60;

interface Scores {
  final_rank: number;
  rrf_score: number | null;
  similarity_score?: number | null;
}
type Passage = Row & Scores;

interface SearchOptions {
  topK: number;
  regulationIds: string[] | null;
  signal?: AbortSignal;
}

/** Passages from the Python service, or null if it can't be reached. */
async function searchService(
  question: string,
  { topK, regulationIds, signal }: SearchOptions,
): Promise<Passage[] | null> {
  const base = process.env.TIBYAN_RETRIEVAL_URL || "http://127.0.0.1:8000";
  let response: Response;
  try {
    response = await fetch(`${base.replace(/\/+$/, "")}/retrieve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question,
        top_k: topK,
        semantic_k: POOL,
        keyword_k: POOL,
        regulation_ids: regulationIds,
      }),
      cache: "no-store",
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
  if (!response.ok) {
    throw new Error(`Retrieval returned HTTP ${response.status}`);
  }

  const parsed = retrievalResponse.safeParse(
    await response.json().catch(() => null),
  );
  if (!parsed.success) throw new Error("Invalid retrieval response");

  return parsed.data.hits
    .sort((a, b) => a.final_rank - b.final_rank)
    .map(({ metadata, ...hit }) => ({
      ...hit,
      source_blob_path: metadata?.source_blob_path ?? null,
      source_file: metadata?.source_file ?? null,
      block_refs: metadata?.block_refs ?? metadata?.block_refs_json,
      document_id: metadata?.document_id ?? null,
      chunk_index: metadata?.chunk_index ?? null,
    }));
}

const ELIGIBLE = `version_status = 'current'
  AND metadata ->> 'indexable' = 'true'
  AND ($3::text[] IS NULL OR regulation_id = ANY($3::text[]))`;

/**
 * Without the Python service: cosine search for the question and its rewrites,
 * plus PostgreSQL full-text search, fused with Reciprocal Rank Fusion.
 */
async function searchDatabase(
  question: string,
  { topK, regulationIds, signal }: SearchOptions,
): Promise<Passage[]> {
  type Scored = Row & { score: number };
  const queries = [question, ...(await rewriteQuestion(question, signal))];
  const vectors = (await embedQueries(queries, signal)).map(
    (v) => `[${v.join(",")}]`,
  );

  // Values always go in as params, never inside the SQL text.
  const semantic = vectors.map((vector) =>
    query<Scored>(
      `SELECT ${COLUMNS}, 1 - (embedding <=> $1::vector) AS score
       FROM rag.regulation_chunks
       WHERE ${ELIGIBLE}
       ORDER BY embedding <=> $1::vector, chunk_id
       LIMIT $2`,
      [vector, POOL, regulationIds],
    ).then((rows) =>
      rows.filter((row) => Number(row.score) >= qaConfig.minScore),
    ),
  );

  // Any of the words, ranked by how often and how close together they are.
  const keyword = query<Scored>(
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

  const fused = new Map<string, { row: Row; rrf: number; score: number }>();
  for (const rows of await Promise.all([...semantic, keyword])) {
    rows.forEach(({ score, ...row }, i) => {
      const entry = fused.get(row.chunk_id) ?? { row, rrf: 0, score: 0 };
      entry.rrf += 1 / (RRF_K + i + 1);
      entry.score = Math.max(entry.score, Number(score));
      fused.set(row.chunk_id, entry);
    });
  }

  return [...fused.values()]
    .sort(
      (a, b) => b.rrf - a.rrf || a.row.chunk_id.localeCompare(b.row.chunk_id),
    )
    .slice(0, topK)
    .map(({ row, rrf, score }, i) => ({
      ...row,
      final_rank: i + 1,
      rrf_score: rrf,
      similarity_score: score,
    }));
}

export async function searchRegulations(
  question: string,
  {
    topK = qaConfig.topK,
    regulationIds = null,
    signal,
  }: Partial<SearchOptions> = {},
): Promise<RegulationHit[]> {
  const retrievalStart = performance.now();
  const options = { topK, regulationIds, signal };
  let ranked = await searchService(question, options);
  if (!ranked) {
    console.warn("[qa] Python search isn't running: using the built-in search");
    ranked = await searchDatabase(question, options);
  }
  const followingStart = performance.now();
  const rows = await withFollowingChunks(ranked);
  void logEvent("rag", "chatbot.passages", {
    retrieval_ms: Math.round(followingStart - retrievalStart),
    following_chunks_ms: Math.round(performance.now() - followingStart),
    hits: ranked.length,
    passages: rows.length,
  });
  if (process.env.NODE_ENV !== "production") {
    console.info(
      `[qa] retrieval_api=${(followingStart - retrievalStart).toFixed(1)}ms ` +
        `following_chunks=${(performance.now() - followingStart).toFixed(1)}ms`,
    );
  }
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
    final_rank: ranked[i].final_rank,
    rrf_score: ranked[i].rrf_score,
    similarity_score: ranked[i].similarity_score ?? null,
    source_blob_path: row.source_blob_path,
    file: storedFile(row),
    regions: toRegions(row.block_refs),
  }));
}

/**
 * Several searches at once. The first query is the officer's question: its
 * passages always stay, then come the best of the others.
 */
export async function searchForDocuments(
  queries: string[],
  options: Partial<SearchOptions> = {},
): Promise<RegulationHit[]> {
  const lists = await Promise.all(
    queries.map((text, i) =>
      searchRegulations(text, { ...options, topK: i === 0 ? 8 : 5 }),
    ),
  );
  const fused = new Map<string, { hit: RegulationHit; rrf: number }>();
  for (const hit of lists.slice(1).flat()) {
    const entry = fused.get(hit.chunk_id) ?? { hit, rrf: 0 };
    entry.rrf += 1 / (RRF_K + hit.final_rank);
    fused.set(hit.chunk_id, entry);
  }
  const own = lists[0];
  const others = [...fused.values()]
    .sort((x, y) => y.rrf - x.rrf)
    .map(({ hit }) => hit)
    .filter((hit) => !own.some((x) => x.chunk_id === hit.chunk_id));
  return [...own, ...others.slice(0, 8)];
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

/** Each passage's PDF and where to highlight it, for passages saved without them. */
export async function chunkLayouts(chunkIds: string[]) {
  if (chunkIds.length === 0) return new Map<string, { file: string | null; regions: PdfRegion[] }>();
  const rows = await query<Row>(
    `SELECT ${COLUMNS} FROM rag.regulation_chunks WHERE chunk_id = ANY($1::text[])`,
    [chunkIds],
  );
  return new Map(
    rows.map((row) => [row.chunk_id, { file: storedFile(row), regions: toRegions(row.block_refs) }]),
  );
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
async function withFollowingChunks(rows: Passage[]): Promise<Passage[]> {
  const cut = rows.filter(
    (row) =>
      ENDS_WITH_LEAD_IN.test(row.chunk_text) &&
      row.document_id &&
      row.chunk_index !== null,
  );
  if (cut.length === 0) return rows;

  const next = await query<Row>(
    `SELECT ${COLUMNS}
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
