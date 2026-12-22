// How an item that needs the compliance officer's review is shown: the
// potential concern, its unconfirmed severity, why it needs review and what to
// do, in business language. Never a confirmed gap, never a recommendation.
// Assessment logic and statuses are unchanged. No model is called.
// Run from the project root: node --test backend/tests/compliance-officer-review.test.mjs

import assert from "node:assert/strict";
import { test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

const quiet = "export const logEvent = () => {};";
loadBackendTs({
  "../logs": quiet,
  "../../logs": quiet,
  "../pdf": "export const renderReportPdf = async () => Buffer.from('%PDF');",
  "../db": "export const query = () => { throw Error('unused'); };",
  "../../db": "export const query = () => { throw Error('unused'); };",
  "../retry-state": "export const currentFingerprint = async () => null, retrievalBaseUrl = () => 'http://retrieval';",
  "../azure/storage": "export const discardResponseFile = () => {}, matchesComplianceFile = () => {}, writeComplianceFile = () => {};",
  "./readiness": "export const activatedAt = () => null, checkReadiness = () => {}, workerEnabled = () => false;",
});
process.env.LLM_API_KEY = "test-only";

const { officerReviewOf } = await import("../compliance-agent/officer-review.ts");
const { requirementResults } = await import("../compliance-agent/coverage.ts");
const { planFollowUp } = await import("../compliance-agent/plan-follow-up.ts");
const { analysisCard } = await import("../compliance-agent/chat.ts");
const { reportTemplate } = await import("../compliance-agent/report-template.ts");
const { generateRecommendations } = await import("../compliance-agent/nodes/recommendations.ts");

const regulation = {
  chunk_id: "CH-1", regulation_id: "R", regulation_title: "لائحة", article_label: "Article Nine", article_number: "9",
  page_start: 1, page_end: 1, official_source_url: null, text: "The provider may refuse service only for a regulatory reason.",
};
const quote = (type, text) => ({ document_type: type, document_ref: `REQ-1/${type}`, page: 1, text, boxes: [], scope: "clause" });

/** The assessment proposed a high gap; the review could not confirm it. */
const disputed = {
  finding_id: "F-clause/K1:contract", requirement_id: "clause/K1", requirement: "The provider may refuse for commercial reasons",
  document_type: "contract", status: "insufficient_evidence", severity: null, gap: null,
  observation: "The contract lets the provider refuse service for commercial reasons.",
  document_evidence: [quote("contract", "The provider may refuse for commercial reasons.")], regulation_evidence: [regulation],
  verification: {
    status: "rejected", reason_code: "REVIEWER_DISPUTED", reason: "The verifier thinks the evaluator misread Article Nine.",
    checks: [
      { check: "statement_in_document", result: "passed", reason: null },
      { check: "article_governs_topic", result: "uncertain", reason: "The evaluator may have cited the wrong article." },
      { check: "verdict_matches_article", result: "failed", reason: "The verifier disagrees with the evaluator." },
    ],
    proposed_status: "non_compliant", proposed_gap: "Refusal for commercial reasons conflicts with Article Nine.", proposed_severity: "high",
  },
};
/** An expired licence: only an official source can settle it. */
const confirmation = {
  finding_id: "F-REQ-2:practice_license", requirement_id: "REQ-2", requirement: "The provider must hold a valid licence",
  document_type: "practice_license", status: "insufficient_evidence", severity: null, gap: null,
  observation: "The licence states an expiry date before the submission date; renewal is in progress.",
  confirmation_needed: "Confirm that the licence was renewed and covers the outsourced service",
  document_evidence: [quote("practice_license", "Expiry date: 2026-11-30")], regulation_evidence: [regulation],
  verification: { status: "skipped", reason_code: "INSUFFICIENT_EVIDENCE", reason: null },
};
/** A confirmed gap, for contrast. */
const gap = {
  finding_id: "F-REQ-3:contract", requirement_id: "REQ-3", requirement: "The contract must allow audit access",
  document_type: "contract", status: "non_compliant", severity: "medium", gap: "No audit access clause.",
  observation: "The contract has no audit clause.",
  document_evidence: [quote("contract", "Termination clause")], regulation_evidence: [regulation],
  verification: { status: "verified", reason_code: null, reason: null },
};
const findings = [disputed, confirmation, gap];
// Internal wording that must never reach the officer.
const INTERNAL = /evaluator|verifier|reviewer|disagree|REVIEWER_DISPUTED|OFFICIAL_CONFIRMATION_REQUIRED|verdict_matches_article|article_governs_topic|المراجعة المستقلة/i;

const results = () => requirementResults(findings, undefined, []);
const assessed = (id) => results().flatMap((r) => r.assessments).find((a) => a.finding?.finding_id === id);
const reviewOf = (id, language = "en") => {
  const item = assessed(id);
  return officerReviewOf(item.finding, item.outcome, item.reasonCode, language);
};

test("a disputed conclusion is a potential concern with an unconfirmed severity, a reason and an action", () => {
  const review = reviewOf(disputed.finding_id);
  assert.equal(review.kind, "decision");
  assert.equal(review.concern, disputed.verification.proposed_gap);
  assert.equal(review.context, disputed.observation);
  assert.equal(review.proposedSeverity, "high");
  // The first open point decides the action: does the provision apply?
  assert.match(review.reasons[0], /applies to this matter/);
  assert.match(review.reasons[1], /meets the cited regulatory provision/);
  assert.match(review.action, /^Confirm whether the cited regulatory provision applies/);
  assert.doesNotMatch(JSON.stringify(review), INTERNAL);
  assert.doesNotMatch(JSON.stringify(reviewOf(disputed.finding_id, "ar")), INTERNAL);
});

test("an open validity question asks for an official confirmation, with the specific question", () => {
  const review = reviewOf(confirmation.finding_id);
  assert.equal(review.kind, "official_confirmation");
  assert.equal(review.concern, confirmation.observation);
  assert.equal(review.proposedSeverity, null);
  assert.match(review.action, /issuing authority.*Confirm that the licence was renewed and covers the outsourced service\. Record/);
  assert.doesNotMatch(JSON.stringify(review), INTERNAL);
});

test("only officer-review items get a review; a confirmed gap does not", () => {
  assert.equal(reviewOf(gap.finding_id), null);
  assert.equal(officerReviewOf(gap, "gap", null, "en"), null);
});

test("the report keeps potential concerns apart from confirmed gaps, in business language", () => {
  for (const language of ["en", "ar"]) {
    const html = reportTemplate({
      schema_version: "1.0", report_id: "r", request_id: "REQ-1", generated_at: new Date(0).toISOString(), language,
      review_status: "pending_review", request: null, statistics_summary: "", executive_summary: "s",
      summary_source: "deterministic", summary_error: null, documents: [], findings, recommendations: [], limitations: [],
    });
    assert.doesNotMatch(html, INTERNAL, language);
    if (language === "ar") {
      assert.match(html, /تحتاج إلى مراجعة مسؤول الالتزام/);
      assert.match(html, /درجة الخطورة المقترحة \(غير مؤكدة\)/);
      continue;
    }
    const concerns = html.match(/Potential concerns that need officer review \(2\)(.*?)<\/section>/s)?.[1];
    assert.ok(concerns, "a separate section lists the two potential concerns");
    assert.match(concerns, /not compliance gaps, and no remediation is proposed/);
    assert.match(concerns, /Proposed severity \(unconfirmed\): High/);
    // The key findings list only the confirmed gap.
    const key = html.match(/Key findings \((\d+)\)(.*?)<\/section>/s);
    assert.equal(key[1], "1");
    assert.doesNotMatch(key[2], /commercial reasons|licence/i);
    // Each detail: status, concern, reason, action and the evidence; no reviewer check list.
    assert.match(html, /Needs officer review<\/p><\/div><h3>Potential compliance concern<\/h3>/);
    assert.match(html, /<h3>Why review is required<\/h3>/);
    assert.match(html, /<h3>Action required from the compliance officer<\/h3>/);
    assert.match(html, /Expiry date: 2026-11-30/);
    assert.match(html, /Article Nine/);
  }
});

test("the plan asks for a decision or an official confirmation, not more documents", () => {
  const items = planFollowUp(results());
  const byId = Object.fromEntries(items.map((item) => [item.requirementId, item]));
  assert.deepEqual(byId["clause/K1"].decisionDocuments, ["contract"]);
  assert.deepEqual(byId["clause/K1"].evidenceDocuments, []);
  assert.deepEqual(byId["REQ-2"].confirmationDocuments, ["practice_license"]);
  assert.deepEqual(byId["REQ-2"].evidenceDocuments, []);
  assert.equal(byId["REQ-3"], undefined);
});

test("the chat card shows the concern and the review, not the reviewer's sentence", () => {
  const card = analysisCard({
    analysis_id: "00000000-0000-4000-8000-000000000000", request_id: "REQ-1", analysis_version: 1,
    analysis_status: "completed", language: "en", findings, analysis_report_path: null,
    generated_at: new Date(0), created_at: new Date(0), assessment_context: null,
  }, "en");
  const items = card.requirements.flatMap((r) => r.assessments);
  const item = items.find((a) => a.findingId === disputed.finding_id);
  assert.equal(item.detail, disputed.verification.proposed_gap);
  assert.equal(item.review.proposedSeverity, "high");
  assert.equal(items.find((a) => a.findingId === gap.finding_id).review, null);
  // The plan built from the cards is the same as from the saved findings.
  const followUp = planFollowUp(card.requirements);
  assert.deepEqual(followUp.find((f) => f.requirementId === "REQ-2").confirmationDocuments, ["practice_license"]);
  assert.doesNotMatch(JSON.stringify(items.map(({ detail, observation, review }) => ({ detail, observation, review }))), INTERNAL);
});

test("no remediation is generated for potential concerns", async () => {
  globalThis.fetch = async () => { throw new Error("unexpected model call"); };
  const result = await generateRecommendations({
    input: { language: "en" }, status: "generating_recommendations", findings: [disputed, confirmation],
  });
  assert.deepEqual(result.recommendations, []);
  assert.deepEqual(result.limitations, [
    `${disputed.finding_id}:RECOMMENDATION_REQUIRES_REVIEW`, `${confirmation.finding_id}:RECOMMENDATION_REQUIRES_REVIEW`,
  ]);
});

test("a statement judged met but not confirmed is worded for a statement, and its internal ID is not shown", () => {
  const echoed = {
    ...disputed, finding_id: "F-clause/SUP-abc-C14:risk_assessment", requirement_id: "clause/SUP-abc-C14", document_type: "risk_assessment",
    verification: { ...disputed.verification, proposed_status: "compliant", proposed_gap: null, proposed_severity: null },
  };
  const review = officerReviewOf(echoed, "officer_review", "REVIEWER_DISPUTED", "en");
  assert.equal(review.concern, "It could not be confirmed that this statement is consistent with the cited regulatory provision.");
  assert.equal(review.context, echoed.observation);
  const html = reportTemplate({
    schema_version: "1.0", report_id: "r", request_id: "REQ-1", generated_at: new Date(0).toISOString(), language: "en",
    review_status: "pending_review", request: null, statistics_summary: "", executive_summary: "s",
    summary_source: "deterministic", summary_error: null, documents: [], findings: [echoed, gap], recommendations: [], limitations: [],
  });
  assert.doesNotMatch(html, /SUP-abc/);
  // No internal requirement IDs either; the requirement is named by its text.
  assert.doesNotMatch(html, /REQ-3/);
  assert.match(html, /The contract must allow audit access/);
});

test("the PDFs name the request by its title and print no internal IDs", () => {
  const base = {
    schema_version: "1.0", report_id: "0f8e2c1a-0000-4000-8000-000000000000", request_id: "REQ-048", generated_at: new Date(0).toISOString(),
    language: "ar", review_status: "pending_review", request: { title: "إسناد خدمات الدعم الفني" }, statistics_summary: "",
    executive_summary: "s", summary_source: "deterministic", summary_error: null, documents: [], findings, recommendations: [],
    limitations: [`${gap.finding_id}:RECOMMENDATION_REQUIRES_REVIEW`],
  };
  const plan = {
    status: "approved", summary: "خطة",
    recommendations: [{ recommendation_id: `R-${gap.finding_id}`, finding_id: gap.finding_id, priority: "medium",
      action: "إضافة بند التدقيق", rationale: "تشترطه المادة", regulation_chunk_ids: ["CH-1"] }],
  };
  for (const html of [reportTemplate(base), reportTemplate(base, plan)]) {
    assert.match(html, /<p>[^<]*الطلب: <bdi>إسناد خدمات الدعم الفني<\/bdi><\/p>/);
    assert.doesNotMatch(html, /REQ-\d|CH-1|0f8e2c1a|clause\//);
  }
  // A limitation names its requirement by its text.
  assert.match(reportTemplate(base), /The contract must allow audit access/);
});
