// Starts assessments by itself when a submission is ready. It runs in the
// server process, so it works with no page open. Off unless
// COMPLIANCE_WORKER_ENABLED=true: every ready open request costs model calls.
// Only requests submitted since COMPLIANCE_WORKER_ACTIVATED_AT are assessed.

import "server-only";

import { randomUUID } from "node:crypto";

import { query } from "../db";
import { logEvent } from "../logs";
import { ensureComplianceChats } from "./chat";
import { agentConfig } from "./config";
import { runComplianceAgent } from "./graph";
import { activatedAt, checkReadiness, workerEnabled } from "./readiness";
import type { Analysis } from "./repository";

const DEFAULT_INTERVAL_MS = 60_000;

/** COMPLIANCE_WORKER_REQUESTS=REQ-038,REQ-039 limits it, for a first run. */
function allowed(requestId: string) {
  const list = process.env.COMPLIANCE_WORKER_REQUESTS?.split(",").map((id) => id.trim()).filter(Boolean);
  return !list?.length || list.includes(requestId);
}

async function latestAnalysis(requestId: string) {
  const [row] = await query<Analysis>(
    "SELECT * FROM compliance_analysis WHERE request_id = $1 ORDER BY analysis_version DESC LIMIT 1",
    [requestId],
  );
  return row;
}

/**
 * Assesses the request if its current submission has not been assessed. A
 * failed version is left alone unless `retryVersion` names it.
 */
export async function assessIfReady(
  requestId: string,
  retryVersion?: number,
  /** Retry only what failed technically, if it is still compatible */
  selective = false,
) {
  const latest = await latestAnalysis(requestId);
  const finished = latest && ["completed", "failed"].includes(latest.analysis_status);
  const retry = retryVersion !== undefined;
  if (retry && !(latest?.analysis_status === "failed" && latest.analysis_version === retryVersion)) {
    return "not-retryable" as const;
  }
  // Reading the files costs time, so look at the readiness file alone first.
  if (finished && !retry) {
    const glance = await checkReadiness(requestId, false);
    // A version with no fingerprint was not started here: leave it.
    if (glance.state !== "ready" || !latest.input_identity || glance.identity === latest.input_identity) {
      return "already-assessed" as const;
    }
  }
  const readiness = await checkReadiness(requestId);
  if (readiness.state !== "ready") return readiness.state;

  await runComplianceAgent(
    { request_id: requestId, language: latest?.language ?? agentConfig.defaultLanguage },
    finished ? { previousVersion: latest.analysis_version, operationId: randomUUID() } : undefined,
    readiness,
    retry && selective ? latest : undefined,
  );
  return "assessed" as const;
}

/** One pass over the new open requests, one assessment at a time. */
export async function runWorkerOnce() {
  await ensureComplianceChats();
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
    try {
      await assessIfReady(request_id);
    } catch (error) {
      // Codes and names only: messages can hold paths or document words.
      console.error(`[compliance] ${request_id}: ${error instanceof Error ? error.name : "unknown"}`);
      void logEvent("llm", "compliance.worker.failed", { request: request_id });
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
