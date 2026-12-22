// Starts assessments by itself when a submission is ready. It runs in the
// server process, so it works with no page open. Off unless
// COMPLIANCE_WORKER_ENABLED=true: every ready open request costs model calls.
// Only requests submitted since COMPLIANCE_WORKER_ACTIVATED_AT are assessed.

import "server-only";

import { randomUUID } from "node:crypto";

import { query } from "../db";
import { logEvent } from "../logs";
import { VERSION_COLUMNS } from "./checkpoint";
import { agentConfig } from "./config";
import { runComplianceAgent } from "./graph";
import { progressOf } from "./progress";
import { activatedAt, checkReadiness, workerEnabled } from "./readiness";
import type { Analysis } from "./repository";
import { clearWorkerFailure, recordWorkerFailure, type WorkerStage } from "./worker-status";

const DEFAULT_INTERVAL_MS = 60_000;

/** COMPLIANCE_WORKER_REQUESTS=REQ-038,REQ-039 limits it, for a first run. */
function allowed(requestId: string) {
  const list = process.env.COMPLIANCE_WORKER_REQUESTS?.split(",").map((id) => id.trim()).filter(Boolean);
  return !list?.length || list.includes(requestId);
}

async function latestAnalysis(requestId: string) {
  const [row] = await query<Analysis>(
    `SELECT ${VERSION_COLUMNS} FROM compliance_analysis WHERE request_id = $1 ORDER BY analysis_version DESC LIMIT 1`,
    [requestId],
  );
  return row;
}

/**
 * Assesses the request if its current submission has not been assessed. A
 * failed version is left alone unless `retryVersion` names it.
 */
async function prepareAssessment(
  requestId: string,
  retryVersion?: number,
  /** Retry only what failed technically, if it is still compatible */
  selective = false,
  stage: (value: WorkerStage) => void = () => {},
) {
  stage("latest_analysis");
  const latest = await latestAnalysis(requestId);
  const finished = latest && ["completed", "failed"].includes(latest.analysis_status);
  const retry = retryVersion !== undefined;
  if (retry && (!finished || latest.analysis_version !== retryVersion ||
      (selective && latest.analysis_status !== "failed"))) {
    return "not-retryable" as const;
  }
  // An approved or rejected request is never assessed again: refuse before a
  // version is reserved, or the refusal would be saved as a failure.
  if (retry && (await query(
    "SELECT 1 FROM requests WHERE request_id = $1 AND request_status IN ('Approved', 'Rejected')",
    [requestId],
  )).length) {
    return "not-retryable" as const;
  }
  // Reading the files costs time, so look at the readiness file alone first.
  stage("readiness");
  if (finished && !retry) {
    const glance = await checkReadiness(requestId, false);
    // A version with no fingerprint was not started here: leave it.
    if (glance.state !== "ready" || !latest.input_identity || glance.identity === latest.input_identity) {
      return "already-assessed" as const;
    }
  }
  const readiness = await checkReadiness(requestId);
  if (readiness.state !== "ready") return readiness.state;

  return () => runComplianceAgent(
    { request_id: requestId, language: latest?.language ?? agentConfig.defaultLanguage },
    finished ? { previousVersion: latest.analysis_version, operationId: randomUUID() } : undefined,
    readiness,
    retry && selective ? latest : undefined,
  );
}

/**
 * Each assessment sends several model requests at once, so only a few may run
 * together: the worker's own, and those an officer asked for.
 */
const MAX_RUNNING = 2;
const running = globalThis as typeof globalThis & { tibyanAssessments?: number };
const full = () => (running.tibyanAssessments ?? 0) >= MAX_RUNNING;

async function counted<T>(run: () => Promise<T>): Promise<T> {
  running.tibyanAssessments = (running.tibyanAssessments ?? 0) + 1;
  try {
    return await run();
  } finally {
    running.tibyanAssessments--;
  }
}

/** Runs it without waiting for its end. The page follows its progress. */
function inBackground(run: () => Promise<unknown>) {
  void counted(run).catch((error) =>
    console.error("[assistant] reassessment failed", error instanceof Error ? error.name : "unknown"));
  return "started" as const;
}

