// What the verifier's separate checks do to a finding, and how that reaches
// validation, the plan, the report and the card. The model is faked.
// Run from the project root: node --test backend/tests/compliance-verifier.test.mjs

import assert from "node:assert/strict";
import { test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";
import { upgradeFakeReplies } from "./helpers/model-replies.mjs";

upgradeFakeReplies();

const quiet = "export const logEvent = () => {};";
loadBackendTs({
  "../logs": quiet,
  "../../logs": quiet,
  "../pdf": "export const renderReportPdf = async () => Buffer.from('%PDF');",
  "../db": "export const query = () => { throw Error('unused'); };",
  "../azure/storage": "export const discardResponseFile = () => {}, matchesComplianceFile = () => {}, writeComplianceFile = () => {};",
  "./readiness": "export const activatedAt = () => null, checkReadiness = () => {}, workerEnabled = () => false;",
});
process.env.LLM_API_KEY = "test-only";

const { verifyFinding } = await import("../compliance-agent/assessment/verifier.ts");
const { coverageSummary, requirementResults } = await import("../compliance-agent/coverage.ts");
const { analysisCard } = await import("../compliance-agent/chat.ts");
const { reportTemplate } = await import("../compliance-agent/report-template.ts");
const { validateReviewedRecommendations } = await import("../compliance-agent/nodes/recommendations.ts");
const { gapsBySeverity, needsSeverityReview } = await import("../compliance-agent/schemas.ts");

const source = {
  chunk_id: "CH-1", regulation_id: "R", regulation_title_ar: "T", article_label: "A", article_number: "1",
  page_start: 1, page_end: 1, official_source_url: null, chunk_text: "The contract must state a term.",
};
const task = {
  task_id: "REQ-1:contract",
  requirement: { requirement_id: "REQ-1", text: "State a term", document_types: ["contract"], source_text: "term", source_chunk_ids: ["CH-1"] },
  document_type: "contract", document_id: "D", clauses: [], regulation_evidence: [source], source_evidence: [source], issues: [],
};
const gap = (extra = {}) => ({
  finding_id: "F-REQ-1:contract", requirement_id: "REQ-1", requirement: "State a term", document_type: "contract",
  status: "non_compliant", severity: "high", observation: "No term", gap: "The term is missing",
  document_evidence: [{ document_type: "contract", document_ref: "REQ-1/contract", page: 1, text: "Services", boxes: [] }],
  regulation_evidence: [{
    chunk_id: "CH-1", regulation_id: "R", regulation_title: "T", article_label: "A", article_number: "1",
    page_start: 1, page_end: 1, official_source_url: null, text: source.chunk_text,
  }],
  ...extra,
});

/** A reviewer that fails exactly the named checks. */
function reviewer(...failing) {
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify(Object.fromEntries(
    ["requirement", "status", "gap", "severity", "applicability", "materiality"].map((check) =>
      [check, { passed: !failing.includes(check), reason: `about ${check}` }]),
  )) } }] });
}
const review = async (...failing) => {
  reviewer(...failing);
  return (await verifyFinding(task, gap(), "en")).finding;
};
const results = (checks) => Object.fromEntries(checks.map((item) => [item.check, item.result]));
const row = (findings, coverage) => ({
  analysis_id: "00000000-0000-4000-8000-000000000000", request_id: "REQ-1", analysis_version: 1,
  analysis_status: "completed", language: "en", findings, analysis_report_path: null, generated_at: new Date(0),
  created_at: new Date(0),
  assessment_context: { request: null, documents: [], limitations: [], errors: [], coverage },
});
const report = (findings, coverage) => ({
  schema_version: "1.0", report_id: "r", request_id: "REQ-1", generated_at: new Date(0).toISOString(), language: "en",
  review_status: "pending_review", request: null, statistics_summary: "", executive_summary: "s",
  summary_source: "deterministic", summary_error: null, documents: [], findings, recommendations: [], limitations: [], coverage,
});

