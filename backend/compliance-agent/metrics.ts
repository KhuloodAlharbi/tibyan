// Counts calls, tokens, retries and time per stage of one assessment, and logs
// them with its request and version. Only numbers and fixed names are kept,
// never prompts, replies or document text. Outside a run nothing is counted.
import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import { z } from "zod";

import { logEvent } from "../logs";

/** Sent to the retrieval service, which labels its own log lines with it. */
export const RUN_HEADER = "X-Tibyan-Run";
/** The service's own totals, in the same shape. */
const METRICS_HEADER = "X-Tibyan-Metrics";

type Totals = Record<string, number>;
interface Run {
  request: string;
  version?: number;
  stages: Map<string, Totals>;
}

const current = new AsyncLocalStorage<Run>();

/** The request and version to put on a log line. */
export function runFields() {
  const run = current.getStore();
  return run ? { request: run.request, version: run.version } : {};
}

export function runLabel(): string | null {
  const run = current.getStore();
  return run?.version ? `${run.request}/v${run.version}` : null;
}

export function record(stage: string, values: Totals) {
  const run = current.getStore();
  if (!run) return;
  const totals = run.stages.get(stage) ?? {};
  for (const [name, value] of Object.entries(values)) {
    totals[name] = Math.round((totals[name] ?? 0) + value);
  }
  run.stages.set(stage, totals);
}

/** The same graph node, with its elapsed time recorded even when it fails. */
export function timed<Args extends unknown[], Result>(
  stage: string,
  node: (...args: Args) => Promise<Result>,
) {
  return async (...args: Args): Promise<Result> => {
    const start = Date.now();
    try {
      return await node(...args);
    } finally {
      record(stage, { wall_ms: Date.now() - start });
    }
  };
}

const ServiceTotalsSchema = z.record(
  z.string().regex(/^[a-z_]{1,40}$/),
  z.record(z.string().regex(/^[a-z_]{1,40}$/), z.number().nonnegative()),
);

/** Adds the retrieval service's totals. Metrics must never fail a run. */
export function recordService(response: Response) {
  try {
    const totals = ServiceTotalsSchema.parse(JSON.parse(response.headers.get(METRICS_HEADER) ?? "{}"));
    for (const [stage, values] of Object.entries(totals)) record(stage, values);
  } catch {
    void logEvent("llm", "assessment.metrics.skipped", runFields());
  }
}

/** Collects one assessment and logs its totals when it ends, however it ends. */
export async function withRunMetrics<T>(
  run: { request: string; version?: number },
  work: () => Promise<T>,
  outcome: (result: T) => Record<string, unknown>,
): Promise<T> {
  const store: Run = { ...run, stages: new Map() };
  return current.run(store, async () => {
    const start = Date.now();
    let result: Record<string, unknown> = { status: "error" };
    try {
      const value = await work();
      result = outcome(value);
      return value;
    } finally {
      const sum = (name: string) =>
        [...store.stages.values()].reduce((total, item) => total + (item[name] ?? 0), 0);
      // Only model calls report tokens or are named here, not searches.
      const calls = [...store.stages].reduce(
        (total, [stage, item]) => total + (MODEL_STAGES.has(stage) ? item.calls ?? 0 : 0), 0);
      for (const [stage, totals] of store.stages) {
        void logEvent("llm", "assessment.stage.total", { ...runFields(), stage, ...totals });
      }
      void logEvent("llm", "assessment.run.total", {
        ...runFields(), ...result, model_calls: calls,
        input_tokens: sum("input_tokens"), output_tokens: sum("output_tokens"),
        retries: sum("retries"), ms: Date.now() - start,
      });
    }
  });
}

const MODEL_STAGES = new Set([
  "requirement_extraction", "clause_extraction", "clause_queries", "requirement_queries",
  "evaluation", "verification", "narrative",
]);
