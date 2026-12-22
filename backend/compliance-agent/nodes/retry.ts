// Selective retry: the next version of a partial assessment. The tasks that
// failed technically run again; everything else is copied as it was saved. The
// previous version is only read.
import "server-only";

import { z } from "zod";

import { findingErrors } from "../assessment/check-findings";
import { isClauseReview } from "../clause-review";
import type { AssessmentTask } from "../assessment/planner";
import { inPool } from "../assessment/pool";
import { assessTasks } from "../assessment/run-tasks";
import { agentConfig } from "../config";
import { setProgress } from "../progress";
import { type RetrievedEvidence, RetrievedEvidenceSchema } from "../retrieval-schema";
import { currentFingerprint, incompatibility, retrievalBaseUrl, RetryStateSchema } from "../retry-state";
import { AssessmentContextSchema } from "../schemas";
import type { ComplianceAgentState, ComplianceAgentUpdate } from "../state";

/** Decides between reusing the previous version and assessing everything again. */
export async function checkRetry(state: ComplianceAgentState): Promise<ComplianceAgentUpdate> {
  const previous = state.retry_from!;
  const saved = RetryStateSchema.safeParse(previous.assessment_context?.retry);
  const current = saved.success ? await currentFingerprint(state) : null;
  const reason = !saved.success
    ? "NO_SAVED_RETRY_DATA"
    : !current
      ? "COMPATIBILITY_UNKNOWN"
      : incompatibility(saved.data.fingerprint, current);
  return {
    fingerprint: current,
    made_by: {
      mode: reason ? "full" : "selective",
      from_version: previous.analysis_version,
      retried: 0,
      carried: 0,
      fallback: reason,
    },
  };
}

const HitsSchema = z.object({ hits: z.array(RetrievedEvidenceSchema) });

const SEARCHES_AT_ONCE = 3;

/** One saved search, through the service's single-question endpoint. Null if it fails again. */
async function search(question: string, signal?: AbortSignal): Promise<RetrievedEvidence[] | null> {
  try {
    const response = await fetch(`${retrievalBaseUrl()}/retrieve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question,
        semantic_k: agentConfig.retrieval.semanticK,
        keyword_k: agentConfig.retrieval.keywordK,
        top_k: agentConfig.retrieval.topK,
        regulation_ids: null,
      }),
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
    });
    return response.ok ? HitsSchema.parse(await response.json()).hits : null;
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}

const unique = (items: RetrievedEvidence[]) =>
  [...new Map(items.map((item) => [item.chunk_id, item])).values()];

/** The saved task with whatever its rerun searches found. */
function refreshed(
  task: AssessmentTask,
  own: RetrievedEvidence[],
  pool: Map<string, RetrievedEvidence>,
  stillFailed: boolean,
): AssessmentTask {
  const sources = task.requirement.source_chunk_ids.flatMap((id) => pool.get(id) ?? []);
  const evidence = unique([...sources, ...task.regulation_evidence, ...own]);
  // An earlier assessment did not see what this search found.
  if (own.length) task = { ...task, evaluated: undefined };
  if (isClauseReview(task.requirement.requirement_id)) {
    return { ...task, regulation_evidence: evidence, source_evidence: evidence,
      requirement: { ...task.requirement, source_chunk_ids: evidence.map((hit) => hit.chunk_id) },
      issues: stillFailed ? ["REQUIREMENT_RETRIEVAL_FAILED"] : [] };
  }
  const resolved = new Set([
    ...(stillFailed ? [] : ["REQUIREMENT_RETRIEVAL_FAILED"]),
    ...(evidence.length ? ["NO_REGULATORY_EVIDENCE"] : []),
    ...(sources.length === task.requirement.source_chunk_ids.length && sources.length
      ? ["INCOMPLETE_REQUIREMENT_SOURCE_EVIDENCE"]
      : []),
  ]);
  return {
    ...task,
    source_evidence: unique(sources),
    regulation_evidence: evidence,
    issues: task.issues.filter((issue) => !resolved.has(issue)),
  };
}

export async function retryFailedTasks(
  state: ComplianceAgentState,
  config?: { signal?: AbortSignal },
): Promise<ComplianceAgentUpdate> {
  try {
    const previous = state.retry_from!;
    const saved = RetryStateSchema.parse(previous.assessment_context?.retry);
    const context = AssessmentContextSchema.parse(previous.assessment_context);
    if (!context.coverage) throw new Error("RETRY_WITHOUT_COVERAGE");

    const found = new Map<string, RetrievedEvidence[]>();
    let searched = 0;
    if (saved.failed_queries.length) setProgress("retrieving", 0, saved.failed_queries.length);
    await inPool(saved.failed_queries, SEARCHES_AT_ONCE, async (item) => {
      const hits = await search(item.query, config?.signal);
      if (hits) found.set(item.query, hits);
      setProgress("retrieving", ++searched, saved.failed_queries.length);
    });
    const stillFailed = saved.failed_queries.filter((item) => !found.has(item.query));
    const pool = new Map(
      [...saved.tasks.flatMap((task) => [...task.source_evidence, ...task.regulation_evidence]), ...[...found.values()].flat()]
        .map((item) => [item.chunk_id, item]),
    );
    const tasks = saved.tasks.map((task) => refreshed(
      task,
      saved.failed_queries
        .filter((item) => item.task_ids.includes(task.task_id))
        .flatMap((item) => found.get(item.query) ?? []),
      pool,
      stillFailed.some((item) => item.task_ids.includes(task.task_id)),
    ));

    const run = await assessTasks(tasks, {
      requestId: state.input.request_id,
      documents: state.document_contents,
      language: state.input.language,
      anyQueryFailed: stillFailed.length > 0,
      signal: config?.signal,
    });
    const failed = new Set(run.failed.map((task) => task.task_id));
    const errors = findingErrors(
      run.findings,
      tasks.filter((task) => !failed.has(task.task_id)),
      state.document_contents,
      state.input.request_id,
    );
    if (errors.length) return { status: "failed", findings: [], errors: [...new Set(errors)] };

    // Everything that was not retried is carried over exactly as saved.
    const retried = new Set(saved.tasks.map((task) => task.task_id));
    const carried = (previous.findings ?? []).filter((finding) => !retried.has(finding.finding_id.replace(/^F-/, "")));
    const limitations = context.limitations.filter((limit) =>
      !saved.tasks.some((task) => limit.startsWith(`${task.task_id}:`))
      && !(stillFailed.length === 0 && limit.startsWith("FAILED_QUERIES:")));

    return {
      status: run.failed.length ? "failed" : "completed",
      errors: run.failed.length ? ["ASSESSMENT_INCOMPLETE"] : [],
      findings: [...carried, ...run.findings],
      limitations: [...new Set([...limitations, ...run.limitations])],
      coverage: {
        ...context.coverage,
        not_assessed: [
          ...context.coverage.not_assessed.filter((item) => !retried.has(`${item.requirement_id}:${item.document_type}`)),
          ...run.notAssessed,
        ],
      },
      retry: run.failed.length
        ? { fingerprint: state.fingerprint!, tasks: run.failed, failed_queries: stillFailed }
        : null,
      made_by: { ...state.made_by!, retried: saved.tasks.length, carried: carried.length },
    };
  } catch (error) {
    config?.signal?.throwIfAborted();
    console.error(`[compliance] selective retry failed: ${error instanceof Error ? error.name : "unknown"}`);
    return { status: "failed", findings: [], errors: ["SELECTIVE_RETRY_FAILED"] };
  }
}
