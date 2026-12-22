// Diagnostics that make a finished run traceable: why a shared answer was
// dropped, a corrected second attempt, and the saved retrieval trace.
// The model is faked; no database, storage or network.
// Run from the project root: node --test backend/tests/compliance-diagnostics.test.mjs
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";
import { upgradeFakeReplies } from "./helpers/model-replies.mjs";

upgradeFakeReplies();

const keep = "export const logEvent = (...event) => { (globalThis.loggedEvents ??= []).push(event); };";
loadBackendTs({
  "../logs": keep,
  "../../logs": keep,
  "../db": "export const query = () => { throw Error('unused'); };",
});
process.env.LLM_API_KEY = "test-only";
const { assessTasks } = await import("../compliance-agent/assessment/run-tasks.ts");
const { retryCorrection } = await import("../compliance-agent/assessment/evaluator.ts");
const { retrievalTrace, RetrievalTraceSchema } = await import("../compliance-agent/trace.ts");
const { AssessmentContextSchema } = await import("../compliance-agent/schemas.ts");

const passage = (id, rank = 1) => ({
  chunk_id: id, regulation_id: "R", regulation_title_ar: "T", article_label: "Article 8", article_number: "8",
  page_start: 1, page_end: 1, official_source_url: null, version_status: "current",
  chunk_text: `SECRET rule ${id}`, metadata: null, rank, final_rank: rank,
});
const requirement = (id) => ({
  task_id: `${id}:contract`, document_type: "contract", document_id: "d-contract", clauses: [], issues: [],
  requirement: { requirement_id: id, text: `Requirement ${id}`, document_types: ["contract"], source_text: "x", source_chunk_ids: [`C-${id}`] },
  regulation_evidence: [passage(`C-${id}`)], source_evidence: [passage(`C-${id}`)],
});
const documents = [{
  ref: "REQ-1/contract", problem: null, cut: false,
  pages: [1, 2].map((page) => ({ page, text: `contract page ${page}`, blocks: [] })),
}];
const yes = { passed: true, reason: "ok" };
const verdict = { requirement: yes, status: yes, gap: yes, severity: yes, applicability: yes, materiality: yes };
const draft = (item) => ({
  grounding: "supported", status: "compliant", severity: null, observation: "ok", gap: null, gap_type: null,
  document_evidence_ids: [item.document_evidence_ids?.[0] ?? "D-1"], regulation_chunk_ids: [item.source_chunk_ids[0]],
});

let requests;
/** change(kind, shared, answers, attempt) may alter the answers before they are sent */
function model(change = () => {}) {
  requests = [];
  globalThis.fetch = async (_url, { body }) => {
    const request = JSON.parse(body);
    requests.push(request);
    const { name } = request.response_format.json_schema;
    const shared = name.endsWith("_batch");
    const content = request.messages[1].content;
    let items;
    if (name.startsWith("finding")) {
      const input = JSON.parse(content);
      items = shared ? input.findings : [input];
    } else {
      const parsed = JSON.parse(content.split(shared ? "ASSESSMENT TASKS:\n" : "ASSESSMENT TASK:\n")[1].split("\n\nREGULATORY")[0]);
      items = shared ? parsed : [parsed];
    }
    const kind = name.startsWith("finding") ? "verify" : "assess";
    const answers = items.map((item) => ({ item_id: item.item_id, ...(kind === "verify" ? verdict : draft(item)) }));
    change(kind, shared, answers, requests.filter((r) => r.response_format.json_schema.name === name).length);
    const { item_id: _id, ...single } = answers[0] ?? {};
    return Response.json({ choices: [{ message: { content: JSON.stringify(shared ? { items: answers } : single) } }] });
  };
}
const run = (tasks) => assessTasks(tasks, { requestId: "REQ-1", documents, language: "en", anyQueryFailed: false });
const batchLines = (step) => (globalThis.loggedEvents ?? [])
  .filter(([, name, fields]) => name === "assessment.batch" && fields.step === step).map(([, , fields]) => fields);

beforeEach(() => {
  globalThis.loggedEvents = [];
  delete process.env.COMPLIANCE_ASSESSMENT_BATCH_SIZE;
});

