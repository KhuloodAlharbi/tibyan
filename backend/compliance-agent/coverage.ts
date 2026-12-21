// One result per requirement, derived from a saved assessment. It adds no
// judgement of its own: it only says what happened to each requirement.

import {
  type AssessmentContext,
  type DocumentType,
  type Finding,
  needsSeverityReview,
  type NotAssessed,
} from "./schemas";

/**
 * Ordered by what an officer must see first. A requirement with several
 * documents takes the first of these that any of them has.
 */
export const OUTCOMES = [
  "gap",
  "technical_failure",
  // Code could not match the cited evidence to its source
  "evidence_invalid",
  // The reviewer disagreed with how the regulation or document was read
  "verifier_rejected",
  "insufficient_evidence",
  "input_unavailable",
  "input_too_long",
  "unsupported_document",
  "compliant",
  "not_applicable",
] as const;
export type Outcome = (typeof OUTCOMES)[number];

const CONCLUDED: Outcome[] = ["gap", "compliant", "not_applicable"];

/** Outcomes that come from an assessment that actually ran */
export const ASSESSED_OUTCOMES: Outcome[] = [
  "gap", "compliant", "not_applicable", "insufficient_evidence", "evidence_invalid", "verifier_rejected",
];

export interface Assessment {
  /** Null when no supported document applies */
  document: DocumentType | null;
  outcome: Outcome;
  finding: Finding | null;
  /** Why there is no conclusion, e.g. CONTEXT_LIMIT_EXCEEDED */
  reasonCode: string | null;
}

export interface RequirementResult {
  requirementId: string;
  requirement: string;
  outcome: Outcome;
  /** Every applicable document was assessed to a conclusion */
  complete: boolean;
  /** Depends, wholly or partly, on a document that is not supported */
  manualReview: boolean;
  assessments: Assessment[];
}

export interface CoverageSummary {
  /** Met or gap, for every document it applies to */
  concluded: number;
  /** All accepted requirements except the not applicable ones */
  applicable: number;
  manualReview: number;
  severityReview: number;
}

/** Counts of requirements. Not a compliance score. */
export function coverageSummary(results: RequirementResult[]): CoverageSummary {
  return {
    concluded: results.filter((r) => r.complete && (r.outcome === "gap" || r.outcome === "compliant")).length,
    applicable: results.filter((r) => r.outcome !== "not_applicable").length,
    manualReview: results.filter((r) => r.manualReview).length,
    severityReview: results.filter((r) => r.assessments.some((a) => a.finding && needsSeverityReview(a.finding))).length,
  };
}

const REJECTIONS = ["SEMANTIC_VERIFICATION_FAILED", "INVALID_FINDING_EVIDENCE", "ASSESSMENT_TASK_MISMATCH"];

/**
 * A version that failed only because some requirements could not be assessed:
 * the findings it kept passed validation. It is never "completed".
 */
export function isPartial(row: {
  analysis_status: string;
  findings: unknown[] | null;
  assessment_context: AssessmentContext | null;
}) {
  return row.analysis_status === "failed"
    && Boolean(row.findings?.length)
    && Boolean(row.assessment_context?.errors.includes("ASSESSMENT_INCOMPLETE"));
}

/**
 * The saved verification result. Versions saved before it was recorded still
 * list a rejection among their limitations; anything else is unknown (null).
 */
export function verificationOf(finding: Finding, limitations: string[]): Finding["verification"] | null {
  if (finding.verification) return finding.verification;
  const task = finding.finding_id.replace(/^F-/, "");
  const code = REJECTIONS.find((item) => limitations.includes(`${task}:${item}`));
  return code ? { status: "rejected", reason_code: code, reason: null } : null;
}

/** What a failure code means. */
function outcomeOfCode(code: string): Outcome {
  if (code.startsWith("MODEL_") || ["RETRIEVAL_FAILED", "ASSESSMENT_VALIDATION_FAILED", "VERIFICATION_REQUEST_FAILED"].includes(code)) {
    return "technical_failure";
  }
  if (code === "CONTEXT_LIMIT_EXCEEDED") return "input_too_long";
  if (code === "UNMAPPED_REQUIREMENT") return "unsupported_document";
  return "input_unavailable";
}

function assessmentOf(finding: Finding, skipped: NotAssessed | undefined, limitations: string[]): Assessment {
  const result = (outcome: Outcome, reasonCode: string | null = null) =>
    ({ document: finding.document_type, outcome, finding, reasonCode });
  if (skipped) return result(outcomeOfCode(skipped.reason), skipped.reason);
  const verification = verificationOf(finding, limitations);
  if (verification?.status === "rejected") {
    const invalid = verification.reason_code === "INVALID_FINDING_EVIDENCE"
      || verification.reason_code === "ASSESSMENT_TASK_MISMATCH";
    return result(invalid ? "evidence_invalid" : "verifier_rejected", verification.reason_code);
  }
  if (finding.status === "non_compliant" || finding.status === "partially_compliant") return result("gap");
  if (finding.status !== "insufficient_evidence") return result(finding.status);
  // The evaluator puts the reason it could not conclude in the observation.
  const code = /\(([A-Z_]+)\)\.?\s*$/.exec(finding.observation)?.[1];
  return code ? result(outcomeOfCode(code), code) : result("insufficient_evidence");
}

export function requirementResults(
  findings: Finding[],
  coverage: AssessmentContext["coverage"],
  limitations: string[],
): RequirementResult[] {
  const skipped = coverage?.not_assessed ?? [];
  const results = new Map<string, RequirementResult>();
  const add = (requirementId: string, requirement: string, assessment: Assessment) => {
    const result = results.get(requirementId)
      ?? { requirementId, requirement, outcome: assessment.outcome, complete: true, manualReview: false, assessments: [] };
    result.assessments.push(assessment);
    results.set(requirementId, result);
  };

  const withFinding = new Set<string>();
  for (const finding of findings) {
    const key = `${finding.requirement_id}:${finding.document_type}`;
    withFinding.add(key);
    const entry = skipped.find((item) => `${item.requirement_id}:${item.document_type}` === key);
    add(finding.requirement_id, finding.requirement, assessmentOf(finding, entry, limitations));
  }
  for (const item of skipped) {
    if (withFinding.has(`${item.requirement_id}:${item.document_type}`)) continue;
    add(item.requirement_id, item.requirement, {
      document: item.document_type, outcome: outcomeOfCode(item.reason), finding: null, reasonCode: item.reason,
    });
  }

  for (const result of results.values()) {
    const partlyUnsupported = limitations.includes(`UNSUPPORTED_DOCUMENT_MAPPING:${result.requirementId}`);
    result.manualReview = partlyUnsupported
      || result.assessments.some((item) => item.outcome === "unsupported_document");
    result.complete = !partlyUnsupported && result.assessments.every((item) => CONCLUDED.includes(item.outcome));
    result.outcome = OUTCOMES.find((outcome) => result.assessments.some((item) => item.outcome === outcome))!;
    // Never presented as met while part of it was not assessed.
    if (partlyUnsupported && (result.outcome === "compliant" || result.outcome === "not_applicable")) {
      result.outcome = "unsupported_document";
    }
  }
  return [...results.values()];
}
