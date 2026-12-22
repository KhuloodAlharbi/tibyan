
import { z } from "zod";

import { RetrievalTraceSchema } from "./trace";

// Agent input
export const AgentInputSchema = z.object({
  request_id: z.string().regex(/^REQ-\d{1,9}$/),
  language: z.enum(["ar", "en"]).default("ar"),
});

// Required document types
export const DocumentTypeSchema = z.enum([
  "contract",
  "risk_assessment",
  "commercial_registration",
  "practice_license",
]);

// Document processing status
export const DocumentStatusSchema = z.enum([
  "ready",
  "missing",
  "processing",
  "failed",
]);

// Requirement assessment status
export const AssessmentStatusSchema = z.enum([
  "compliant",
  "non_compliant",
  "partially_compliant",
  "insufficient_evidence",
  "not_applicable",
]);

export const SeveritySchema = z.enum([
  "high",
  "medium",
  "low",
]);

// Evidence from submitted documents
export const DocumentEvidenceSchema = z.object({
  document_type: DocumentTypeSchema,
  document_ref: z.string(),
  page: z.number().int().positive(),
  text: z.string().min(1),
  boxes: z.array(
    z.tuple([
      z.number(),
      z.number(),
      z.number(),
      z.number(),
    ])
  ).default([]),
  // Whether the quote is one extracted clause or the text of a whole page
  scope: z.enum(["clause", "page"]).optional(),
});

// Evidence from regulations
export const RegulationEvidenceSchema = z.object({
  chunk_id: z.string(),
  regulation_id: z.string(),
  regulation_title: z.string(),
  article_label: z.string().nullable(),
  article_number: z.string().nullable().optional(),
  page_start: z.number().int().nullable(),
  page_end: z.number().int().nullable(),
  official_source_url: z.string().nullable(),
  text: z.string().min(1),
});

// What the second review checks, each on its own
export const CheckNameSchema = z.enum([
  "evidence", "requirement", "status", "gap", "severity", "applicability", "materiality",
  // Statement reviews: is the statement in the document, does a cited article
  // govern it, and does the verdict follow from that article
  "statement_in_document", "article_governs_topic", "verdict_matches_article",
]);

export const VerificationCheckSchema = z.object({
  check: CheckNameSchema,
  // uncertain: the reviewer could not tell (saved since the assessment-accuracy work)
  result: z.enum(["passed", "failed", "uncertain", "not_run"]),
  // Why it failed
  reason: z.string().nullable(),
});

// What the second review said about a finding's evidence
export const VerificationSchema = z.object({
  // skipped: there was no conclusion to verify
  status: z.enum(["verified", "rejected", "skipped"]),
  reason_code: z.string().nullable(),
  // The verifier's own explanation, when it disagreed
  reason: z.string().nullable(),
  // Not kept by older versions
  checks: z.array(VerificationCheckSchema).optional(),
  // The severity the review disputed; never presented as the finding's own
  proposed_severity: SeveritySchema.nullable().optional(),
  // REVIEWER_DISPUTED: what the evaluator concluded, kept for the officer and
  // never presented as the finding's own status or gap
  proposed_status: AssessmentStatusSchema.optional(),
  proposed_gap: z.string().nullable().optional(),
});

// Whether the cited regulation chunks really impose the extracted requirement
export const GroundingSchema = z.enum(["supported", "unsupported", "uncertain"]);

// Whether an established gap is something absent or something contradictory
export const GapTypeSchema = z.enum(["missing_provision", "conflict"]);

