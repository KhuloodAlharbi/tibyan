// What is saved so that only the technically failed tasks have to run again,
// and how to tell whether the rest of that version can still be reused.
import "server-only";

import { createHash } from "node:crypto";

import { z } from "zod";

import { query } from "../db";
import { clauseReviewId } from "./clause-review";
import { llmSettings } from "../qa/config";
import type { AssessmentTask } from "./assessment/planner";
import {
  ASSESSMENT_BATCH_SCHEMA,
  ASSESSMENT_OUTPUT_SCHEMA,
  assessmentSystemPrompt,
  BATCH_ITEMS,
  statementReviewSystemPrompt,
} from "./assessment/prompts";
import {
  BATCH_FINDINGS,
  BATCH_OUTPUT_SCHEMA,
  STATEMENT_OUTPUT_SCHEMA,
  STATEMENT_PROMPT,
  GROUNDING_OUTPUT_SCHEMA,
  GROUNDING_PROMPT,
  OUTPUT_SCHEMA,
  SYSTEM_PROMPT,
} from "./assessment/verifier";
import { agentConfig, assessmentLimits } from "./config";
import {
  type ComplianceRetrievalResponse,
  RegulatoryRequirementSchema,
  RetrievedClauseSchema,
  RetrievedEvidenceSchema,
} from "./retrieval-schema";
import { DocumentTypeSchema, FindingSchema } from "./schemas";
import type { ComplianceAgentState } from "./state";

/**
 * Bump when the assessment code changes what a finding would be (planner,
 * evaluator, verifier or classification rules). Prompts, schemas, settings and
 * the model name are fingerprinted by themselves.
 */
export const ASSESSMENT_LOGIC_VERSION = "12";

const FingerprintSchema = z.object({
  /** The four submitted files */
  submission: z.string(),
  /** The text extracted from them */
  documents: z.string(),
  /** Every regulation passage a search can return */
  regulations: z.string(),
  /** Model, prompts, output schemas and settings of the assessment */
  assessment: z.string(),
  /** The retrieval service's code, models and cached requirements */
  retrieval: z.string(),
});
export type Fingerprint = z.infer<typeof FingerprintSchema>;

const TaskSchema = z.object({
  task_id: z.string(),
  requirement: RegulatoryRequirementSchema,
  document_type: DocumentTypeSchema,
  submitted_document_types: z.array(DocumentTypeSchema).optional(),
  document_id: z.string().nullable(),
  clauses: z.array(RetrievedClauseSchema),
  regulation_evidence: z.array(RetrievedEvidenceSchema),
  source_evidence: z.array(RetrievedEvidenceSchema),
  issues: z.array(z.string()),
  /** Assessed already: only its review has to run again */
  evaluated: FindingSchema.optional(),
});

export const RetryStateSchema = z.object({
  fingerprint: FingerprintSchema,
  /** Only the tasks that failed for a technical reason */
  tasks: z.array(TaskSchema).min(1),
  failed_queries: z.array(z.object({ query: z.string(), task_ids: z.array(z.string()) })),
});
export type RetryState = z.infer<typeof RetryStateSchema>;

/** Null when nothing failed, or when reuse could never be checked. */
export function retryState(
  fingerprint: Fingerprint | null,
  evidence: ComplianceRetrievalResponse,
  failed: AssessmentTask[],
): RetryState | null {
  if (!fingerprint || failed.length === 0) return null;
  const queries = new Map<string, Set<string>>();
  for (const document of evidence.documents) {
    for (const retrieval of document.retrievals) {
      if (retrieval.error === null) continue;
      const ids = queries.get(retrieval.query.query) ?? new Set<string>();
      for (const origin of retrieval.query.origins) {
        if (origin.path === "requirement") ids.add(`${origin.requirement_id}:${document.document_type}`);
        if (origin.path === "clause" && origin.clause_id) ids.add(`${clauseReviewId(origin.clause_id)}:${document.document_type}`);
      }
      queries.set(retrieval.query.query, ids);
    }
  }
  return {
    fingerprint,
    tasks: failed,
    failed_queries: [...queries].map(([text, ids]) => ({ query: text, task_ids: [...ids] })),
  };
}

const sha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// The same eligibility rule the retrieval service searches with.
const CORPUS = `SELECT count(*)::text AS passages, md5(coalesce(string_agg(md5(concat_ws('|',
    chunk_id, regulation_id, regulation_title_ar, article_label, article_number, page_start,
    page_end, official_source_url, chunk_text)), '' ORDER BY chunk_id), '')) AS digest
  FROM rag.regulation_chunks
  WHERE version_status = 'current' AND metadata ->> 'indexable' = 'true'`;

export function retrievalBaseUrl() {
  return (process.env.TIBYAN_RETRIEVAL_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
}

/** Null when any part cannot be established: nothing is reused then. */
export async function currentFingerprint(state: ComplianceAgentState): Promise<Fingerprint | null> {
  if (!state.submission_identity || state.document_contents.length === 0) return null;
  try {
    const [corpus] = await query<{ passages: string; digest: string }>(CORPUS);
    const response = await fetch(`${retrievalBaseUrl()}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const health = response.ok ? ((await response.json()) as { compliance_fingerprint?: unknown }) : {};
    if (!corpus || typeof health.compliance_fingerprint !== "string" || !health.compliance_fingerprint) return null;
    const { model, baseUrl } = llmSettings();
    return {
      submission: state.submission_identity,
      documents: sha([...state.document_contents]
        .sort((a, b) => String(a.ref).localeCompare(String(b.ref)))
        .map(({ ref, pages }) => ({ ref, pages }))),
      regulations: `${corpus.passages}:${corpus.digest}`,
      assessment: sha([
        ASSESSMENT_LOGIC_VERSION, model, baseUrl, agentConfig,
        assessmentSystemPrompt(state.input.language), ASSESSMENT_OUTPUT_SCHEMA, SYSTEM_PROMPT, OUTPUT_SCHEMA,
        GROUNDING_PROMPT, GROUNDING_OUTPUT_SCHEMA, statementReviewSystemPrompt(state.input.language),
        STATEMENT_PROMPT, STATEMENT_OUTPUT_SCHEMA,
        // Not how many run at once: that changes no answer.
        assessmentLimits().batchSize, BATCH_ITEMS, ASSESSMENT_BATCH_SCHEMA, BATCH_FINDINGS, BATCH_OUTPUT_SCHEMA,
      ]),
      retrieval: health.compliance_fingerprint,
    };
  } catch {
    return null;
  }
}

const CHANGES = {
  submission: "SUBMISSION_CHANGED",
  documents: "DOCUMENTS_CHANGED",
  regulations: "REGULATIONS_CHANGED",
  assessment: "ASSESSMENT_CONFIG_CHANGED",
  retrieval: "RETRIEVAL_CONFIG_CHANGED",
} as const;

/** The first thing that differs, or null if the saved work can be reused. */
export function incompatibility(saved: Fingerprint, current: Fingerprint) {
  const key = (Object.keys(CHANGES) as (keyof Fingerprint)[]).find((name) => saved[name] !== current[name]);
  return key ? CHANGES[key] : null;
}