test("a shared evaluation logs why each answer was dropped, by code only", async () => {
  model((kind, shared, answers) => {
    if (kind !== "assess" || !shared) return;
    answers[1].regulation_chunk_ids = ["NOT-IN-REQUEST"];
    answers.splice(2, 1);
  });
  const result = await run(["R1", "R2", "R3", "R4"].map(requirement));
  assert.equal(result.findings.length, 4, "dropped checks are still asked about alone");
  const [line] = batchLines("evaluation");
  assert.equal(line.dropped, 2);
  assert.equal(line.drop_reasons, "INVALID_EVIDENCE_IDS:1 NOT_ANSWERED:1");
  assert.equal(batchLines("verification")[0].drop_reasons, undefined, "nothing dropped, nothing listed");
});

test("a shared review logs a malformed verdict by its field names", async () => {
  model((kind, shared, answers) => {
    if (kind === "verify" && shared) delete answers[0].materiality;
  });
  await run(["R1", "R2"].map(requirement));
  assert.equal(batchLines("verification")[0].drop_reasons, "INVALID_SHAPE materiality:1");
});

test("the second attempt of a single check says what was wrong with the first", async () => {
  process.env.COMPLIANCE_ASSESSMENT_BATCH_SIZE = "1";
  model((kind, _shared, answers, attempt) => {
    if (kind === "assess" && attempt === 1) answers[0].regulation_chunk_ids = ["NOT-IN-REQUEST"];
  });
  const result = await run([requirement("R1")]);
  assert.equal(result.findings[0].status, "compliant");
  const assess = requests.filter((r) => r.response_format.json_schema.name === "compliance_assessment");
  assert.equal(assess.length, 2);
  assert.equal(assess[0].messages.length, 2);
  assert.equal(assess[1].messages.length, 3);
  assert.match(assess[1].messages[2].content, /INVALID_EVIDENCE_IDS/);
  assert.match(assess[1].messages[2].content, /appear in this request/);
  assert.match(retryCorrection(new SyntaxError("x")), /INVALID_JSON.*output schema/);
});

const evidence = {
  regulation_id: "REG", issues: [],
  requirements: [{ requirement_id: "REQ-03", text: "SECRET requirement", document_types: ["contract"],
    source_text: "SECRET source", source_chunk_ids: ["c-src"] }],
  documents: [{
    document_id: "doc-1", document_type: "contract", requirement_ids: ["REQ-03"], issues: [],
    skipped_statements: { identity: 2 },
    clauses: [{ clause_id: "K1", text: "SECRET clause", page_number: 2 },
      { clause_id: "K2", text: "SECRET clause", page_number: 1, page_numbers: [1, 2] }],
    retrievals: [{
      query_id: "Q1", seconds: 0.1, error: null,
      query: { query: "SECRET query", origins: [{ document_id: "doc-1", path: "clause", clause_id: "K1", requirement_id: null }] },
      results: [passage("c-b", 2), passage("c-a", 1)],
    }, {
      query_id: "Q2", seconds: 0.1, error: "SEARCH_FAILED", results: [],
      query: { query: "SECRET query", origins: [{ document_id: "doc-1", path: "requirement", clause_id: null, requirement_id: "REQ-03" }] },
    }],
  }],
};

test("the retrieval trace keeps ids, pages and ranks, and no text", () => {
  const trace = retrievalTrace(evidence);
  assert.doesNotMatch(JSON.stringify(trace), /SECRET/);
  RetrievalTraceSchema.parse(trace);
  const [document] = trace.documents;
  assert.deepEqual(document.clauses, [{ clause_id: "K1", pages: [2] }, { clause_id: "K2", pages: [1, 2] }]);
  assert.deepEqual(document.queries[0], { query_id: "Q1", origins: [["clause", "K1"]], error: null, hits: [["c-a", 1], ["c-b", 2]] });
  assert.deepEqual(document.queries[1].origins, [["requirement", "REQ-03"]]);
  assert.equal(document.queries[1].error, "SEARCH_FAILED");
  assert.deepEqual(trace.requirements, [{ requirement_id: "REQ-03", document_types: ["contract"], source_chunk_ids: ["c-src"] }]);
});

test("a saved context keeps its trace; an unreadable trace is dropped, not fatal", () => {
  const base = { request: null, documents: [], limitations: [], errors: [] };
  assert.equal(AssessmentContextSchema.parse({ ...base, trace: retrievalTrace(evidence) }).trace.version, 1);
  const broken = AssessmentContextSchema.parse({ ...base, trace: { version: "x" } });
  assert.equal(broken.trace, undefined);
  assert.equal(AssessmentContextSchema.parse(base).trace, undefined, "older versions have none");
});
