import "server-only";

// Process-local worker diagnostics: no database writes or paid calls.
export type WorkerStage = "latest_analysis" | "readiness" | "assessment";
export type WorkerFailure = { stage: WorkerStage; at: number };

const g = globalThis as typeof globalThis & { tibyanWorkerFailures?: Map<string, WorkerFailure> };
const failures = g.tibyanWorkerFailures ??= new Map();

export function workerFailure(requestId: string) {
  return failures.get(requestId);
}

export function recordWorkerFailure(requestId: string, stage: WorkerStage) {
  // Bound the diagnostics retained in a long-lived worker process.
  failures.delete(requestId);
  failures.set(requestId, { stage, at: Date.now() });
  if (failures.size > 200) failures.delete(failures.keys().next().value!);
}

export function clearWorkerFailure(requestId: string) {
  failures.delete(requestId);
}