// Individual compliance finding
export const FindingSchema = z.object({
  finding_id: z.string(),
  requirement_id: z.string(),
  requirement: z.string(),
  document_type: DocumentTypeSchema,
  status: AssessmentStatusSchema,
  severity: SeveritySchema.nullable(),
  observation: z.string(),
  gap: z.string().nullable(),
  // Absent without a gap, and on versions saved before it existed
  gap_type: GapTypeSchema.optional(),
  // A missing textual provision, checked against every readable extracted page.
  // The pages are internal review context, not quotations of a missing clause.
  absence_review: z.literal(true).optional(),
  // A clause review whose statement no retrieved article governs. Status is
  // not_applicable and there is no regulation evidence.
  no_applicable_rule: z.literal(true).optional(),
  document_evidence: z.array(DocumentEvidenceSchema),
  regulation_evidence: z.array(RegulationEvidenceSchema),
  verification: VerificationSchema.optional(),
  // Absent on clause reviews, fallbacks and versions saved before it existed
  grounding: GroundingSchema.optional(),
  // The evaluator's reading of what the governing provision requires
  rule_basis: z.string().optional(),
  // What only an official source can settle; the finding then needs officer review
  confirmation_needed: z.string().optional(),
});

// Actionable recommendation
export const RecommendationSchema = z.object({
  recommendation_id: z.string().min(1),
  finding_id: z.string().min(1),
  action: z.string().trim().min(1),
  rationale: z.string().trim().min(1),
  // Null while the gap's severity awaits officer review
  priority: SeveritySchema.nullable(),
  regulation_chunk_ids: z.array(z.string().min(1)).min(1),
});

// Document readiness
export const DocumentReadinessSchema = z.object({
  document_type: DocumentTypeSchema,
  status: DocumentStatusSchema,
  pages_read: z.number().int().nonnegative(),
  reason: z.string().nullable(),
});

// Request details shown in the report
export const RequestInfoSchema = z.object({
  title: z.string(),
  provider_name: z.string(),
  request_date: z.string(),
  submitted_at: z.string().nullable(),
});

// How a version after the first was produced
export const MadeBySchema = z.object({
  mode: z.enum(["selective", "full"]),
  from_version: z.number().int().positive(),
  retried: z.number().int().nonnegative(),
  carried: z.number().int().nonnegative(),
  // Why a requested selective retry became a full reassessment
  fallback: z.string().nullable(),
});

// The model's prose about a finished assessment. Each paragraph names the
// items it explains, so code can attach their status, severity and citations.
// The written analysis: markdown whose [1] and [D1] markers point, in order, to
// these regulation passages and submitted-document pages.
export const FinalAssessmentSchema = z.object({
  markdown: z.string(),
  sources: z.array(z.string()),
  documents: z.array(z.object({ ref: z.string(), page: z.number() })),
  // Exact saved findings represented in the written analysis. Older texts lack this.
  gap_finding_ids: z.array(z.string()).optional(),
  // Which section explains which result, by the key the page lists it under
  sections: z.array(z.object({
    section: z.enum(["gaps", "missing", "met", "review"]),
    items: z.array(z.string()),
  })).optional(),
});

// What an assessment saw, saved with it so a report can be made later
export const AssessmentContextSchema = z.object({
  request: RequestInfoSchema.nullable(),
  documents: z.array(DocumentReadinessSchema),
  limitations: z.array(z.string()),
  errors: z.array(z.string()),
  // What this assessment did not cover
  coverage: z.object({
    // Extracted by the retrieval service and discarded as unverifiable
    rejected_requirements: z.array(z.string()),
    document_issues: z.array(z.object({ document_type: DocumentTypeSchema, issues: z.array(z.string()) })),
    // Accepted requirements that could not be assessed
    not_assessed: z.array(z.object({
      requirement_id: z.string(),
      requirement: z.string(),
      document_type: DocumentTypeSchema.nullable(),
      reason: z.string(),
      // The regulation passages a requirement with no finding came from
      sources: z.array(RegulationEvidenceSchema).optional(),
    })),
  }).optional(),
  // The failed tasks of a partial assessment; validated by retry-state.ts
  retry: z.looseObject({ tasks: z.array(z.unknown()) }).optional(),
  made_by: MadeBySchema.optional(),
  // An unreadable shape loses only the text, never the rest of the context
  final_assessment: FinalAssessmentSchema.optional().catch(undefined),
  // IDs, pages and ranks of what retrieval returned (trace.ts); no text
  trace: RetrievalTraceSchema.optional().catch(undefined),
  narrative_failed: z.boolean().optional(),
  // When the findings were saved, while their analysis is still being written
  narrative_pending: z.string().optional(),
  // Versions saved before final_assessment: one sentence per finding
  narrative: z.array(z.object({ finding_id: z.string(), text: z.string() })).optional(),
});

