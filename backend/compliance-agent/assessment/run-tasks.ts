import "server-only";

import type { DocumentText } from "../../assistant/documents";
import type { Finding, NotAssessed } from "../schemas";
import { evaluateTask } from "./evaluator";
import { TechnicalFailure } from "./model-call";
import type { AssessmentTask } from "./planner";
import { verifyFinding } from "./verifier";

const MAX_CONCURRENT_ASSESSMENTS = 3;

/** A failed search, which would otherwise look like missing evidence. */
export function retrievalFailed(task: AssessmentTask, anyQueryFailed: boolean): boolean {
  return (
    task.issues.includes("REQUIREMENT_RETRIEVAL_FAILED") ||
    (anyQueryFailed &&
      task.issues.includes("INCOMPLETE_REQUIREMENT_SOURCE_EVIDENCE"))
  );
}

/**
 * Assesses and verifies the given tasks. A task that fails technically gets no
 * finding and is returned in `failed`.
 */
export async function assessTasks(
  tasks: AssessmentTask[],
  input: {
    requestId: string;
    documents: DocumentText[];
    language: "ar" | "en";
    anyQueryFailed: boolean;
    signal?: AbortSignal;
  },
) {
  const findings: Finding[] = [];
  const limitations: string[] = [];
  const failedTasks: string[] = [];
  const failed: AssessmentTask[] = [];
  const notAssessed: NotAssessed[] = [];
  const skipped = (task: AssessmentTask, reason: string) =>
    notAssessed.push({
      requirement_id: task.requirement.requirement_id,
      requirement: task.requirement.text,
      document_type: task.document_type,
      reason,
    });
  const { anyQueryFailed } = input;

  // Process tasks in bounded batches.
  for (
    let index = 0;
    index < tasks.length;
    index += MAX_CONCURRENT_ASSESSMENTS
  ) {
    const batch = tasks.slice(
      index,
      index + MAX_CONCURRENT_ASSESSMENTS,
    );

    const results = await Promise.all(
      batch.map(async (task) => {
        if (retrievalFailed(task, anyQueryFailed)) {
          return { task, failure: "RETRIEVAL_FAILED" };
        }

        const document =
          input.documents.find(
            (item) =>
              item.ref ===
              `${input.requestId}/${task.document_type}`,
          );

        try {
          const finding = await evaluateTask(
            task,
            document,
            input.language,
            input.signal,
          );

          return {
            task,
            ...(await verifyFinding(
              task,
              finding,
              input.language,
              input.signal,
            )),
          };
        } catch (error) {
          if (!(error instanceof TechnicalFailure)) throw error;
          return { task, failure: error.code };
        }
      }),
    );

    for (const result of results) {
      for (const issue of result.task.issues) {
        limitations.push(
          `${result.task.task_id}:${issue}`,
        );
      }

      // No finding for this task: it was not assessed.
      if ("failure" in result) {
        failedTasks.push(`F-${result.task.task_id}`);
        failed.push(result.task);
        limitations.push(`${result.task.task_id}:${result.failure}`);
        skipped(result.task, String(result.failure));
        continue;
      }

      findings.push(result.finding);

      // Why the evaluator itself could not conclude, e.g. CONTEXT_LIMIT_EXCEEDED
      const cause = /\(([A-Z_]+)\)\.?\s*$/.exec(result.finding.observation)?.[1];
      if (result.finding.status === "insufficient_evidence" && cause) {
        limitations.push(`${result.task.task_id}:${cause}`);
        skipped(result.task, cause);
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

  return { findings, limitations, failedTasks, failed, notAssessed };
}
