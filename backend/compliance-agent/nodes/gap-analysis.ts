import "server-only";

import { logEvent } from "../../logs";
import { buildAssessmentPlan, toRegulationEvidence } from "../assessment/planner";
import { assessTasks } from "../assessment/run-tasks";
import { hooksOf } from "../checkpoint";
import { retryState } from "../retry-state";
import type { NotAssessed } from "../schemas";
import type {
  ComplianceAgentState,
  ComplianceAgentUpdate,
} from "../state";

export async function gapAnalysis(
  state: ComplianceAgentState,
  config?: { signal?: AbortSignal; configurable?: Record<string, unknown> },
): Promise<ComplianceAgentUpdate> {
  if (!state.evidence) {
    return {
      status: "failed",
      errors: ["ASSESSMENT_EVIDENCE_NOT_AVAILABLE"],
    };
  }

  try {
    const submittedDocumentTypes = state.documents
     .filter((document) => document.status === "ready")
     .map((document) => document.document_type);

    const plan = buildAssessmentPlan(
     state.evidence,
     submittedDocumentTypes,
    );

    if (plan.tasks.length === 0) {
      return {
        status: "failed",
        limitations: plan.issues,
        errors: ["NO_ASSESSMENT_TASKS"],
      };
    }
    if (plan.folded_statements.length) {
      // Counts by document type only: these statements are read by their
      // document's requirement checks instead of being reviewed alone.
      const counts: Record<string, number> = {};
      for (const item of plan.folded_statements) counts[item.document_type] = (counts[item.document_type] ?? 0) + 1;
      void logEvent("llm", "assessment.statements.folded", counts);
    }

    const language = state.input.language;
    // The passages found by any search, to cite what a requirement came from
    const passages = new Map(
      [
        ...state.evidence.documents.flatMap((document) =>
          (document.retrievals ?? []).flatMap((item) => item.results ?? []),
        ),
        ...(state.evidence.source_chunks ?? []),
      ].map((item) => [item.chunk_id, item]),
    );
    // Accepted requirements that no submitted document is mapped to
    const unmapped: NotAssessed[] = state.evidence.requirements
      .filter((requirement) => !plan.tasks.some((task) => task.requirement.requirement_id === requirement.requirement_id))
      .map((requirement) => ({
        requirement_id: requirement.requirement_id,
        requirement: requirement.text,
        document_type: null,
        reason: "UNMAPPED_REQUIREMENT",
        sources: (requirement.source_chunk_ids ?? []).flatMap((id) => {
          const passage = passages.get(id);
          return passage ? [toRegulationEvidence(passage)] : [];
        }),
      }));
    const { checkpoint } = hooksOf(config);
    // What dates in the documents (validity, expiry) are judged against.
    const day = (value: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(value);
    const submittedAt = state.request?.submittedAt ? new Date(state.request.submittedAt) : null;
    const dates = {
      submission_date: submittedAt && !Number.isNaN(submittedAt.getTime()) ? day(submittedAt) : null,
      assessment_date: day(new Date()),
    };
    const run = await assessTasks(
     plan.tasks.map((task) => ({
      ...task,
      dates,
      submitted_document_types: [...submittedDocumentTypes],
    })), {
      requestId: state.input.request_id,
      documents: state.document_contents,
      language,
      anyQueryFailed: state.evidence.documents.some(
        (document) => document.retrievals.some((item) => item.error !== null),
      ),
      signal: config?.signal,
      resumed: checkpoint?.resumed,
      onProgress: (finished) => checkpoint?.update(finished),
    });
    const { findings, failedTasks } = run;
    const notAssessed = [...unmapped, ...run.notAssessed];
    const limitations = [...plan.issues, ...run.limitations];

    // Verify that every planned task
    // produced exactly one finding.
    const expectedIds = new Set(
      plan.tasks.map(
        (task) => `F-${task.task_id}`,
      ),
    );

    const actualIds = new Set([
      ...findings.map(
        (finding) => finding.finding_id,
      ),
      ...failedTasks,
    ]);

    const coverageValid =
      findings.length + failedTasks.length === plan.total_tasks &&
      actualIds.size === expectedIds.size &&
      [...expectedIds].every(
        (id) => actualIds.has(id),
      );

    if (!coverageValid) {
      return {
        status: "failed",
        errors: ["ASSESSMENT_COVERAGE_MISMATCH"],
        limitations,
      };
    }

    return {
      status: "analyzing",

      findings,

      failed_tasks: failedTasks,

      not_assessed: notAssessed,

      // Kept so that only these have to run again.
      retry: state.evidence.documents.some((document) => document.issues.includes("CLAUSE_EXTRACTION_FAILED"))
        ? null // Retrying individual tasks cannot recover missing extracted statements.
        : retryState(state.fingerprint, state.evidence, run.failed),

      limitations: [
        ...new Set(limitations),
      ],
    };
  } catch {
    return {
      status: "failed",
      errors: ["GAP_ANALYSIS_FAILED"],
    };
  }
}
