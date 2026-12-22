// Whether an extracted requirement is really imposed by its regulation chunk:
// how that is decided, and how it reaches the card, the report and the plan.
// The model and the database are faked.
// Run from the project root: node --test backend/tests/compliance-grounding.test.mjs

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";
import { upgradeFakeReplies } from "./helpers/model-replies.mjs";

upgradeFakeReplies();

const quiet = "export const logEvent = () => {};";
loadBackendTs({
  "../logs": quiet,
  "../../logs": quiet,
  "../pdf": "export const renderReportPdf = async () => Buffer.from('%PDF');",
  "../db": "export const query = () => { throw Error('unused'); };",
  "../../db": "export const query = (...args) => globalThis.testQuery(...args);",
  "../retry-state": "export const currentFingerprint = async () => null, retrievalBaseUrl = () => 'http://retrieval';",
  "../azure/storage": "export const discardResponseFile = () => {}, matchesComplianceFile = () => {}, writeComplianceFile = () => {};",
  "./readiness": "export const activatedAt = () => null, checkReadiness = () => {}, workerEnabled = () => false;",
});
process.env.LLM_API_KEY = "test-only";

const { evaluateTask } = await import("../compliance-agent/assessment/evaluator.ts");
const { verifyFinding } = await import("../compliance-agent/assessment/verifier.ts");
const { buildAssessmentPlan } = await import("../compliance-agent/assessment/planner.ts");
const { findingErrors } = await import("../compliance-agent/assessment/check-findings.ts");
const { retrieveEvidence } = await import("../compliance-agent/nodes/retrieve-evidence.ts");
const { coverageSummary, requirementResults } = await import("../compliance-agent/coverage.ts");
const { planFollowUp } = await import("../compliance-agent/plan-follow-up.ts");
const { analysisCard } = await import("../compliance-agent/chat.ts");
const { reportTemplate } = await import("../compliance-agent/report-template.ts");

const chunk = {
  chunk_id: "CH-1", regulation_id: "R", regulation_title_ar: "T", article_label: "A", article_number: "1",
  page_start: 1, page_end: 1, official_source_url: null, version_status: "current",
  chunk_text: "The draft contract must be submitted.", metadata: null, rank: 1, final_rank: 1,
};
const PARAPHRASE = "Provide a draft of the agreement";
/** sourceText "" is what the service sends when the quotation did not match. */
const task = (sourceText = "") => ({
  task_id: "REQ-1:contract",
  requirement: {
    requirement_id: "REQ-1", text: PARAPHRASE, document_types: ["contract"],
    source_text: sourceText, source_chunk_ids: ["CH-1"],
  },
  document_type: "contract", document_id: "D", clauses: [],
  regulation_evidence: [chunk], source_evidence: [chunk], issues: [],
});
const document = {
  ref: "REQ-1/contract", problem: null, cut: false,
  pages: [{ page: 1, text: "Draft services agreement", blocks: [] }],
};
const draft = (grounding, status = "compliant", extra = {}) => ({
  grounding, status, severity: null, observation: "Explained", gap: null,
  document_evidence_ids: ["D-1"], regulation_chunk_ids: ["CH-1"], ...extra,
});
const checks = (failing = []) => Object.fromEntries(
  ["requirement", "status", "gap", "severity", "applicability", "materiality"].map((name) =>
    [name, { passed: !failing.includes(name), reason: `about ${name}` }]),
);

let calls;
/** Replies by output schema name. */
function model(replies) {
  calls = [];
  globalThis.fetch = async (_url, { body }) => {
    const request = JSON.parse(body);
    const name = request.response_format.json_schema.name;
    calls.push(name);
    assert.ok(name in replies, `unexpected call: ${name}`);
    return Response.json({ choices: [{ message: { content: JSON.stringify(replies[name]) } }] });
  };
}
async function assess(assessmentTask, replies) {
  model(replies);
  const evaluated = await evaluateTask(assessmentTask, document, "en");
  return (await verifyFinding(assessmentTask, evaluated, "en")).finding;
}
const outcomeOf = (finding) => requirementResults([finding], undefined, [])[0].outcome;
const errorsOf = (finding, assessmentTask) => findingErrors([finding], [assessmentTask], [document], "REQ-1");

beforeEach(() => { calls = []; });

test("a paraphrased requirement the chunk supports is assessed and verified", async () => {
  const finding = await assess(task(), { compliance_assessment: draft("supported"), finding_verification: checks() });
  assert.deepEqual(calls, ["compliance_assessment", "finding_verification"]);
  assert.deepEqual([finding.status, finding.grounding, finding.verification.status], ["compliant", "supported", "verified"]);
  assert.equal(outcomeOf(finding), "compliant");
  assert.equal(finding.regulation_evidence[0].text, chunk.chunk_text);
});

for (const grounding of ["unsupported", "uncertain"]) {
  test(`${grounding}: code drops any verdict, with no verifier call`, async () => {
    // The model ignores the instruction and still reports a gap.
    const finding = await assess(task(), {
      compliance_assessment: draft(grounding, "non_compliant", { severity: "high", gap: "No yearly review" }),
    });
    assert.deepEqual(calls, ["compliance_assessment"]);
    assert.deepEqual([finding.status, finding.severity, finding.gap], ["insufficient_evidence", null, null]);
    assert.deepEqual(finding.document_evidence, []);
    assert.equal(finding.regulation_evidence[0].text, chunk.chunk_text);
    assert.equal(outcomeOf(finding), "grounding_unconfirmed");
    assert.deepEqual(errorsOf(finding, task()), []);
  });
}

