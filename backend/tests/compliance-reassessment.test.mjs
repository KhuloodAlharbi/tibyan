import assert from "node:assert/strict";
import { test } from "node:test";
import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

loadBackendTs({
  "../db": "export const query = async (sql) => sql.includes('FROM requests') ? [] : [globalThis.latest];",
  "../logs": "export const logEvent = () => {};",
  "./chat": "",
  "./config": "export const agentConfig = { defaultLanguage: 'ar' };",
  "./readiness": "export const checkReadiness = async () => globalThis.ready, activatedAt = () => null, workerEnabled = () => false;",
  "./graph": "export const runComplianceAgent = async (...args) => globalThis.runs.push(args);",
});
const { assessIfReady, startReassessment } = await import("../compliance-agent/worker.ts");

test("only an explicit full reassessment reuses the completed version's unchanged files", async () => {
  globalThis.latest = { analysis_version: 1, analysis_status: "completed", input_identity: "same", language: "ar" };
  globalThis.ready = { state: "ready", identity: "same", paths: { contract: "saved-contract" } };
  globalThis.runs = [];
  assert.equal(await assessIfReady("REQ-001"), "already-assessed");
  assert.equal(await startReassessment("REQ-001", 1, true), "not-retryable");
  assert.equal(await startReassessment("REQ-001", 2, false), "not-retryable");
  assert.equal(await startReassessment("REQ-001", 1, false), "started");
  assert.equal(globalThis.runs.length, 1);
  const [input, again, files, selective] = globalThis.runs[0];
  assert.deepEqual(input, { request_id: "REQ-001", language: "ar" });
  assert.equal(again.previousVersion, 1);
  assert.equal(files, globalThis.ready);
  assert.equal(selective, undefined);
});