// Final report
export const ComplianceReportSchema = z.object({
  request: RequestInfoSchema.nullable(),
  statistics_summary: z.string(),
  // Who wrote the executive summary, and why the LLM one wasn't used
  summary_source: z.enum(["llm", "deterministic"]),
  summary_error: z.string().nullable(),
  schema_version: z.literal("1.0"),
  report_id: z.string(),
  request_id: z.string(),
  generated_at: z.string(),
  language: z.enum(["ar", "en"]),
  review_status: z.literal("pending_review"),
  executive_summary: z.string(),
  documents: z.array(DocumentReadinessSchema),
  findings: z.array(FindingSchema),
  recommendations: z.array(RecommendationSchema),
  limitations: z.array(z.string()),
  // What was not covered, and whether this is a draft of a partial assessment
  coverage: AssessmentContextSchema.shape.coverage,
  incomplete: z.boolean().optional(),
  made_by: MadeBySchema.optional(),
});

// TypeScript types
export type AgentInput = z.infer<typeof AgentInputSchema>;
export type DocumentType = z.infer<typeof DocumentTypeSchema>;
export type DocumentReadiness = z.infer<typeof DocumentReadinessSchema>;
export type Finding = z.infer<typeof FindingSchema>;
export type Recommendation = z.infer<typeof RecommendationSchema>;
export type ComplianceReport = z.infer<typeof ComplianceReportSchema>;
export type RequestInfo = z.infer<typeof RequestInfoSchema>;
export type AssessmentContext = z.infer<typeof AssessmentContextSchema>;
export type MadeBy = z.infer<typeof MadeBySchema>;
export type FinalAssessment = z.infer<typeof FinalAssessmentSchema>;
export type RegulationEvidence = z.infer<typeof RegulationEvidenceSchema>;
export type NotAssessed = NonNullable<AssessmentContext["coverage"]>["not_assessed"][number];

/** The requirement itself could not be traced to its regulation chunks. */
export function groundingUnconfirmed(finding: Finding): boolean {
  return finding.grounding !== undefined && finding.grounding !== "supported";
}

/** A confirmed gap whose severity the review disputed. */
export function needsSeverityReview(finding: Finding): boolean {
  return (finding.status === "non_compliant" || finding.status === "partially_compliant")
    && finding.severity === null
    && finding.verification?.reason_code === "SEVERITY_DISAGREEMENT";
}

// Undecided severities come right after high, so they are not buried.
const SEVERITY_ORDER = { high: 0, review: 1, medium: 2, low: 3 };

/** Every finding with an identified gap, most severe first. */
export function gapsBySeverity(findings: Finding[]): Finding[] {
  return findings
    .filter((finding) => finding.status === "non_compliant" || finding.status === "partially_compliant")
    .sort((a, b) => SEVERITY_ORDER[a.severity ?? "review"] - SEVERITY_ORDER[b.severity ?? "review"]);
}

/** Drops the internal citation IDs a model sometimes writes into its prose. */
export function withoutIds(text: string): string {
  const id = String.raw`(?:CH-[0-9a-f]{8,}|D-\d+)`;
  return text
    // "(D-4)" or "[CH-…, D-2]", brackets and all
    .replace(new RegExp(String.raw`\s*[(\[（]\s*${id}(?:\s*[,،]\s*${id})*\s*[)\]）]`, "g"), "")
    .replace(/\s*\bCH-[0-9a-f]{8,}\b/g, "");
}
