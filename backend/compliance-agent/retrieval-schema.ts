
import { z } from "zod";
import { DocumentTypeSchema } from "./schemas";

export const RetrievedEvidenceSchema = z.object({
  chunk_id: z.string(),
  regulation_id: z.string(),
  regulation_title_ar: z.string().nullable(),
  article_label: z.string().nullable(),
  article_number: z.string().nullable(),
  page_start: z.number().int().nullable(),
  page_end: z.number().int().nullable(),
  official_source_url: z.string().nullable(),
  version_status: z.string().nullable(),
  chunk_text: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable(),

  rank: z.number().int(),
  final_rank: z.number().int(),

  similarity_score: z.number().nullish(),
  keyword_score: z.number().nullish(),
  rrf_score: z.number().nullish(),
  semantic_rank: z.number().int().nullish(),
  keyword_rank: z.number().int().nullish(),
});

export const RetrievalOriginSchema = z.object({
  document_id: z.string(),
  path: z.enum(["clause", "requirement"]),
  clause_id: z.string().nullable(),
  requirement_id: z.string().nullable(),
});

export const RetrievalQuerySchema = z.object({
  query: z.string(),
  origins: z.array(RetrievalOriginSchema),
});

export const QueryEvidenceSchema = z.object({
  query_id: z.string(),
  query: RetrievalQuerySchema,
  results: z.array(RetrievedEvidenceSchema),
  seconds: z.number().nonnegative(),
  error: z.string().nullable(),
});

export const RetrievedClauseSchema = z.object({
  clause_id: z.string(),
  text: z.string(),
  page_number: z.number().int().positive(),
  page_numbers: z.array(z.number().int().positive()).optional(),
  // The provision word for word, as code found it on the page (null if not found)
  quote: z.string().nullish(),
  // The heading or sentence the statement depends on
  context: z.string().nullish(),
  // The extraction's kind label (obligation, risk, licence_scope, ...)
  kind: z.string().nullish(),
});

export const RegulatoryRequirementSchema = z.object({
  requirement_id: z.string(),
  text: z.string(),
  document_types: z.array(z.string()),
  source_text: z.string(),
  source_chunk_ids: z.array(z.string()),
});

export const DocumentRetrievalSchema = z.object({
  document_id: z.string(),
  document_type: DocumentTypeSchema,
  clauses: z.array(RetrievedClauseSchema),
  requirement_ids: z.array(z.string()),
  retrievals: z.array(QueryEvidenceSchema),
  issues: z.array(z.string()),
  // Statements left out of clause review by kind, e.g. { identity: 3 }. Not an
  // issue: requirement checks still read every page.
  skipped_statements: z.record(z.string(), z.number().int().nonnegative()).optional(),
});

export const ComplianceRetrievalResponseSchema = z.object({
  regulation_id: z.string(),
  requirements: z.array(RegulatoryRequirementSchema),
  documents: z.array(DocumentRetrievalSchema),
  issues: z.array(z.string()),
  // The chunks the requirements cite, read by their IDs rather than searched for
  source_chunks: z.array(RetrievedEvidenceSchema).optional(),
});

export type RetrievedEvidence = z.infer<
  typeof RetrievedEvidenceSchema
>;

export type RegulatoryRequirement = z.infer<
  typeof RegulatoryRequirementSchema
>;

export type DocumentRetrieval = z.infer<
  typeof DocumentRetrievalSchema
>;

export type ComplianceRetrievalResponse = z.infer<
  typeof ComplianceRetrievalResponseSchema
>;
