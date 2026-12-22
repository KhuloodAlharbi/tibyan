// Document support is not compliance: a verdict must follow from the governing
// provision, in both directions. Regression tests for wrong "compliant"
// verdicts and for legitimate violations being rejected. The model is faked;
// every text is made up and generic.
// Run from the project root: node --test backend/tests/compliance-accuracy.test.mjs

import assert from "node:assert/strict";
import { test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

const logs = "export const logEvent = (...args) => { (globalThis.loggedEvents ??= []).push(args); };";
loadBackendTs({ "../logs": logs, "../../logs": logs });
process.env.LLM_API_KEY = "test-only";

const { evaluateTask } = await import("../compliance-agent/assessment/evaluator.ts");
const { verifyFinding } = await import("../compliance-agent/assessment/verifier.ts");
const { findSpan, foldArabic } = await import("../compliance-agent/assessment/arabic-match.ts");
const { TechnicalFailure } = await import("../compliance-agent/assessment/model-call.ts");
const { requirementResults } = await import("../compliance-agent/coverage.ts");

// A rule that forbids what the statement allows.
const rule = {
  chunk_id: "RULE", regulation_id: "R", regulation_title_ar: "لائحة", article_label: "Article Nine", article_number: "9",
  page_start: 1, page_end: 1, official_source_url: null,
  chunk_text: "لا يجوز لمقدم الخدمة رفض تقديم الخدمة للعميل إلا لسبب نظامي.",
};
// The statement as extracted (no diacritics), and the page as written (with them,
// and an attached "و").
const statement = "يجوز لمقدم الخدمة رفض الطلب لأسباب تجارية";
const pageText = "ويجوزُ لمقدمِ الخدمة رفضُ الطلب لأسبابٍ تجارية. تحفظ البيانات في الرياض.";
const document = {
  ref: "REQ-1/contract", problem: null, cut: false,
  pages: [{ page: 1, text: pageText, blocks: [{ text: pageText, box: [0.1, 0.1, 0.9, 0.2] }] }],
};
const statementTask = {
  task_id: "clause/K1:contract", document_type: "contract", document_id: "DOC-1",
  requirement: { requirement_id: "clause/K1", text: statement, document_types: ["contract"], source_text: "", source_chunk_ids: ["RULE"] },
  clauses: [{ clause_id: "K1", text: statement, page_number: 1 }],
  source_evidence: [rule], regulation_evidence: [rule], issues: [],
  dates: { submission_date: "2026-12-01", assessment_date: "2026-12-22" },
};
const requirementTask = {
  ...statementTask, task_id: "REQ-1:contract",
  requirement: { requirement_id: "REQ-1", text: "The provider may refuse service only for a regulatory reason",
    document_types: ["contract"], source_text: rule.chunk_text, source_chunk_ids: ["RULE"] },
  clauses: [],
};

const reply = (value) => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });
let bodies = [];
const model = (...replies) => {
  bodies = [];
  globalThis.loggedEvents = [];
  globalThis.fetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    if (!replies.length) throw new Error("unexpected model call");
    return reply(replies.shift());
  };
};
const rejections = () => globalThis.loggedEvents
  .filter(([, name]) => name === "assessment.reply.failed").map(([, , fields]) => fields.reason);
const sentTask = (n = 0) => JSON.parse(bodies[n].messages.at(-1).content.match(/ASSESSMENT TASK:\n(.*)\n/)[1]);

/** A statement review reply; the defaults are a legitimate violation. */
const review = (extra = {}) => ({
  grounding: null, statement_support: "supported",
  rule_basis: "Article Nine forbids refusing service except for a regulatory reason.",
  conformity: "conflicts", status: "non_compliant", severity: "high",
  observation: "The contract lets the provider refuse for commercial reasons.",
  gap: "The contract allows refusal for commercial reasons, which Article Nine forbids.",
  gap_type: null, applicable_rule: true, document_evidence_ids: ["D-1"], regulation_chunk_ids: ["RULE"], ...extra,
});
/** The same statement wrongly judged compliant because the document says it. */
const echo = review({
  conformity: "meets", status: "compliant", severity: null, gap: null,
  observation: "The contract states the provider may refuse for commercial reasons.",
});
const check = (result) => ({ result, reason: `the reviewer: ${result}` });
/** A statement-review verdict; any named check gets the given result. */
const verdict = (overrides = {}) => Object.fromEntries(
  ["statement_in_document", "article_governs_topic", "verdict_matches_article", "severity", "materiality"]
    .map((name) => [name, check(overrides[name] ?? "passed")]));

