import assert from "node:assert/strict";
import test from "node:test";
import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

test("worker identifies and isolates a failed request, then clears the diagnostic on recovery", async () => {
  const events = [];
  let fail = true;
  globalThis.workerTestQuery = async (sql, params) => {
    if (sql.includes("SELECT request_id FROM requests")) return [{request_id: "REQ-044"}, {request_id: "REQ-046"}];
    if (params[0] === "REQ-044" && fail) throw Object.assign(new Error("private message"), {code: "08006"});
    return [];
  };
  globalThis.workerTestEvents = events;
  process.env.COMPLIANCE_WORKER_REQUESTS = "REQ-044,REQ-046";
  loadBackendTs({
    "../db": "export const query = (...args) => globalThis.workerTestQuery(...args);",
    "../logs": "export const logEvent = (...args) => globalThis.workerTestEvents.push(args);",
    "./readiness": "export const activatedAt = () => new Date(0), workerEnabled = () => true, checkReadiness = async () => ({state:'ready'});",
    "./graph": "export const runComplianceAgent = async () => ({analysis_status:'completed', analysis_version:1});",
  });
  const { runWorkerOnce } = await import("../compliance-agent/worker.ts");
  const { workerFailure } = await import("../compliance-agent/worker-status.ts");
  await runWorkerOnce();
  assert.equal(workerFailure("REQ-044").stage, "latest_analysis");
  assert.ok(events.some(([, event, fields]) => event === "compliance.worker.failed" && fields.request === "REQ-044" && fields.code === "08006"));
  assert.ok(events.some(([, event, fields]) => event === "compliance.worker.analysis.done" && fields.request === "REQ-046"));
  assert.ok(!JSON.stringify(events).includes("private message"));
  fail = false;
  await runWorkerOnce();
  assert.equal(workerFailure("REQ-044"), undefined);
});
