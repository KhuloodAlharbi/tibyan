// The evidence behind a finding: verification result, clause or page citation,
// what the conversation card shows, and the PDF warning. fetch is faked and no
// database is used.
// Run from the project root: node --test backend/tests/compliance-evidence.test.mjs

import assert from "node:assert/strict";
import { test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";
import { upgradeFakeReplies } from "./helpers/model-replies.mjs";

upgradeFakeReplies();

const quiet = "export const logEvent = () => {};";
loadBackendTs({
  "../logs": quiet,
  "../../logs": quiet,
  "../db": "export const query = () => { throw Error('unused'); };",
  "./readiness": "export const activatedAt = () => null, checkReadiness = () => {}, workerEnabled = () => false;",
});
process.env.LLM_API_KEY = "test-only";

const { evaluateTask } = await import("../compliance-agent/assessment/evaluator.ts");
const { verifyFinding } = await import("../compliance-agent/assessment/verifier.ts");
const { analysisCard } = await import("../compliance-agent/chat.ts");
const { reportTemplate } = await import("../compliance-agent/report-template.ts");
const { verificationOf } = await import("../compliance-agent/coverage.ts");
const evidenceIn = (card) => card.requirements[0].assessments[0].evidence;

const chunk = {
  chunk_id: "C", regulation_id: "R", regulation_title_ar: "لائحة", article_label: "Article Five",
  article_number: "5", page_start: 3, page_end: 4, official_source_url: "https://example.invalid/law",
  chunk_text: "A yearly review is required",
};
const task = {
  task_id: "ALPHA:contract",
  document_type: "contract",
  requirement: { requirement_id: "ALPHA", text: "Review", source_text: "Review", source_chunk_ids: ["C"] },
  clauses: [{ clause_id: "K1", text: "reviewed every year", page_number: 1 }],
  source_evidence: [chunk],
  regulation_evidence: [chunk],
  issues: [],
};
const document = {
  ref: "REQ-1/contract", problem: null, cut: false,
  pages: [{ page: 1, text: "The service is reviewed every year by the bank.", blocks: [
    { text: "The service is reviewed every year by the bank.", box: [0.1, 0.1, 0.9, 0.2] },
  ] }],
};

const reply = (value) => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });
const assessment = (ids) => ({
  grounding: "supported", status: "compliant", severity: null, observation: "Observed", gap: null,
  document_evidence_ids: ids, regulation_chunk_ids: ["C"],
});
const verdict = (supported, reason) => ({
  requirement: { passed: true, reason: "ok" }, status: { passed: supported, reason: reason },
  gap: { passed: true, reason: "ok" }, severity: { passed: true, reason: "ok" },
  applicability: { passed: true, reason: "ok" },
  materiality: { passed: true, reason: "ok" },
});
const model = (...replies) => {
  globalThis.fetch = async () => reply(replies.shift());
};

async function assess(ids = ["D-1"]) {
  model(assessment(ids));
  return evaluateTask(task, document, "en");
}

test("clause and page citations are told apart, and the article number is kept", async () => {
  const finding = await assess(["D-1", "D-2"]);
  assert.deepEqual(finding.document_evidence.map((item) => [item.scope, item.boxes.length]), [["clause", 1], ["page", 0]]);
  assert.equal(finding.regulation_evidence[0].article_number, "5");
});

test("the requirement's source passage is added when the model cites another", async () => {
  const other = { ...chunk, chunk_id: "OTHER" };
  model({ ...assessment(["D-1"]), regulation_chunk_ids: ["OTHER"] });
  const finding = await evaluateTask({ ...task, regulation_evidence: [chunk, other] }, document, "en");
  assert.deepEqual(finding.regulation_evidence.map((item) => item.chunk_id), ["C", "OTHER"]);
});

test("a disputed finding keeps its evidence, the verifier's reason and the original verdict", async () => {
  const finding = await assess();
  model(verdict(false, "The clause does not mention a yearly cycle."));
  const result = await verifyFinding(task, finding, "en");
  assert.equal(result.finding.status, "insufficient_evidence");
  const { checks: _checks, ...verification } = result.finding.verification;
  assert.deepEqual(verification, {
    status: "rejected", reason_code: "REVIEWER_DISPUTED",
    reason: "The clause does not mention a yearly cycle.",
    proposed_status: finding.status, proposed_gap: finding.gap, proposed_severity: finding.severity,
  });
  assert.equal(result.finding.document_evidence.length, 1);
  assert.equal(result.finding.regulation_evidence.length, 1);
});

test("an accepted finding is marked verified", async () => {
  const finding = await assess();
  model(verdict(true, "ok"));
  const result = await verifyFinding(task, finding, "en");
  assert.equal(result.finding.verification.status, "verified");
});

const row = (findings, limitations = []) => ({
  analysis_id: "00000000-0000-4000-8000-000000000000", analysis_version: 1, analysis_status: "failed",
  analysis_report_path: null, generated_at: null, created_at: new Date(0), findings,
  assessment_context: { request: null, documents: [], limitations, errors: [] },
});

