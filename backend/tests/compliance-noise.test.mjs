// Ordinary document information must not become a gap or a review item.
// fetch is faked and no database is used.
// Run from the project root: node --test backend/tests/compliance-noise.test.mjs

import assert from "node:assert/strict";
import { test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";
import { upgradeFakeReplies } from "./helpers/model-replies.mjs";

upgradeFakeReplies();

// Events are kept so a test can see which rejection reason was logged.
const quiet = "export const logEvent = (...event) => { (globalThis.loggedEvents ??= []).push(event); };";
loadBackendTs({
  "../logs": quiet,
  "../../logs": quiet,
  "../db": "export const query = () => { throw Error('unused'); };",
});
process.env.LLM_API_KEY = "test-only";

const { evaluateTask } = await import("../compliance-agent/assessment/evaluator.ts");
const { verifyFinding } = await import("../compliance-agent/assessment/verifier.ts");
const { findingErrors } = await import("../compliance-agent/assessment/check-findings.ts");
const { TechnicalFailure } = await import("../compliance-agent/assessment/model-call.ts");

const chunk = {
  chunk_id: "C", regulation_id: "R", regulation_title_ar: "لائحة", article_label: "Article Five",
  article_number: "5", page_start: 3, page_end: 4, official_source_url: "https://example.invalid/law",
  chunk_text: "Customer data must stay in the Kingdom.",
};
const statement = "The team meets every Monday";
const clauseTask = {
  task_id: "clause/K1:contract",
  document_type: "contract",
  document_id: "DOC-1",
  requirement: {
    requirement_id: "clause/K1", text: statement, document_types: ["contract"],
    source_text: "", source_chunk_ids: ["C"],
  },
  clauses: [{ clause_id: "K1", text: statement, page_number: 1 }],
  source_evidence: [chunk],
  regulation_evidence: [chunk],
  issues: [],
};
const requirementTask = {
  ...clauseTask,
  task_id: "REQ-1:contract",
  requirement: { requirement_id: "REQ-1", text: "Keep data local", document_types: ["contract"],
    source_text: "Customer data must stay in the Kingdom.", source_chunk_ids: ["C"] },
};
const document = {
  ref: "REQ-1/contract", problem: null, cut: false,
  pages: [{ page: 1, text: `${statement}. Data is hosted in Riyadh.`, blocks: [
    { text: `${statement}. Data is hosted in Riyadh.`, box: [0.1, 0.1, 0.9, 0.2] },
  ] }],
};

const reply = (value) => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });
let calls = 0;
let bodies = [];
const model = (...replies) => {
  calls = 0;
  bodies = [];
  globalThis.loggedEvents = [];
  globalThis.fetch = async (_url, init) => {
    calls++;
    bodies.push(JSON.parse(init.body));
    if (!replies.length) throw new Error("unexpected model call");
    return reply(replies.shift());
  };
};
// The user message of the n-th request, parsed back from its ASSESSMENT TASK line.
const sentTask = (n = 0) => JSON.parse(
  bodies[n].messages.at(-1).content.match(/ASSESSMENT TASK:\n(.*)\n/)[1]);
const rejections = () => globalThis.loggedEvents
  .filter(([, name]) => name === "assessment.reply.failed").map(([, , fields]) => fields.reason);

const draft = (extra) => ({
  grounding: "supported", status: "compliant", severity: null, observation: "Observed", gap: null,
  gap_type: null, applicable_rule: true, document_evidence_ids: ["D-1"], regulation_chunk_ids: ["C"], ...extra,
});
const noRule = draft({
  status: "not_applicable", severity: null, gap: null,
  applicable_rule: false, regulation_chunk_ids: ["C"], observation: "An internal meeting routine.",
});

test("'no rule applies' with a gap contradicts itself and is asked again", async () => {
  const contradicting = { ...noRule, status: "non_compliant", severity: "low", gap: "Meeting minutes not stated",
    conformity: "not_governed", grounding: null, statement_support: "supported", rule_basis: "" };
  model(contradicting, noRule);
  const finding = await evaluateTask(clauseTask, document, "en");
  assert.deepEqual(rejections(), ["INCONSISTENT_VERDICT"]);
  assert.match(bodies[1].messages.at(-1).content, /INCONSISTENT_VERDICT/);
  assert.equal(finding.status, "not_applicable");
});

test("a clause review with no applicable rule is not_applicable, with no gap or severity", async () => {
  model(noRule);
  const finding = await evaluateTask(clauseTask, document, "en");
  assert.equal(finding.status, "not_applicable");
  assert.equal(finding.no_applicable_rule, true);
  assert.equal(finding.severity, null);
  assert.equal(finding.gap, null);
  assert.equal(finding.gap_type, undefined);
  assert.deepEqual(finding.regulation_evidence, []);
  assert.equal(finding.document_evidence[0].scope, "clause");
  assert.deepEqual(findingErrors([finding], [clauseTask], [document], "REQ-1"), []);
});

