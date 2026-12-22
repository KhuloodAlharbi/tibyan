// What the page is told while a version runs, and how an interrupted one goes
// on. The database, the retrieval service and the assessment are faked.
// Run from the project root: node --test backend/tests/compliance-progress.test.mjs
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

const quiet = "export const logEvent = () => {};";
loadBackendTs({
  "../logs": quiet,
  "../../logs": quiet,
  "../db": "export const query = async (sql) => sql.includes('FROM requests') ? globalThis.closed : [globalThis.row];",
  "../qa/search": "export const chunkLayouts = async () => new Map();",
  "./readiness": "export const activatedAt = () => null, workerEnabled = () => false, checkReadiness = async () => globalThis.ready;",
  "./graph": "export const runComplianceAgent = (...args) => globalThis.start(...args);",
});
const { complianceThread } = await import("../compliance-agent/chat.ts");
const { clearProgress, setProgress } = await import("../compliance-agent/progress.ts");
const { withRunMetrics } = await import("../compliance-agent/metrics.ts");
const { assessIfReady, resumeAssessment, startReassessment } = await import("../compliance-agent/worker.ts");

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000);
const finding = {
  finding_id: "F-A", requirement_id: "A", requirement: "Requirement A", document_type: "contract", status: "compliant",
  severity: null, observation: "Observed", gap: null, document_evidence: [], regulation_evidence: [],
};
const row = (extra = {}) => ({
  analysis_id: "a", request_id: "REQ-1", analysis_version: 2, analysis_status: "running", language: "ar",
  findings: null, assessment_context: null, analysis_report_path: null, generated_at: null, created_at: minutesAgo(1),
  input_identity: "same", ...extra,
});
const context = (extra) => ({ request: null, documents: [], limitations: [], errors: [], ...extra });
const card = async (extra) => {
  globalThis.row = row(extra);
  return (await complianceThread("REQ-1", "en")).results[0];
};
/** Reports a phase the way the running version does. */
const during = (...phase) => withRunMetrics({ request: "REQ-1", version: 2 }, async () => setProgress(...phase), () => ({}));

beforeEach(() => {
  clearProgress("REQ-1", 2);
  globalThis.closed = [];
  globalThis.ready = { state: "ready", identity: "same", paths: {} };
  globalThis.fetch = async () => { throw new Error("no service"); };
});

test("a running version shows its phase and counts", async () => {
  await during("assessing", 12, 40);
  const shown = await card();
  assert.deepEqual([shown.progress, shown.interrupted], [{ phase: "assessing", done: 12, total: 40 }, false]);
  // It belongs to that version alone.
  assert.equal((await card({ analysis_version: 1 })).progress, null);
  assert.equal((await card({ analysis_status: "completed", findings: [finding] })).progress, null);
});

test("while the retrieval service works, its own counts are shown, and its absence is harmless", async () => {
  await during("extracting_clauses");
  assert.deepEqual((await card()).progress, { phase: "extracting_clauses", done: 0, total: 0 });
  let asked;
  globalThis.fetch = async (url) => {
    asked = String(url);
    return Response.json({ phase: "retrieving", done: 32, total: 60 });
  };
  assert.deepEqual((await card()).progress, { phase: "retrieving", done: 32, total: 60 });
  assert.match(asked, /\/compliance\/progress\?run=REQ-1%2Fv2$/);
  globalThis.fetch = async () => Response.json({ phase: null, done: 0, total: 0 });
  assert.equal((await card()).progress.phase, "extracting_clauses");
});

test("a version nothing works on is shown as interrupted, not running for ever", async () => {
  assert.equal((await card({ created_at: minutesAgo(1) })).interrupted, false);
  assert.equal((await card({ created_at: minutesAgo(3) })).interrupted, true);
  await during("verifying", 1, 2);
  assert.equal((await card({ created_at: minutesAgo(30) })).interrupted, false);
});

test("findings are shown while their text is written, and a lost text is not pending for ever", async () => {
  const saved = (extra) => card({ analysis_status: "completed", findings: [finding], assessment_context: context(extra) });
  const pending = await saved({ narrative_pending: minutesAgo(1).toISOString() });
  assert.deepEqual([pending.summaryPending, pending.summaryFailed, pending.requirements.length], [true, false, 1]);
  const lost = await saved({ narrative_pending: minutesAgo(20).toISOString() });
  assert.deepEqual([lost.summaryPending, lost.summaryFailed], [false, true]);
  const old = await saved({});
  assert.deepEqual([old.summaryPending, old.summaryFailed], [false, false]);
});

test("only an interrupted version of an open request can be continued, as the same version", async () => {
  const started = [];
  globalThis.start = async (...args) => { started.push(args); return {}; };
  globalThis.row = row();
  assert.equal(await resumeAssessment("REQ-1"), "started");
  // No new version, and no selective retry.
  assert.deepEqual(started[0].slice(1), [undefined, globalThis.ready, undefined]);

  globalThis.row = row({ analysis_status: "completed" });
  assert.equal(await resumeAssessment("REQ-1"), "not-retryable");
  globalThis.row = row();
  await during("assessing", 1, 2);
  assert.equal(await resumeAssessment("REQ-1"), "not-retryable");
  clearProgress("REQ-1", 2);
  globalThis.closed = [{}];
  assert.equal(await resumeAssessment("REQ-1"), "not-retryable");
  assert.equal(started.length, 1);
});

test("no more than two assessments run at once, and a failed one frees its place", async () => {
  const ends = [];
  globalThis.start = () => new Promise((resolve, reject) => ends.push({ resolve, reject }));
  globalThis.row = row({ analysis_status: "completed" });
  const again = () => startReassessment("REQ-1", 2, false);
  assert.deepEqual([await again(), await again(), await again()], ["started", "started", "busy"]);
  globalThis.row = row();
  assert.equal(await assessIfReady("REQ-1"), "busy");
  assert.equal(ends.length, 2);
  ends[0].reject(new Error("failed"));
  await new Promise((done) => setImmediate(done));
  globalThis.row = row({ analysis_status: "completed" });
  assert.equal(await again(), "started");
  ends.forEach((end) => end.resolve({}));
});