// --- Arabic matching ----------------------------------------------------------

test("a statement is found on its page despite diacritics, an attached و and punctuation", () => {
  const span = findSpan(pageText, statement);
  assert.ok(span);
  // The span is the page's own text, so a quote check on the page still holds.
  assert.ok(pageText.includes(span));
  assert.match(span, /^يجوزُ/);
  assert.equal(findSpan("قال: «النص»، ثم.", "النص ثم"), "النص»، ثم");
});

test("matching is by whole words, and an absent statement is not found", () => {
  assert.equal(findSpan("الخدمات متاحة", "الخدمة"), null);
  assert.equal(findSpan(pageText, "يجوز لمقدم الخدمة قبول الطلب"), null);
  assert.equal(foldArabic("أإآ ى ة ١٢").text, "ااا ي ه 12");
});

// --- Evaluator: the verdict must follow from the provision ---------------------

test("a 'compliant' verdict on a statement that conflicts with the rule is rejected and asked again", async () => {
  model(review({ conformity: "conflicts", status: "compliant", severity: null, gap: null }), review());
  const finding = await evaluateTask(statementTask, document, "en");
  assert.deepEqual(rejections(), ["INCONSISTENT_VERDICT"]);
  // The second attempt is told what was wrong.
  assert.match(bodies[1].messages.at(-1).content, /INCONSISTENT_VERDICT/);
  assert.equal(finding.status, "non_compliant");
});

test("a legitimate violation stands, its gap kept and typed as a conflict", async () => {
  model(review());
  const finding = await evaluateTask(statementTask, document, "en");
  assert.equal(finding.status, "non_compliant");
  assert.equal(finding.gap_type, "conflict");
  assert.equal(finding.severity, "high");
  assert.match(finding.rule_basis, /Article Nine/);
  assert.equal(finding.document_evidence[0].scope, "clause");
  assert.ok(pageText.includes(finding.document_evidence[0].text));
});

test("a concluded verdict without the rule it rests on is not used", async () => {
  model({ ...echo, rule_basis: " " }, { ...echo, rule_basis: "" });
  await assert.rejects(evaluateTask(statementTask, document, "en"), TechnicalFailure);
  assert.deepEqual(rejections(), ["MISSING_RULE_BASIS", "MISSING_RULE_BASIS"]);
});

test("a present statement cannot be a missing provision", async () => {
  model(review({ conformity: "missing" }), review());
  await evaluateTask(statementTask, document, "en");
  assert.deepEqual(rejections(), ["INCONSISTENT_VERDICT"]);
});

test("a statement code finds on the page is not set aside, whatever the model says about support", async () => {
  model(review({ statement_support: "not_found" }));
  const finding = await evaluateTask(statementTask, document, "en");
  assert.equal(finding.status, "non_compliant");
  assert.doesNotMatch(finding.observation, /CLAUSE_SOURCE_UNCONFIRMED/);
});

test("a statement neither on the page nor supported is never judged", async () => {
  const absent = { ...statementTask, requirement: { ...statementTask.requirement, text: "يحق للعميل إلغاء العقد في أي وقت" },
    clauses: [{ clause_id: "K1", text: "يحق للعميل إلغاء العقد في أي وقت", page_number: 1 }] };
  model(review({ statement_support: "not_found", document_evidence_ids: ["D-1"] }));
  const finding = await evaluateTask(absent, document, "en");
  assert.equal(finding.status, "insufficient_evidence");
  assert.match(finding.observation, /CLAUSE_SOURCE_UNCONFIRMED/);
});

test("a requirement check must say whether the regulation supports the requirement", async () => {
  const reqReply = review({ statement_support: null, grounding: null });
  model(reqReply, { ...reqReply, grounding: "supported" });
  const finding = await evaluateTask(requirementTask, document, "en");
  assert.deepEqual(rejections(), ["MISSING_GROUNDING"]);
  assert.equal(finding.status, "non_compliant");
});

