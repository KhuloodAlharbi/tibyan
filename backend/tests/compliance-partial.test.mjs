// Failure classification and what a partial assessment allows. The database,
// storage, PDF renderer and search are replaced, and fetch is faked.
// Run from the project root: node --test backend/tests/compliance-partial.test.mjs

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

const quiet = "export const logEvent = () => {};";
const storage = `
  export const complianceFileExists = async () => false;
  export const readComplianceFile = async () => { throw Error("nothing stored"); };
  export const writeComplianceFile = async () => { throw Error("a partial assessment must not be stored"); };
  export const matchesComplianceFile = async () => false, discardResponseFile = async () => {};`;
loadBackendTs({
  "../logs": quiet,
  "../../logs": quiet,
  "../db": "export const query = async () => [globalThis.row]; export const transaction = () => {}, withAnalysisOwner = () => {};",
  "../azure/storage": storage,
  "../../azure/storage": storage,
  "../pdf": "export const renderReportPdf = async (report) => { globalThis.rendered = report; return Buffer.from('%PDF'); };",
  "./pdf": "export const renderReportPdf = async (report) => { globalThis.rendered = report; return Buffer.from('%PDF'); };",
  "../qa/search": "export const searchRegulations = async () => [];",
});
process.env.LLM_API_KEY = "test-only";

const { isPartial, requirementResults } = await import("../compliance-agent/coverage.ts");
const { reportTemplate } = await import("../compliance-agent/report-template.ts");
const { reportFile } = await import("../compliance-agent/files.ts");
const { completedAnalysis, answerableAnalysis } = await import("../compliance-agent/repository.ts");
const { draftPlanPdf, prepareResponseFiles } = await import("../compliance-agent/response.ts");
const { commandReply } = await import("../compliance-agent/intent.ts");

const ID = "00000000-0000-4000-8000-000000000000";
const finding = (requirement, document, status, extra = {}) => ({
  finding_id: `F-${requirement}:${document}`, requirement_id: requirement, requirement: `${requirement} text`,
  document_type: document, status, severity: status === "non_compliant" ? "high" : null, observation: "Observed",
  gap: status === "non_compliant" ? "A gap" : null, document_evidence: [], regulation_evidence: [], ...extra,
});
const skipped = (requirement, document, reason) =>
  ({ requirement_id: requirement, requirement: `${requirement} text`, document_type: document, reason });
const rejectedBy = { status: "rejected", reason_code: "SEMANTIC_VERIFICATION_FAILED", reason: "Not shown" };

const FINDINGS = [
  finding("MET", "contract", "compliant"),
  finding("REJECTED", "contract", "insufficient_evidence", { verification: rejectedBy }),
  finding("THIN", "contract", "insufficient_evidence"),
  finding("LONG", "risk_assessment", "insufficient_evidence", { observation: "No (CONTEXT_LIMIT_EXCEEDED)." }),
  finding("BOTH", "practice_license", "compliant"),
];
const NOT_ASSESSED = [
  skipped("LONG", "risk_assessment", "CONTEXT_LIMIT_EXCEEDED"),
  skipped("BOTH", "commercial_registration", "MODEL_NETWORK"),
  skipped("OTHER", null, "UNMAPPED_REQUIREMENT"),
];
const coverage = { rejected_requirements: ["Source text not found"], document_issues: [], not_assessed: NOT_ASSESSED };
const context = (errors = ["ASSESSMENT_INCOMPLETE"]) =>
  ({ request: null, documents: [], limitations: [], errors, coverage });
const partialRow = () => ({
  analysis_id: ID, request_id: "REQ-1", analysis_version: 2, analysis_status: "failed", language: "en",
  findings: FINDINGS, assessment_context: context(), analysis_report_path: null, generated_at: null,
  created_at: new Date(0),
});

beforeEach(() => {
  globalThis.row = partialRow();
  globalThis.rendered = null;
  globalThis.fetch = async () => assert.fail("no model call expected");
});

test("each requirement appears once, with its own kind of outcome", () => {
  const results = requirementResults(FINDINGS, coverage, []);
  assert.deepEqual(results.map((r) => r.requirementId).sort(), ["BOTH", "LONG", "MET", "OTHER", "REJECTED", "THIN"]);
  const outcome = Object.fromEntries(results.map((r) => [r.requirementId, [r.outcome, r.complete]]));
  assert.deepEqual(outcome, {
    MET: ["compliant", true],
    REJECTED: ["verifier_rejected", false],
    THIN: ["insufficient_evidence", false],
    LONG: ["input_too_long", false],
    OTHER: ["unsupported_document", false],
    // One document passed, the other failed technically: not met.
    BOTH: ["technical_failure", false],
  });
  const both = results.find((r) => r.requirementId === "BOTH");
  assert.deepEqual(both.assessments.map((a) => [a.document, a.outcome]),
    [["practice_license", "compliant"], ["commercial_registration", "technical_failure"]]);
});

