import "server-only";

import type { DocumentText } from "../../assistant/documents";
import { logEvent } from "../../logs";
import { assessmentLimits } from "../config";
import { runFields } from "../metrics";
import { setProgress } from "../progress";
import type { Finding, NotAssessed } from "../schemas";
import { assessmentBatches, reviewBatches } from "./batches";
import { evaluateBatch, evaluatePrepared, type Prepared, prepareTask } from "./evaluator";
import { TechnicalFailure } from "./model-call";
import type { AssessmentTask } from "./planner";
import { inPool } from "./pool";
import { precheckFinding, type VerificationResult, verifyBatch, verifyFinding } from "./verifier";

/** A failed search, which would otherwise look like missing evidence. */
export function retrievalFailed(task: AssessmentTask, anyQueryFailed: boolean): boolean {
  return (
    task.issues.includes("REQUIREMENT_RETRIEVAL_FAILED") ||
    (anyQueryFailed &&
      task.issues.includes("INCOMPLETE_REQUIREMENT_SOURCE_EVIDENCE"))
  );
}

/** How a check ended: with a reviewed finding, or with the code of its failure. */
type TaskResult =
  | (VerificationResult & { failure?: undefined })
  /** `evaluated`: assessed, but the review itself failed technically */
  | { failure: string; evaluated?: Finding };

/** Finished checks, kept in case the run is interrupted. */
export interface FinishedChecks {
  done: Map<string, VerificationResult>;
  /** Assessed, and waiting for a review */
  evaluated: Map<string, Finding>;
}

interface Assessed {
  task: AssessmentTask;
  finding: Finding;
}

/**
 * Assesses and verifies the given tasks. A task that fails technically gets no
 * finding and is returned in `failed`. Whatever order the checks end in, the
 * result follows the order of `tasks`.
 */
export async function assessTasks(
  tasks: AssessmentTask[],
  input: {
    requestId: string;
    documents: DocumentText[];
    language: "ar" | "en";
    anyQueryFailed: boolean;
    signal?: AbortSignal;
    /** What an interrupted run of this same version already finished */
    resumed?: FinishedChecks;
    /** Told whenever more checks have finished */
    onProgress?: (finished: FinishedChecks) => void;
  },
) {
  const { language, signal, resumed } = input;
  const limits = assessmentLimits();
  const results = new Map<string, TaskResult>();
  const finished: FinishedChecks = { done: new Map(), evaluated: new Map() };
  let evaluated = 0;

  const finish = (task: AssessmentTask, result: TaskResult) => {
    results.set(task.task_id, result);
    if (result.failure === undefined) finished.done.set(task.task_id, result);
    finished.evaluated.delete(task.task_id);
  };
  const report = () => {
    if (evaluated < tasks.length) setProgress("assessing", evaluated, tasks.length);
    else setProgress("verifying", results.size, tasks.length);
    input.onProgress?.(finished);
  };

  /** Records a technical failure. Anything else is a bug, and stops the run. */
  async function attempt(task: AssessmentTask, work: () => Promise<void>, finding?: Finding) {
    try {
      await work();
    } catch (error) {
      if (!(error instanceof TechnicalFailure)) throw error;
      finish(task, { failure: error.code, ...(finding && { evaluated: finding }) });
    }
  }

  const documentOf = (task: AssessmentTask) =>
    input.documents.find((item) => item.ref === `${input.requestId}/${task.document_type}`);

  async function verify(items: Assessed[]) {
    const shared: Assessed[] = [];
    for (const { task, finding } of items) {
      const checked = precheckFinding(task, finding, language);
      // What code can decide needs no model.
      if (typeof checked !== "string") finish(task, checked);
      else if (checked === "review") shared.push({ task, finding });
    }
    if (shared.length > 1) {
      // A shared review is always about one document.
      const outcomes = await verifyBatch(shared, language, signal, documentOf(shared[0].task));
      for (const { task, finding } of shared) {
        const outcome = outcomes.get(task.task_id);
        if (outcome) finish(task, "failure" in outcome ? { ...outcome, evaluated: finding } : outcome);
      }
    }
    // Alone: a single finding, or one the shared review gave no usable verdict on.
    for (const { task, finding } of items) {
      if (results.has(task.task_id)) continue;
      await attempt(task, async () => finish(task, await verifyFinding(task, finding, language, signal, documentOf(task))), finding);
    }
  }

  async function evaluate(batch: Prepared[]) {
    const findings = new Map<string, Finding>();
    if (batch.length > 1) {
      const outcomes = await evaluateBatch(batch, language, signal);
      for (const { task } of batch) {
        const outcome = outcomes.get(task.task_id);
        if (!outcome) continue;
        if ("failure" in outcome) finish(task, outcome);
        else findings.set(task.task_id, outcome);
      }
    }
    // Alone: a single check, or one the shared request gave no usable answer for.
    for (const item of batch) {
      const id = item.task.task_id;
      if (findings.has(id) || results.has(id)) continue;
      await attempt(item.task, async () => { findings.set(id, await evaluatePrepared(item, language, signal)); });
    }
    return batch.flatMap(({ task }): Assessed[] => {
      const finding = findings.get(task.task_id);
      return finding ? [{ task, finding }] : [];
    });
  }

  const prepared: Prepared[] = [];
  const ready: Assessed[] = [];
  for (const task of tasks) {
    const known = resumed?.done.get(task.task_id);
    const assessed = resumed?.evaluated.get(task.task_id) ?? task.evaluated;
    if (known) finish(task, known);
    else if (retrievalFailed(task, input.anyQueryFailed)) finish(task, { failure: "RETRIEVAL_FAILED" });
    else if (assessed) ready.push({ task, finding: assessed });
    else {
      const document = input.documents.find((item) => item.ref === `${input.requestId}/${task.document_type}`);
      const item = prepareTask(task, document, language);
      if ("finding_id" in item) ready.push({ task, finding: item });
      else prepared.push(item);
    }
  }
  evaluated = tasks.length - prepared.length;
  report();

  await inPool(
    [
      ...reviewBatches(ready, limits.batchSize).map((group) => () => verify(group)),
      ...assessmentBatches(prepared, limits.batchSize).map((batch) => async () => {
        const assessed = await evaluate(batch);
        evaluated += batch.length;
        for (const { task, finding } of assessed) finished.evaluated.set(task.task_id, finding);
        report();
        await verify(assessed);
      }),
    ],
    limits.concurrency,
    async (work) => {
      await work();
      report();
    },
  );

  return summarize(tasks, results);
}

