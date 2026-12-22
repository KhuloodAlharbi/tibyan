// What the compliance conversation shows. Shared by the page and the server.
import type { z } from "zod";

import type { CoverageSummary, Outcome } from "./coverage";
import type { OfficerReview } from "./officer-review";
import type { Progress } from "./progress";
import type { AssessmentStatusSchema, DocumentType, FinalAssessment, MadeBy, SeveritySchema } from "./schemas";

type Status = z.infer<typeof AssessmentStatusSchema>;
type Severity = z.infer<typeof SeveritySchema>;

/** What a finding rests on, and whether that was verified */
export interface FindingEvidence {
  verification: {
    /** unknown: saved before verification results were kept */
    status: "verified" | "rejected" | "skipped" | "unknown";
    /** Why it was rejected, from code */
    summary: string | null;
    /** The verifier's own words */
    reason: string | null;
    /** Empty for versions saved before checks were kept */
    checks: {
      check: "evidence" | "requirement" | "status" | "gap" | "severity" | "applicability" | "materiality"
        | "statement_in_document" | "article_governs_topic" | "verdict_matches_article";
      result: "passed" | "failed" | "uncertain" | "not_run";
      reason: string | null;
    }[];
  };
  documents: {
    /** "REQ-035/contract" */
    ref: string;
    page: number;
    text: string;
    boxes: [number, number, number, number][];
    scope: "clause" | "page";
  }[];
  regulations: {
    id: string;
    title: string;
    article: string | null;
    articleNumber: string | null;
    pageStart: number | null;
    pageEnd: number | null;
    /** Only http(s) links are passed on */
    url: string | null;
    text: string;
    /** The regulation PDF and where to highlight the passage in it */
    file: string | null;
    regions: { page: number; page_width_pt: number; page_height_pt: number; bboxes: [number, number, number, number][] }[];
  }[];
}

/** What one requirement's check against one document came to */
export interface AssessmentCard {
  findingId: string | null;
  document: DocumentType | null;
  outcome: Outcome;
  status: Status | null;
  severity: Severity | null;
  /** A confirmed gap whose severity the officer has to decide */
  severityReview: boolean;
  /** What the assessment proposed before the review disputed it */
  proposedSeverity: Severity | null;
  /** The gap, the observation, or why there is no conclusion */
  detail: string;
  /** What the document states, when `detail` is the gap drawn from it */
  observation: string | null;
  evidence: FindingEvidence | null;
  /** Why it has no conclusion, as a code (for the plan's follow-up; never shown) */
  reasonCode: string | null;
  /** An unconfirmed potential concern the officer has to decide; null otherwise */
  review: OfficerReview | null;
}

/** One requirement, listed once, with every document it applies to */
export interface RequirementCard {
  requirementId: string;
  requirement: string;
  outcome: Outcome;
  complete: boolean;
  manualReview: boolean;
  assessments: AssessmentCard[];
  /** Regulation passages of a requirement no document was assessed for */
  sources: FindingEvidence["regulations"];
}

/** One analysis version, built from its saved row */
export interface AnalysisCard {
  analysisId: string;
  version: number;
  status: "running" | "waiting_for_documents" | "completed" | "failed";
  /** Failed technically, but the findings that passed are kept */
  partial: boolean;
  /** Safe phase flag; not an exception message or response body. */
  retrievalFailed?: boolean;
  /** ISO time it finished, or started if it hasn't */
  at: string;
  requirements: RequirementCard[];
  coverage: CoverageSummary;
  /** Failed checks a selective retry could run again; 0 if only a full one can */
  retryTasks: number;
  /** How a version after the first was produced */
  origin: MadeBy | { mode: "full"; fallback: null } | null;
  /** Extracted requirements the retrieval service discarded as unverifiable */
  rejected: string[];
  documentIssues: { document: DocumentType; issues: string[] }[];
  limitations: string[];
  /** The limitations that affect how far the result can be trusted */
  notes: string[];
  /** The written analysis; null for older versions or if it failed */
  summary: FinalAssessment | null;
  /** It was attempted and could not be produced */
  summaryFailed: boolean;
  /** The findings are final, and their written analysis is on its way */
  summaryPending: boolean;
  /** What a running version is doing now; null if this server doesn't know */
  progress: Progress | null;
  /** Marked as running, but nothing is working on it any more */
  interrupted: boolean;
  /** A report PDF has been made for this version */
  reportReady: boolean;
}

/** Why there is no result yet */
export interface Processing {
  state: "processing" | "not_ready" | "stale" | "queued" | "unavailable" | "worker_retry";
  reasons: string[];
  /** False when assessments are not started automatically */
  automatic: boolean;
}

export interface ComplianceThread {
  requestId: string;
  results: AnalysisCard[];
  processing: Processing | null;
  /** The request was approved or rejected: it cannot be assessed again */
  closed: boolean;
}