export async function assessIfReady(requestId: string, retryVersion?: number, selective = false, stage: (value: WorkerStage) => void = () => {}) {
  const run = await prepareAssessment(requestId, retryVersion, selective, stage);
  if (typeof run !== "function") return run;
  // Tried again in the next pass.
  if (full()) return "busy" as const;
  stage("assessment");
  clearWorkerFailure(requestId);
  const start = Date.now();
  void logEvent("llm", "compliance.worker.analysis.start", { request: requestId });
  const result = await counted(run);
  void logEvent("llm", "compliance.worker.analysis.done", { request: requestId, status: result.analysis_status, version: result.analysis_version, ms: Date.now() - start });
  return "assessed" as const;
}

/** Validate the version and saved files before acknowledging a background run. */
export async function startReassessment(requestId: string, version: number, selective: boolean) {
  const run = await prepareAssessment(requestId, version, selective);
  if (typeof run !== "function") return run;
  return full() ? "busy" as const : inBackground(run);
}

/**
 * Continues the latest version if it was left running by a stopped server. A
 * version something still works on is locked, so asking twice changes nothing.
 */
export async function resumeAssessment(requestId: string) {
  const latest = await latestAnalysis(requestId);
  if (latest?.analysis_status !== "running" || progressOf(requestId, latest.analysis_version)) return "not-retryable" as const;
  const closed = await query(
    "SELECT 1 FROM requests WHERE request_id = $1 AND request_status IN ('Approved', 'Rejected')", [requestId]);
  if (closed.length) return "not-retryable" as const;
  const run = await prepareAssessment(requestId);
  if (typeof run !== "function") return run;
  return full() ? "busy" as const : inBackground(run);
}

/** One pass over the new open requests, one assessment at a time. */
export async function runWorkerOnce() {
  const since = activatedAt();
  if (!since) return;
  const requests = await query<{ request_id: string }>(
    `SELECT request_id FROM requests
     WHERE request_status IN ('Pending Review', 'Needs Adjustment') AND submitted_at >= $1
     ORDER BY request_id`,
    [since],
  );
  for (const { request_id } of requests) {
    if (!allowed(request_id)) continue;
    let stage: WorkerStage = "latest_analysis";
    try {
      await assessIfReady(request_id, undefined, false, (value) => { stage = value; });
      clearWorkerFailure(request_id);
    } catch (error) {
      recordWorkerFailure(request_id, stage);
      // Codes and names only: messages can hold paths or document words.
      console.error(`[compliance] ${request_id}: ${error instanceof Error ? error.name : "unknown"}`);
      const code = error && typeof error === "object" && "code" in error && typeof error.code === "string"
        && /^(?:[0-9A-Z]{5}|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EPIPE|EAI_AGAIN)$/.test(error.code) ? error.code : undefined;
      const reason = error instanceof Error && /^READINESS_(?:REQUEST_MISMATCH|INCOMPLETE|BAD_PATH)$/.test(error.message) ? error.message : undefined;
      void logEvent("llm", "compliance.worker.failed", { request: request_id, stage, code, reason });
    }
  }
}

const g = globalThis as typeof globalThis & { tibyanWorker?: ReturnType<typeof setTimeout> };

export function startComplianceWorker() {
  if (!workerEnabled() || g.tibyanWorker) return;
  if (!activatedAt()) {
    console.warn("[compliance] automatic assessment is off: COMPLIANCE_WORKER_ACTIVATED_AT is missing or invalid");
    return;
  }
  const interval = Number(process.env.COMPLIANCE_WORKER_INTERVAL_MS) || DEFAULT_INTERVAL_MS;
  // The next pass is timed after this one ends, so passes never overlap.
  const pass = async () => {
    await runWorkerOnce().catch((error) => {
      console.error(`[compliance] pass failed: ${error instanceof Error ? error.name : "unknown"}`);
    });
    g.tibyanWorker = setTimeout(pass, interval);
  };
  g.tibyanWorker = setTimeout(pass, 1_000);
  console.info("[compliance] automatic assessment is on");
}