test("a severity disagreement keeps the gap, and leaves the severity to the officer", async () => {
  const finding = await review("severity");
  assert.deepEqual([finding.status, finding.severity, finding.gap], ["non_compliant", null, "The term is missing"]);
  assert.equal(finding.document_evidence.length, 1);
  assert.equal(finding.regulation_evidence.length, 1);
  assert.equal(finding.verification.status, "verified");
  assert.equal(finding.verification.reason_code, "SEVERITY_DISAGREEMENT");
  assert.equal(finding.verification.proposed_severity, "high");
  assert.equal(finding.verification.checks.find((c) => c.check === "severity").reason, "about severity");
  assert.equal(needsSeverityReview(finding), true);
});

test("every check is kept, and any other disagreement is not a confirmed gap", async () => {
  const finding = await review("status", "severity");
  assert.deepEqual([finding.status, finding.severity, finding.gap], ["insufficient_evidence", null, null]);
  assert.deepEqual(results(finding.verification.checks), {
    evidence: "passed", requirement: "passed", status: "failed", gap: "passed", severity: "failed", applicability: "passed", materiality: "passed",
  });
  assert.equal(finding.verification.reason, "about status\nabout severity");
  assert.equal(needsSeverityReview(finding), false);
  // Neither a gap nor met: the officer decides, with the first reading kept.
  assert.equal(finding.verification.reason_code, "REVIEWER_DISPUTED");
  assert.deepEqual([finding.verification.proposed_status, finding.verification.proposed_gap],
    ["non_compliant", "The term is missing"]);
  assert.equal(finding.document_evidence.length, 1);
  const [result] = requirementResults([finding], undefined, []);
  assert.equal(result.outcome, "officer_review");
});

test("a gap judged an ordinary remark is its own category, kept apart from disagreements", async () => {
  const finding = await review("materiality");
  assert.deepEqual([finding.status, finding.severity, finding.gap], ["insufficient_evidence", null, null]);
  assert.equal(finding.verification.status, "rejected");
  assert.equal(finding.verification.reason_code, "NOT_MATERIAL");
  assert.equal(finding.verification.reason, "about materiality");
  // The evidence stays for the officer.
  assert.equal(finding.document_evidence.length, 1);
  const [result] = requirementResults([finding], undefined, []);
  assert.equal(result.outcome, "not_material");
  assert.equal(analysisCard(row([finding]), "en").requirements[0].outcome, "not_material");
});

test("materiality with severity is still not material; with any other check it is a disagreement", async () => {
  assert.equal((await review("materiality", "severity")).verification.reason_code, "NOT_MATERIAL");
  const mixed = await review("materiality", "gap");
  assert.equal(mixed.verification.reason_code, "REVIEWER_DISPUTED");
  assert.equal(requirementResults([mixed], undefined, [])[0].outcome, "officer_review");
  // A failed evidence check is still a plain rejection.
  const unsupported = await review("requirement");
  assert.equal(unsupported.verification.reason_code, "SEMANTIC_VERIFICATION_FAILED");
  assert.equal(requirementResults([unsupported], undefined, [])[0].outcome, "verifier_rejected");
});

test("a reviewer reply without the materiality check is not used", async () => {
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify(Object.fromEntries(
    ["requirement", "status", "gap", "severity", "applicability"].map((check) => [check, { passed: true, reason: "ok" }]),
  )) } }] });
  await assert.rejects(verifyFinding(task, gap(), "en"), (error) => error.code === "MODEL_INVALID_OUTPUT");
});

test("evidence that does not match its source is its own category, with no model call", async () => {
  globalThis.fetch = async () => assert.fail("no model call expected");
  const forged = gap({ regulation_evidence: [{ ...gap().regulation_evidence[0], text: "Something else" }] });
  const { finding } = await verifyFinding(task, forged, "en");
  assert.deepEqual(results(finding.verification.checks), {
    evidence: "failed", requirement: "not_run", status: "not_run", gap: "not_run", severity: "not_run", applicability: "not_run", materiality: "not_run",
  });
  assert.equal(requirementResults([finding], undefined, [])[0].outcome, "evidence_invalid");
});

