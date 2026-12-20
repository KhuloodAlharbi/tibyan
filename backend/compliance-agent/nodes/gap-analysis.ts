import "server-only";

import { buildAssessmentPlan } from "../assessment/planner";
import { evaluateTask } from "../assessment/evaluator";
import { verifyFinding } from "../assessment/verifier";

import type { Finding } from "../schemas";

import type {
  ComplianceAgentState,
  ComplianceAgentUpdate,
} from "../state";

const MAX_CONCURRENT_ASSESSMENTS = 3;

export async function gapAnalysis(
  state: ComplianceAgentState,
): Promise<ComplianceAgentUpdate> {
  if (!state.evidence) {
    return {
      status: "failed",
      errors: ["ASSESSMENT_EVIDENCE_NOT_AVAILABLE"],
    };
  }

  try {
    const plan = buildAssessmentPlan(
      state.evidence,
    );

    if (plan.tasks.length === 0) {
      return {
        status: "failed",
        limitations: plan.issues,
        errors: ["NO_ASSESSMENT_TASKS"],
      };
    }

    const findings: Finding[] = [];

    const limitations: string[] = [
      ...plan.issues,
    ];

    const language = state.input.language;

    // Process tasks in bounded batches.
    for (
      let index = 0;
      index < plan.tasks.length;
      index += MAX_CONCURRENT_ASSESSMENTS
    ) {
      const batch = plan.tasks.slice(
        index,
        index + MAX_CONCURRENT_ASSESSMENTS,
      );

      const results = await Promise.all(
        batch.map(async (task) => {
          const document =
            state.document_contents.find(
              (item) =>
                item.ref ===
                `${state.input.request_id}/${task.document_type}`,
            );

          const finding = await evaluateTask(
            task,
            document,
            language,
          );

          const verification =
            await verifyFinding(
              task,
              finding,
              language,
            );

          return {
            task,
            ...verification,
          };
        }),
      );

      for (const result of results) {
        findings.push(result.finding);

        for (const issue of result.task.issues) {
          limitations.push(
            `${result.task.task_id}:${issue}`,
          );
        }

        if (
          result.verification_status !==
          "verified"
        ) {
          limitations.push(
            `${result.task.task_id}:${
              result.reason ??
              "VERIFICATION_NOT_COMPLETED"
            }`,
          );
        }
      }
    }

    // Verify that every planned task
    // produced exactly one finding.
    const expectedIds = new Set(
      plan.tasks.map(
        (task) => `F-${task.task_id}`,
      ),
    );

    const actualIds = new Set(
      findings.map(
        (finding) => finding.finding_id,
      ),
    );

    const coverageValid =
      findings.length === plan.total_tasks &&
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