test("a missing mandatory textual provision uses all extracted pages internally and no document citation in the card", async () => {
  const direct = { ...task, requirement: { ...task.requirement, document_types: ["contract"] } };
  const full = { ...document, pages: [...document.pages, { page: 2, text: "No further terms." }] };
  const draft = { ...assessment([]), status: "non_compliant", severity: "medium",
    gap: "Required audit access not stated", gap_type: "missing_provision" };
  model(draft);
  const finding = await evaluateTask(direct, full, "en");
  assert.equal(finding.absence_review, true);
  assert.deepEqual(finding.document_evidence.map((item) => item.page), [1, 2]);
  assert.equal(finding.regulation_evidence[0].chunk_id, "C");
  model(verdict(true, "Both pages reviewed"));
  const result = await verifyFinding(direct, finding, "en");
  assert.equal(result.finding.verification.status, "verified");
  const card = analysisCard(row([result.finding]), "en");
  assert.deepEqual(evidenceIn(card).documents, []);
  assert.equal(evidenceIn(card).regulations.length, 1);
  model(draft);
  const incomplete = await evaluateTask({ ...direct, requirement: { ...direct.requirement, document_types: ["contract", "risk_assessment"] } }, full, "en");
  assert.equal(incomplete.status, "insufficient_evidence");
  assert.equal(incomplete.absence_review, undefined);
  model(draft);
  const blank = await evaluateTask(direct, { ...full, pages: [...full.pages, { page: 3, text: "" }] }, "en");
  assert.equal(blank.status, "insufficient_evidence");
});

test("the card carries evidence for every finding, compliant ones included", async () => {
  const finding = await assess();
  model(verdict(true, "ok"));
  const { finding: verified } = await verifyFinding(task, finding, "en");
  const card = analysisCard(row([verified]), "en");
  assert.equal(card.requirements.length, 1);
  assert.equal(card.requirements[0].outcome, "compliant");
  const { evidence } = card.requirements[0].assessments[0];
  assert.equal(evidence.verification.status, "verified");
  assert.deepEqual(evidence.documents.map((d) => [d.ref, d.page, d.scope]), [["REQ-1/contract", 1, "clause"]]);
  assert.deepEqual(evidence.regulations[0], {
    id: "C", title: "لائحة", article: "Article Five", articleNumber: "5", pageStart: 3, pageEnd: 4,
    url: "https://example.invalid/law", text: "A yearly review is required", file: null, regions: [],
  });
});

test("a link that is not http(s) is not passed on", async () => {
  const finding = await assess();
  finding.regulation_evidence[0].official_source_url = "javascript:alert(1)";
  assert.equal(evidenceIn(analysisCard(row([finding]), "en")).regulations[0].url, null);
});

test("older versions: a listed rejection is recognised, otherwise unknown", async () => {
  const { verification: _verification, ...old } = await assess();
  const rejected = { ...old, status: "insufficient_evidence" };
  const limitations = ["ALPHA:contract:SEMANTIC_VERIFICATION_FAILED"];
  assert.equal(verificationOf(old, []), null);
  assert.equal(evidenceIn(analysisCard(row([old]), "en")).verification.status, "unknown");
  const card = analysisCard(row([rejected], limitations), "en");
  assert.equal(card.requirements[0].outcome, "verifier_rejected");
  assert.equal(evidenceIn(card).verification.status, "rejected");
  assert.equal(evidenceIn(card).verification.reason, null);
  assert.ok(evidenceIn(card).verification.summary);
  assert.equal(evidenceIn(card).documents.length, 1);
});

test("the PDF warns about unverified evidence and shows why", async () => {
  const finding = await assess();
  model(verdict(false, "No yearly cycle <stated>."));
  const { finding: rejected } = await verifyFinding(task, finding, "en");
  const report = {
    language: "en", request: null, request_id: "REQ-1", report_id: "A", generated_at: new Date(0).toISOString(),
    executive_summary: "s", statistics_summary: "s", summary_source: "deterministic", documents: [],
    findings: [rejected], limitations: [],
  };
  // A disputed reading goes to the officer in business language: the
  // reviewer's own sentence is not shown.
  const html = reportTemplate(report);
  assert.equal(rejected.verification.reason_code, "REVIEWER_DISPUTED");
  assert.match(html, /Needs officer review/);
  assert.match(html, /Action required from the compliance officer/);
  assert.doesNotMatch(html, /No yearly cycle/);
  // Evidence that failed its check is still flagged as unverified, with why.
  const unsupported = { ...rejected, verification: { ...rejected.verification, reason_code: "SEMANTIC_VERIFICATION_FAILED", checks: undefined } };
  const flagged = reportTemplate({ ...report, findings: [unsupported] });
  assert.match(flagged, /Unverified evidence/);
  assert.match(flagged, /No yearly cycle &lt;stated&gt;\./);
  assert.doesNotMatch(reportTemplate({ ...report, findings: [finding] }), /Unverified evidence/);
});
