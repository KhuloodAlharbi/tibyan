
import { z } from "zod";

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
});

// Evidence from regulations
export const RegulationEvidenceSchema = z.object({
  chunk_id: z.string(),
  regulation_id: z.string(),
  regulation_title: z.string(),
  article_label: z.string().nullable(),
  page_start: z.number().int().nullable(),
  page_end: z.number().int().nullable(),
  official_source_url: z.string().nullable(),
  text: z.string().min(1),
});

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
  document_evidence: z.array(DocumentEvidenceSchema),
  regulation_evidence: z.array(RegulationEvidenceSchema),
});

// Actionable recommendation
export const RecommendationSchema = z.object({
  recommendation_id: z.string().min(1),
  finding_id: z.string().min(1),
  action: z.string().trim().min(1),
  rationale: z.string().trim().min(1),
  priority: SeveritySchema,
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
});

// TypeScript types
export type AgentInput = z.infer<typeof AgentInputSchema>;
export type DocumentType = z.infer<typeof DocumentTypeSchema>;
export type DocumentReadiness = z.infer<typeof DocumentReadinessSchema>;
export type Finding = z.infer<typeof FindingSchema>;
export type Recommendation = z.infer<typeof RecommendationSchema>;
export type ComplianceReport = z.infer<typeof ComplianceReportSchema>;

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 };

/** Every finding with an identified gap, most severe first. */
export function gapsBySeverity(findings: Finding[]): Finding[] {
  return findings
    .filter((finding) => finding.status === "non_compliant" || finding.status === "partially_compliant")
    .sort((a, b) => SEVERITY_ORDER[a.severity ?? "low"] - SEVERITY_ORDER[b.severity ?? "low"]);
}
