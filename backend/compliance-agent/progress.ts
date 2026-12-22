// What a running assessment is doing now, for the page to show. Counts and
// phase names only, in this process's memory: nothing is written anywhere.
import "server-only";

import { runFields } from "./metrics";

export type AssessmentPhase =
  | "reading_documents"
  // These two happen inside the retrieval service, which counts them itself
  | "extracting_clauses"
  | "retrieving"
  | "assessing"
  | "verifying"
  | "writing";

export interface Progress {
  phase: AssessmentPhase;
  done: number;
  total: number;
}

const g = globalThis as typeof globalThis & { tibyanProgress?: Map<string, Progress> };
const running = (g.tibyanProgress ??= new Map());

const key = (request: string, version: number) => `${request}/v${version}`;

/** Sets the phase of the current run. Outside a run it does nothing. */
export function setProgress(phase: AssessmentPhase, done = 0, total = 0) {
  const { request, version } = runFields();
  if (request && version) running.set(key(request, version), { phase, done, total });
}

export function progressOf(request: string, version: number): Progress | null {
  return running.get(key(request, version)) ?? null;
}

export function clearProgress(request: string, version: number) {
  running.delete(key(request, version));
}
