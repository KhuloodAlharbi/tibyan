// A compact record of what retrieval gave the assessment: which statements were
// reviewed on which pages, which queries were run for them, and which
// regulation chunks came back at which rank. IDs, pages and ranks only: no
// document or regulation text, so it is safe to keep after the run.
//
// The running checkpoint holds the full evidence but is deleted on completion;
// this is what stays, so a finished run can still be traced (and scored).

import { z } from "zod";

import type { ComplianceRetrievalResponse } from "./retrieval-schema";

export const TRACE_VERSION = 1;

export const RetrievalTraceSchema = z.object({
  version: z.number().int(),
  regulation_id: z.string(),
  issues: z.array(z.string()),
  requirements: z.array(z.object({
    requirement_id: z.string(),
    document_types: z.array(z.string()),
    source_chunk_ids: z.array(z.string()),
  })),
  documents: z.array(z.object({
    document_type: z.string(),
    document_id: z.string(),
    requirement_ids: z.array(z.string()),
    issues: z.array(z.string()),
    skipped_statements: z.record(z.string(), z.number()).optional(),
    clauses: z.array(z.object({ clause_id: z.string(), pages: z.array(z.number().int()), kind: z.string().nullish() })),
    queries: z.array(z.object({
      query_id: z.string(),
      // [path, clause or requirement id] for each item the query was made for
      origins: z.array(z.tuple([z.enum(["clause", "requirement"]), z.string().nullable()])),
      error: z.string().nullable(),
      // [chunk_id, final_rank] in rank order
      hits: z.array(z.tuple([z.string(), z.number().int()])),
    })),
  })),
});

export type RetrievalTrace = z.infer<typeof RetrievalTraceSchema>;

/** The trace of one retrieval response. Pure: never reads text into the result. */
export function retrievalTrace(evidence: ComplianceRetrievalResponse): RetrievalTrace {
  return {
    version: TRACE_VERSION,
    regulation_id: evidence.regulation_id,
    issues: evidence.issues,
    requirements: evidence.requirements.map(({ requirement_id, document_types, source_chunk_ids }) =>
      ({ requirement_id, document_types, source_chunk_ids })),
    documents: evidence.documents.map((document) => ({
      document_type: document.document_type,
      document_id: document.document_id,
      requirement_ids: document.requirement_ids,
      issues: document.issues,
      ...(document.skipped_statements ? { skipped_statements: document.skipped_statements } : {}),
      clauses: document.clauses.map((clause) => ({
        clause_id: clause.clause_id,
        pages: clause.page_numbers?.length ? clause.page_numbers : [clause.page_number],
        // The extraction's label only, never the statement.
        ...(clause.kind ? { kind: clause.kind } : {}),
      })),
      queries: document.retrievals.map((retrieval) => ({
        query_id: retrieval.query_id,
        origins: retrieval.query.origins.map((origin) =>
          [origin.path, origin.path === "clause" ? origin.clause_id : origin.requirement_id] as const),
        error: retrieval.error,
        hits: [...retrieval.results]
          .sort((a, b) => a.final_rank - b.final_rank)
          .map((hit) => [hit.chunk_id, hit.final_rank] as const),
      })),
    })),
  } as RetrievalTrace;
}