test("unmatched quote with a document that lacks evidence: the requirement alone is verified", async () => {
  const insufficient = draft("supported", "insufficient_evidence");
  const passed = await assess(task(), { compliance_assessment: insufficient, requirement_grounding: { requirement: { passed: true, reason: "ok" } } });
  assert.deepEqual(calls, ["compliance_assessment", "requirement_grounding"]);
  assert.equal(outcomeOf(passed), "insufficient_evidence");
  assert.deepEqual(passed.verification.checks, [{ check: "requirement", result: "passed", reason: null }]);

  const failed = await assess(task(), { compliance_assessment: insufficient, requirement_grounding: { requirement: { passed: false, reason: "adds a duty" } } });
  assert.equal(outcomeOf(failed), "grounding_unconfirmed");
  assert.deepEqual([failed.grounding, failed.verification.status, failed.verification.reason], ["uncertain", "rejected", "adds a duty"]);
});

test("matched quote with a document that lacks evidence: no extra call", async () => {
  const finding = await assess(task("The draft contract"), { compliance_assessment: draft("supported", "insufficient_evidence") });
  assert.deepEqual(calls, ["compliance_assessment"]);
  assert.equal(outcomeOf(finding), "insufficient_evidence");
});

test("the reviewer disputing the requirement is a grounding failure, other disputes go to the officer", async () => {
  const disputed = await assess(task(), { compliance_assessment: draft("supported"), finding_verification: checks(["requirement"]) });
  assert.equal(outcomeOf(disputed), "grounding_unconfirmed");
  const other = await assess(task(), { compliance_assessment: draft("supported"), finding_verification: checks(["status"]) });
  assert.equal(outcomeOf(other), "officer_review");
});

test("the card, PDF and plan tell it apart from missing evidence, and quote only the regulation", async () => {
  const finding = await assess(task(), { compliance_assessment: draft("unsupported") });
  const results = requirementResults([finding], undefined, []);
  assert.deepEqual([coverageSummary(results).concluded, coverageSummary(results).applicable], [0, 1]);
  const [followUp] = planFollowUp(results);
  assert.deepEqual([followUp.confirmSource, followUp.evidenceDocuments], [true, []]);

  const card = analysisCard({
    analysis_id: "00000000-0000-4000-8000-000000000000", request_id: "REQ-1", analysis_version: 1,
    analysis_status: "completed", language: "en", findings: [finding], analysis_report_path: null,
    generated_at: new Date(0), created_at: new Date(0), assessment_context: null,
  }, "en");
  assert.equal(card.requirements[0].outcome, "grounding_unconfirmed");
  assert.match(card.requirements[0].assessments[0].detail, /does not support the extracted requirement/);

  const html = reportTemplate({
    schema_version: "1.0", report_id: "r", request_id: "REQ-1", generated_at: new Date(0).toISOString(), language: "en",
    review_status: "pending_review", request: null, statistics_summary: "", executive_summary: "s",
    summary_source: "deterministic", summary_error: null, documents: [], findings: [finding], recommendations: [], limitations: [],
  });
  assert.match(html, /Manual review: regulatory basis not confirmed/);
  const quotes = html.match(/<blockquote>.*?<\/blockquote>/gs).join("");
  assert.ok(quotes.includes(chunk.chunk_text));
  assert.ok(!quotes.includes(PARAPHRASE));
});

test("a finding saved before grounding existed is read as before", () => {
  const old = {
    finding_id: "F-REQ-1:contract", requirement_id: "REQ-1", requirement: PARAPHRASE, document_type: "contract",
    status: "insufficient_evidence", severity: null, observation: "Observed", gap: null,
    document_evidence: [], regulation_evidence: [],
  };
  assert.equal(outcomeOf(old), "insufficient_evidence");
});

test("the source chunk is read by its ID, even when no search returned it", async () => {
  const service = {
    regulation_id: "SAMA-OUTSOURCING-REQUIRED-DOCUMENTS", issues: [],
    requirements: [task().requirement],
    documents: ["contract", "risk_assessment", "commercial_registration", "practice_license"].map((type) => ({
      document_id: type, document_type: type, clauses: [], issues: [],
      requirement_ids: type === "contract" ? ["REQ-1"] : [], retrievals: [],
    })),
  };
  globalThis.fetch = async () => Response.json(service);
  let asked;
  globalThis.testQuery = async (sql, values) => {
    asked = values;
    assert.match(sql, /chunk_id = ANY\(\$1::text\[\]\)/);
    const { rank, final_rank, ...row } = chunk;
    return [row];
  };
  const types = ["contract", "risk_assessment", "commercial_registration", "practice_license"];
  const state = {
    documents: types.map((document_type) => ({ document_type, status: "ready" })),
    document_paths: Object.fromEntries(types.map((type) => [type, "path"])),
  };
  const update = await retrieveEvidence(state);
  assert.deepEqual(asked, [["CH-1"]]);
  const [planned] = buildAssessmentPlan(update.evidence).tasks;
  assert.deepEqual(planned.source_evidence.map((item) => item.chunk_text), [chunk.chunk_text]);
  assert.ok(!planned.issues.includes("INCOMPLETE_REQUIREMENT_SOURCE_EVIDENCE"));

  globalThis.testQuery = async () => { throw Error("down"); };
  assert.deepEqual((await retrieveEvidence(state)).errors, ["SOURCE_CHUNKS_UNAVAILABLE"]);
});