test("the card, the PDF and the plan show the undecided severity", async () => {
  const finding = await review("severity");
  const [requirement] = analysisCard(row([finding]), "en").requirements;
  assert.equal(requirement.outcome, "gap");
  assert.deepEqual([requirement.assessments[0].severityReview, requirement.assessments[0].proposedSeverity], [true, "high"]);
  assert.equal(requirement.assessments[0].evidence.verification.checks.length, 7);

  const html = reportTemplate(report([finding]));
  assert.match(html, /Priority · requires officer review/);
  assert.match(html, /Severity is justified: failed/);
  assert.doesNotMatch(html, /Priority · High/);

  const recommendation = {
    recommendation_id: `R-${finding.finding_id}`, finding_id: finding.finding_id, action: "Add a term",
    rationale: "Required", priority: null, regulation_chunk_ids: ["CH-1"],
  };
  validateReviewedRecommendations([finding], [recommendation]);
  assert.throws(() => validateReviewedRecommendations([finding], [{ ...recommendation, priority: "low" }]));
  assert.match(reportTemplate(report([finding]), { status: "approved", summary: "s", recommendations: [recommendation] }),
    /Priority · requires officer review/);
});

test("a gap with no severity and no recorded disagreement is still refused", () => {
  assert.throws(() => validateReviewedRecommendations([gap({ severity: null })], []), /INVALID_RECOMMENDATION_FINDING/);
});

test("undecided severities are not sorted as low", async () => {
  const undecided = await review("severity");
  const order = gapsBySeverity([gap({ severity: "medium" }), undecided, gap()]).map((f) => f.severity);
  assert.deepEqual(order, ["high", null, "medium"]);
});

test("unsupported documents go to manual review, and are not violations or failures", () => {
  const coverage = {
    rejected_requirements: [], document_issues: [],
    not_assessed: [{ requirement_id: "LETTER", requirement: "Submit a signed letter", document_type: null, reason: "UNMAPPED_REQUIREMENT" }],
  };
  const met = gap({ status: "compliant", severity: null, gap: null });
  const all = requirementResults([met], coverage, []);
  assert.deepEqual(all.map((r) => [r.requirementId, r.outcome, r.manualReview, r.complete]), [
    ["REQ-1", "compliant", false, true],
    ["LETTER", "unsupported_document", true, false],
  ]);
  assert.deepEqual(coverageSummary(all), { concluded: 1, applicable: 2, manualReview: 1, severityReview: 0 });

  const card = analysisCard(row([met], coverage), "en");
  assert.deepEqual(card.coverage, coverageSummary(all));
  const html = reportTemplate(report([met], coverage));
  const sections = html.split("<section>");
  const manual = sections.find((part) => part.startsWith("<h2>Requires manual review (1)"));
  assert.match(manual, /Submit a signed letter/);
  assert.match(manual, /Required document:/);
  assert.match(manual, /not met, not violated and not a technical failure/);
  // Listed there only.
  assert.equal(html.split("Submit a signed letter").length - 1, 1);
  assert.match(html, /Applicable requirements with an automated conclusion: 1 of 2/);
});

test("a partly unsupported gap is listed once and referred to from manual review", () => {
  const limitations = ["UNSUPPORTED_DOCUMENT_MAPPING:REQ-1"];
  const html = reportTemplate({ ...report([gap()]), limitations });
  const manual = html.split("<section>").find((part) => part.startsWith("<h2>Requires manual review (1)"));
  // Referred to by its text, never by its internal ID.
  assert.match(manual, /rest requiring manual review:<\/p><ul><li><span class="line"[^>]*>State a term<\/span><\/li><\/ul>/);
  assert.doesNotMatch(html, /REQ-1/);
  assert.match(html, /Also requires manual review/);
});