/** The findings, and why each check without a conclusion has none. */
function summarize(tasks: AssessmentTask[], results: Map<string, TaskResult>) {
  const findings: Finding[] = [];
  const limitations: string[] = [];
  const failedTasks: string[] = [];
  const failed: AssessmentTask[] = [];
  const notAssessed: NotAssessed[] = [];

  for (const task of tasks) {
    const result = results.get(task.task_id);
    // Every task gets a result. A missing one must never pass unnoticed.
    if (!result) throw new Error("ASSESSMENT_TASK_WITHOUT_RESULT");
    const skipped = (reason: string) =>
      notAssessed.push({
        requirement_id: task.requirement.requirement_id,
        requirement: task.requirement.text,
        document_type: task.document_type,
        reason,
      });
    for (const issue of task.issues) limitations.push(`${task.task_id}:${issue}`);

    // No finding for this task: it was not assessed.
    if (result.failure !== undefined) {
      failedTasks.push(`F-${task.task_id}`);
      failed.push({ ...task, evaluated: result.evaluated });
      limitations.push(`${task.task_id}:${result.failure}`);
      skipped(result.failure);
      continue;
    }

    const { finding } = result;
    findings.push(finding);

    // Why the evaluator itself could not conclude, e.g. CONTEXT_LIMIT_EXCEEDED
    const cause = /\(([A-Z_]+)\)\.?\s*$/.exec(finding.observation)?.[1];
    // A model's explanation may end in brackets; it is not a failure code.
    if (finding.status === "insufficient_evidence" && cause && !finding.grounding) {
      limitations.push(`${task.task_id}:${cause}`);
      skipped(cause);
    }
    // "No rule applies" is a conclusion, not a limit of the assessment.
    if (result.verification_status !== "verified" && result.reason !== "NO_APPLICABLE_RULE") {
      limitations.push(`${task.task_id}:${result.reason ?? "VERIFICATION_NOT_COMPLETED"}`);
    }
  }

  const rejected = findings.filter((finding) => finding.verification?.status === "rejected").length;
  void logEvent("llm", "assessment.tasks.done", {
    ...runFields(), tasks: tasks.length, assessed: findings.length,
    // A reviewer's disagreement is a result, not a failure.
    verifier_rejected: rejected, technical_failures: failed.length,
  });
  return { findings, limitations, failedTasks, failed, notAssessed };
}