test("its review is decided by code, with no model call", async () => {
  model(noRule);
  const finding = await evaluateTask(clauseTask, document, "en");
  model();
  const result = await verifyFinding(clauseTask, finding, "en");
  assert.equal(calls, 0);
  assert.equal(result.verification_status, "skipped");
  assert.equal(result.finding.verification.reason_code, "NO_APPLICABLE_RULE");
  assert.equal(result.finding.status, "not_applicable");
});

test("'no rule applies' still needs the statement shown in the document", async () => {
  const bare = { ...noRule, document_evidence_ids: [] };
  model(bare, bare);
  await assert.rejects(evaluateTask(clauseTask, document, "en"), TechnicalFailure);
  assert.equal(calls, 2);
});

test("the signal is ignored on a regulatory requirement check", async () => {
  model(draft({ applicable_rule: false }));
  const finding = await evaluateTask(requirementTask, document, "en");
  assert.equal(finding.status, "compliant");
  assert.equal(finding.no_applicable_rule, undefined);
  assert.equal(finding.regulation_evidence[0].chunk_id, "C");
});

test("a reply without the field is assessed as before", async () => {
  const { applicable_rule: _unused, ...older } = draft({});
  model(older);
  const finding = await evaluateTask(clauseTask, document, "en");
  assert.equal(finding.status, "compliant");
});

test("a clause review whose search found nothing needs no model call", async () => {
  model();
  const empty = { ...clauseTask, regulation_evidence: [], source_evidence: [],
    requirement: { ...clauseTask.requirement, source_chunk_ids: [] } };
  const finding = await evaluateTask(empty, document, "ar");
  assert.equal(calls, 0);
  assert.equal(finding.status, "not_applicable");
  assert.equal(finding.no_applicable_rule, true);
  assert.deepEqual(findingErrors([finding], [empty], [document], "REQ-1"), []);
});

test("a failed search is never read as 'no rule applies'", async () => {
  model();
  const failed = { ...clauseTask, regulation_evidence: [], source_evidence: [], issues: ["REQUIREMENT_RETRIEVAL_FAILED"],
    requirement: { ...clauseTask.requirement, source_chunk_ids: [] } };
  const finding = await evaluateTask(failed, document, "en");
  assert.equal(finding.status, "insufficient_evidence");
  assert.equal(finding.no_applicable_rule, undefined);
});

test("validation refuses the flag on a requirement check or with a cited regulation", async () => {
  model(noRule);
  const finding = await evaluateTask(clauseTask, document, "en");
  const onRequirement = { ...finding, finding_id: "F-REQ-1:contract", requirement_id: "REQ-1", requirement: "Keep data local" };
  assert.deepEqual(findingErrors([onRequirement], [requirementTask], [document], "REQ-1"),
    ["INVALID_NO_RULE_FINDING:F-REQ-1:contract"]);
  const cited = { ...finding, regulation_evidence: [{
    chunk_id: "C", regulation_id: "R", regulation_title: "لائحة", article_label: "Article Five", article_number: "5",
    page_start: 3, page_end: 4, official_source_url: "https://example.invalid/law", text: chunk.chunk_text,
  }] };
  assert.deepEqual(findingErrors([cited], [clauseTask], [document], "REQ-1"),
    ["INVALID_NO_RULE_FINDING:F-clause/K1:contract"]);
});

test("a requirement naming two documents tells each check about the other", async () => {
  const both = { ...requirementTask, task_id: "REQ-4:commercial_registration", document_type: "commercial_registration",
    requirement: { ...requirementTask.requirement, requirement_id: "REQ-4",
      document_types: ["commercial_registration", "practice_license"] } };
  model(draft({}), draft({}));
  await evaluateTask(both, document, "en");
  assert.deepEqual(sentTask().other_document_types, ["practice_license"]);
  await evaluateTask(requirementTask, document, "en");
  assert.deepEqual(sentTask(1).other_document_types, []);
  assert.match(bodies[0].messages[0].content, /other_document_types/);
});

test("each missing-evidence rule is logged with its own reason", async () => {
  const bare = { ...noRule, document_evidence_ids: [] };
  model(bare, draft({ document_evidence_ids: [] }));
  await assert.rejects(evaluateTask(clauseTask, document, "en"), TechnicalFailure);
  assert.deepEqual(rejections(), ["NO_RULE_WITHOUT_DOCUMENT_EVIDENCE", "MISSING_DOCUMENT_EVIDENCE"]);
  model(draft({ regulation_chunk_ids: [] }), draft({ regulation_chunk_ids: [] }));
  await assert.rejects(evaluateTask(requirementTask, document, "en"), TechnicalFailure);
  assert.deepEqual(rejections(), ["MISSING_REGULATION_EVIDENCE", "MISSING_REGULATION_EVIDENCE"]);
});