test("the task carries the dates and, for a statement, whether code found it on the page", async () => {
  model(review());
  await evaluateTask(statementTask, document, "en");
  const sent = sentTask();
  assert.equal(sent.submission_date, "2026-12-01");
  assert.equal(sent.assessment_date, "2026-12-22");
  assert.equal(sent.statement_found_on_page, true);
  assert.match(bodies[0].messages[0].content, /DOCUMENT SUPPORT IS NOT COMPLIANCE/);
});

// --- Verifier: both directions are checked against the article -----------------

const judged = async (draft) => {
  model(draft);
  return evaluateTask(statementTask, document, "en");
};
const verified = async (finding, answer) => {
  model(answer);
  return (await verifyFinding(statementTask, finding, "en", undefined, document)).finding;
};

test("an echoed statement judged compliant, which the reviewer says the article contradicts, is never compliant", async () => {
  const finding = await verified(await judged(echo), verdict({ verdict_matches_article: "failed" }));
  assert.equal(finding.status, "insufficient_evidence");
  assert.equal(finding.gap, null);
  assert.equal(finding.verification.reason_code, "REVIEWER_DISPUTED");
  // The first reading is kept for the officer.
  assert.equal(finding.verification.proposed_status, "compliant");
  assert.equal(requirementResults([finding], undefined, [])[0].outcome, "officer_review");
});

test("a reviewer who cannot tell sends the verdict to the officer, in either direction", async () => {
  for (const draft of [echo, review()]) {
    const finding = await verified(await judged(draft), verdict({ verdict_matches_article: "uncertain" }));
    assert.equal(finding.status, "insufficient_evidence");
    assert.equal(finding.verification.reason_code, "REVIEWER_DISPUTED");
    assert.equal(finding.verification.proposed_status, draft.status);
  }
});

test("a legitimate violation the reviewer confirms is kept as a gap", async () => {
  const finding = await verified(await judged(review()), verdict());
  assert.equal(finding.status, "non_compliant");
  assert.equal(finding.verification.status, "verified");
  assert.equal(finding.gap_type, "conflict");
  assert.equal(requirementResults([finding], undefined, [])[0].outcome, "gap");
});

test("a statement the reviewer cannot find in the document is insufficient evidence, not a dispute", async () => {
  const finding = await verified(await judged(review()), verdict({ statement_in_document: "failed" }));
  assert.equal(finding.status, "insufficient_evidence");
  assert.equal(finding.verification.reason_code, "SEMANTIC_VERIFICATION_FAILED");
});

test("the reviewer reads the statement review prompt, the dates and the whole quoted page", async () => {
  await verified(await judged(review()), verdict());
  const [body] = bodies;
  assert.match(body.messages[0].content, /ONE statement extracted from a submitted document/);
  const content = body.messages.at(-1).content;
  assert.match(content, /referenced_pages/);
  assert.ok(content.includes("تحفظ البيانات في الرياض"), "the rest of the page is sent");
  assert.match(content, /2026-12-01/);
  const properties = Object.keys(body.response_format.json_schema.schema.properties);
  assert.deepEqual(properties, ["statement_in_document", "article_governs_topic", "verdict_matches_article", "severity", "materiality"]);
});

test("a paraphrased statement is found on the page through its quotation, and its context is sent", async () => {
  const paraphrased = { ...statementTask, clauses: [{ clause_id: "K1", text: "The provider may refuse for commercial reasons",
    quote: "يجوز لمقدم الخدمة رفض الطلب لأسباب تجارية", context: "Clause 4: Refusal of requests", page_number: 1 }] };
  model(review());
  const finding = await evaluateTask(paraphrased, document, "en");
  const sent = sentTask();
  assert.equal(sent.statement_found_on_page, true);
  assert.equal(sent.statement_context, "Clause 4: Refusal of requests");
  assert.equal(finding.document_evidence[0].scope, "clause");
  assert.ok(pageText.includes(finding.document_evidence[0].text));
});
