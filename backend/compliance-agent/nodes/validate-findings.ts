import "server-only";

import { findingErrors } from "../assessment/check-findings";
import { buildAssessmentPlan } from "../assessment/planner";
import type {
  ComplianceAgentState,
  ComplianceAgentUpdate,
} from "../state";

export async function validateFindings(
  state: ComplianceAgentState,
): Promise<ComplianceAgentUpdate> {
  if (!state.evidence) {
    return {
      status: "failed",
      errors: ["VALIDATION_EVIDENCE_MISSING"],
    };
  }

  try {
    const plan = buildAssessmentPlan(
      state.evidence,
      state.documents
       .filter((document) => document.status === "ready")
       .map((document) => document.document_type),
    );

    // Tasks that failed technically have no finding, by design.
    const failed = new Set(state.failed_tasks);
    const errors = findingErrors(
      state.findings,
      plan.tasks.filter((task) => !failed.has(`F-${task.task_id}`)),
      state.document_contents,
      state.input.request_id,
    );
    if (plan.total_tasks === 0) errors.push("FINDINGS_COUNT_MISMATCH");

    if (errors.length > 0) {
      return {
        status: "failed",

        // Nothing unvalidated may be kept.
        findings: [],

        errors: [...new Set(errors)],
      };
    }

    // The validated findings are kept, but the assessment is not complete.
    const extractionFailed = state.evidence.documents.some((document) =>
      document.issues.includes("CLAUSE_EXTRACTION_FAILED"));
    if (failed.size > 0 || extractionFailed) {
      return {
        status: "failed",
        errors: ["ASSESSMENT_INCOMPLETE"],
      };
    }

    return {
      status: "completed",
    };
  } catch {
    return {
      status: "failed",
      findings: [],
      errors: ["FINDINGS_VALIDATION_FAILED"],
    };
  }
}