test("a gap stays visible when another document could not be assessed", () => {
  const [result] = requirementResults(
    [finding("G", "contract", "non_compliant")],
    { ...coverage, not_assessed: [skipped("G", "risk_assessment", "RETRIEVAL_FAILED")] }, [],
  );
  assert.deepEqual([result.outcome, result.complete], ["gap", false]);
});

test("a review-only plan keeps the contract and all nine manual requirements from the saved version", async () => {
  const manual = Array.from({ length: 9 }, (_, i) => skipped(`FORM-${i + 1}`, null, "UNMAPPED_REQUIREMENT"));
  globalThis.row = {
    ...partialRow(), analysis_status: "completed", generated_at: new Date(0),
    findings: [finding("CONTRACT", "contract", "insufficient_evidence"),
      finding("REGISTRATION", "commercial_registration", "compliant"), finding("RISK", "risk_assessment", "compliant")],
    assessment_context: { ...context([]), coverage: { ...coverage, not_assessed: manual, rejected_requirements: [] } },
  };
  const plan = { summary: "Review outstanding documents", recommendations: [] };
  await draftPlanPdf("REQ-1", ID, plan);
  const html = reportTemplate(globalThis.rendered, { ...plan, status: "draft" });
  assert.match(html, /Assessment follow-up \(10\)/);
  assert.match(html, /CONTRACT text/);
  assert.match(html, /Contract — Check the document/);
  for (const item of manual) assert.ok(html.includes(item.requirement));
  assert.doesNotMatch(html, /REGISTRATION text|RISK text/);
});

test("a requirement with an unsupported document is never shown as met", () => {
  const [result] = requirementResults([finding("U", "contract", "compliant")], undefined,
    ["UNSUPPORTED_DOCUMENT_MAPPING:U"]);
  assert.deepEqual([result.outcome, result.complete], ["unsupported_document", false]);
});

test("only a technical failure with kept findings counts as partial", async () => {
  assert.equal(isPartial(partialRow()), true);
  for (const change of [
    { analysis_status: "completed" },
    { findings: null },
    { assessment_context: context(["INVALID_HIGHLIGHT_BOX:F-1"]) },
  ]) assert.equal(isPartial({ ...partialRow(), ...change }), false);
  await answerableAnalysis("REQ-1", ID);
  globalThis.row = { ...partialRow(), findings: null };
  await assert.rejects(answerableAnalysis("REQ-1", ID), /ANALYSIS_NOT_COMPLETE/);
});

test("a final report and a formal response stay blocked", async () => {
  await assert.rejects(completedAnalysis("REQ-1", ID), /ANALYSIS_NOT_COMPLETE/);
  await assert.rejects(
    prepareResponseFiles(async () => [globalThis.row], "REQ-1", { responseId: ID, analysisId: ID }),
    /ANALYSIS_NOT_COMPLETE/,
  );
  assert.match(commandReply("recommendations", "en", true), /blocked/);
  assert.match(commandReply("report", "en", true), /no final report/);
});

test("the draft is made on demand, marked incomplete, and stored nowhere", async () => {
  const response = await reportFile("REQ-1", ID, true);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), /attachment; filename="REQ-1-v2-DRAFT-INCOMPLETE\.pdf"/);
  const report = globalThis.rendered;
  assert.equal(report.incomplete, true);
  assert.deepEqual([report.summary_source, report.summary_error], ["deterministic", "INCOMPLETE_ASSESSMENT"]);
  assert.match(report.executive_summary, /does not confirm full regulatory compliance/);
  assert.match(report.executive_summary, /automated conclusion: 1 of 6\./);

  const html = reportTemplate(report);
  assert.match(html, /<h1>Draft compliance analysis report \(incomplete assessment\)<\/h1>/);
  assert.match(html, /class="banner"/);
  for (const title of ["Not assessed: technical failure", "Unresolved: reviewer disagreed with the interpretation",
    "Unresolved: insufficient evidence", "Not assessed: content too long",
    "Requires manual review", "Extracted requirements discarded as unverifiable"]) {
    assert.ok(html.includes(title), title);
  }
  const section = html.split("<section>")
    .filter((part) => /^<h2>(Assessment coverage|Requires manual review)/.test(part)).join("");
  // Each requirement once, by its text: the PDF never prints internal IDs.
  for (const id of ["MET", "REJECTED", "THIN", "LONG", "BOTH", "OTHER"]) {
    assert.equal(section.split(`>${id} text<`).length - 1, 1, id);
    assert.ok(!section.includes(`<bdi>${id}</bdi>`), id);
  }
  // The placeholder for content that was too long is not a detailed finding.
  assert.doesNotMatch(html, /CONTEXT_LIMIT_EXCEEDED/);
  assert.throws(() => reportTemplate(report, { status: "draft", summary: "s", recommendations: [{}] }),
    /INCOMPLETE_ASSESSMENT/);
});
