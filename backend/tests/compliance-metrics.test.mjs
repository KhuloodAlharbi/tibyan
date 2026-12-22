// Totals of one run through the real graph, evaluator and verifier. The model and
// the retrieval service are faked: no request leaves the process.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { loadBackendTs } from "../scripts/load-backend-ts.mjs";
import { upgradeFakeReplies } from "./helpers/model-replies.mjs";

upgradeFakeReplies();

const logs = "export const logEvent = (...args) => { globalThis.runLogs.push(args); };";
globalThis.runLogs = [];
loadBackendTs({
  "../logs": logs,
  "../../logs": logs,
  "../db": "export const withAnalysisOwner = () => {}, query = async () => [globalThis.chunk];",
  "../../db": "export const query = async () => [globalThis.chunk];",
  "../retry-state": `
    export const currentFingerprint = async () => null, retryState = () => null;
    export const incompatibility = () => null, RetryStateSchema = {};
    export const retrievalBaseUrl = () => "http://service.invalid";`,
  "./repository": `
    export const executeAnalysis = (input, again, assess) => assess("A-1", undefined, 3);
    export const completedAnalysis = () => {}, hasReportPdf = () => {}, rewriteNarrative = () => {};`,
  "./nodes/load-request": "export const loadRequest = async () => ({status:'loading_request'});",
  "./nodes/validate-documents": "export const validateDocuments = async () => globalThis.documents;",
  "./nodes/saved-report":
    "export const loadSavedAnalysis = () => {}, prepareSavedReport = () => {}, renderSavedReport = () => {};",
});
process.env.LLM_API_KEY = "test-only";
const { runComplianceAgent } = await import("../compliance-agent/graph.ts");

const SECRET = "A yearly review exists";
const TYPES = ["contract", "risk_assessment", "commercial_registration", "practice_license"];
globalThis.chunk = {
  chunk_id: "C", regulation_id: "R", regulation_title_ar: null, article_label: "1", article_number: "1",
  page_start: 1, page_end: 1, official_source_url: null, version_status: "current",
  chunk_text: "Review is required", metadata: null, rank: 1, final_rank: 1,
};
globalThis.documents = {
  status: "retrieving_evidence",
  documents: TYPES.map((type) => ({ document_type: type, status: "ready", pages_read: 1, reason: null })),
  document_paths: Object.fromEntries(TYPES.map((type) => [type, `${type}.jsonl`])),
  document_contents: TYPES.map((type) => ({
    ref: `REQ-001/${type}`, problem: null, cut: false, pages: [{ page: 1, text: SECRET, blocks: [] }],
  })),
};
const service = {
  regulation_id: "SAMA-OUTSOURCING-REQUIRED-DOCUMENTS", issues: [],
  requirements: [{ requirement_id: "ALPHA", text: "ALPHA requirement", document_types: ["contract"],
    source_text: "Review is required", source_chunk_ids: ["C"] }],
  documents: TYPES.map((type, i) => ({
    document_id: `d${i}`, document_type: type, clauses: [], issues: [],
    requirement_ids: type === "contract" ? ["ALPHA"] : [],
    retrievals: type === "contract" ? [{ query_id: "Q01", seconds: 0, error: null, results: [globalThis.chunk],
      query: { query: "q", origins: [{ document_id: "d0", path: "requirement", clause_id: null, requirement_id: "ALPHA" }] } }] : [],
  })),
};
const pass = { passed: true, reason: "ok" };
const replies = {
  compliance_assessment: { grounding: "supported", status: "compliant", severity: null, observation: "Observed",
    gap: null, document_evidence_ids: ["D-1"], regulation_chunk_ids: ["C"] },
  finding_verification: { requirement: pass, status: pass, gap: pass, severity: pass, applicability: pass, materiality: pass },
  final_assessment: { conclusion: "The item was reviewed.", gaps: {}, met: { contract_met: "The document shows it." }, undecided: {}, localized: {} },
};
const totals = JSON.stringify({ clause_extraction: { calls: 4, input_tokens: 1000, output_tokens: 200, call_ms: 9 },
  semantic_search: { calls: 60, call_ms: 5 } });

let runHeader;
function fake({ header = totals, evaluation = [] } = {}) {
  globalThis.fetch = async (url, { body, headers }) => {
    if (String(url).startsWith("http://service.invalid")) {
      runHeader = headers["X-Tibyan-Run"];
      return Response.json(service, { headers: { "X-Tibyan-Metrics": header } });
    }
    const name = JSON.parse(body).response_format.json_schema.name;
    const content = (name === "compliance_assessment" && evaluation.shift()) || JSON.stringify(replies[name]);
    return Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 100, completion_tokens: 10 } });
  };
}
const run = () => runComplianceAgent({ request_id: "REQ-001", language: "en" });
const logged = (name) => runLogs.filter(([, event]) => event === name).map(([, , fields]) => fields);
beforeEach(() => { runLogs.length = 0; });

test("one run's totals join both services under its request and version", async () => {
  fake({ evaluation: ["not json"] });
  assert.equal((await run()).status, "completed");
  assert.equal(runHeader, "REQ-001/v3");

  const stages = Object.fromEntries(logged("assessment.stage.total").map((item) => [item.stage, item]));
  assert.equal(stages.evaluation.calls, 2, "an unusable reply is still counted");
  assert.equal(stages.evaluation.retries, 1);
  assert.equal(stages.evaluation.input_tokens, 200);
  assert.equal(stages.verification.calls, 1);
  assert.equal(stages.clause_extraction.input_tokens, 1000);
  assert.ok("wall_ms" in stages.retrieval && "wall_ms" in stages.narrative);

  const [total] = logged("assessment.run.total");
  assert.deepEqual({ ...total, ms: 0 }, {
    request: "REQ-001", version: 3, status: "completed", findings: 1, failed_tasks: 0, narrative: "written",
    // 4 extraction, 2 evaluation, 1 verification, 1 narrative. Searches are not model calls.
    model_calls: 8, input_tokens: 1400, output_tokens: 240, retries: 1, ms: 0,
  });
  assert.deepEqual(logged("assessment.tasks.done"),
    [{ request: "REQ-001", version: 3, tasks: 1, assessed: 1, verifier_rejected: 0, technical_failures: 0 }]);
  assert.doesNotMatch(JSON.stringify(runLogs), new RegExp(`${SECRET}|test-only|Review is required`));
});

test("a bad metrics header never fails the assessment", async () => {
  for (const header of ["{", '{"Bad Stage":{"calls":1}}', '{"search":{"calls":"many"}}']) {
    fake({ header });
    assert.equal((await run()).status, "completed");
  }
  assert.equal(logged("assessment.metrics.skipped").length, 3);
});
