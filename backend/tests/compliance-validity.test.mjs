// Licences and registrations: code reads the stated expiry, an open validity
// question goes to the officer (never met, never a confirmed gap), and
// licence-scope statements are read by their document's requirement checks
// instead of being reviewed alone, keeping their evidence. The model is faked;
// every text is made up and generic.
// Run from the project root: node --test backend/tests/compliance-validity.test.mjs

import assert from "node:assert/strict";
import { test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

const logs = "export const logEvent = (...args) => { (globalThis.loggedEvents ??= []).push(args); };";
loadBackendTs({ "../logs": logs, "../../logs": logs });
process.env.LLM_API_KEY = "test-only";

const { documentValidity } = await import("../compliance-agent/assessment/validity.ts");
const { evaluateTask } = await import("../compliance-agent/assessment/evaluator.ts");
const { buildAssessmentPlan } = await import("../compliance-agent/assessment/planner.ts");
const { requirementResults } = await import("../compliance-agent/coverage.ts");

// --- Code reads the expiry ---------------------------------------------------

test("an ISO expiry before the submission date is expired, and the span is the page's own text", () => {
  const page = { page: 1, text: "رخصة مزاولة. تاريخ الانتهاء: 2026-11-30 م. الجهة المصدرة." };
  const validity = documentValidity([page], "2026-12-01");
  assert.equal(validity.expiry, "2026-11-30");
  assert.equal(validity.expired_before_reference, true);
  assert.ok(page.text.includes(validity.text));
  assert.match(validity.text, /^تاريخ الانتهاء/);
});

test("Arabic digits and Arabic month names are read; a later date is not expired", () => {
  assert.equal(documentValidity([{ page: 1, text: "تاريخ الانتهاء: ٢٠٢٧/٠١/١٥" }], "2026-12-01").expiry, "2027-01-15");
  const named = documentValidity([{ page: 2, text: "صالحة حتى 30 نوفمبر 2027" }], "2026-12-01");
  assert.equal(named.expiry, "2027-11-30");
  assert.equal(named.expired_before_reference, false);
});

test("an ambiguous d/m/y date is expired only if both readings are before the reference", () => {
  // 01/12/2026 is 1 December (day first) or 12 January: the later reading counts.
  const ambiguous = documentValidity([{ page: 1, text: "Expiry date: 01/12/2026" }], "2026-11-01");
  assert.equal(ambiguous.expiry, "2026-12-01");
  assert.equal(ambiguous.expired_before_reference, false);
  assert.equal(documentValidity([{ page: 1, text: "Expiry date: 01/12/2026" }], "2026-12-02").expired_before_reference, true);
});

test("a Hijri date is never compared, and the latest of several expiries counts", () => {
  const hijri = documentValidity([{ page: 1, text: "تاريخ الانتهاء: 1448/05/12 هـ" }], "2026-12-01");
  assert.equal(hijri.hijri_only, true);
  assert.equal(hijri.expiry, null);
  assert.equal(hijri.expired_before_reference, false);
  const renewed = documentValidity([
    { page: 1, text: "تاريخ الانتهاء: 2026-11-30" },
    { page: 2, text: "صالحة حتى 2027-11-30" },
  ], "2026-12-01");
  assert.equal(renewed.expiry, "2027-11-30");
  assert.equal(renewed.page, 2);
  assert.equal(documentValidity([{ page: 1, text: "رخصة بلا تاريخ" }], "2026-12-01"), null);
});

// --- Evaluator: an expired licence cannot be met ------------------------------

const rule = {
  chunk_id: "RULE", regulation_id: "R", regulation_title_ar: "لائحة", article_label: "Article One", article_number: "1",
  page_start: 1, page_end: 1, official_source_url: null,
  chunk_text: "يجب أن يكون لدى مقدم الخدمة ترخيص ساري المفعول.",
};
const licencePage = "رخصة مزاولة نشاط. تاريخ الانتهاء: 2026-11-30. النشاط: خدمات تقنية.";
const licence = {
  ref: "REQ-1/practice_license", problem: null, cut: false,
  pages: [{ page: 1, text: licencePage, blocks: [] }],
};
const licenceTask = {
  task_id: "REQ-1:practice_license", document_type: "practice_license", document_id: "DOC-L",
  requirement: { requirement_id: "REQ-1", text: "The provider must hold a valid licence",
    document_types: ["practice_license"], source_text: rule.chunk_text, source_chunk_ids: ["RULE"] },
  clauses: [], source_evidence: [rule], regulation_evidence: [rule], issues: [],
  dates: { submission_date: "2026-12-01", assessment_date: "2026-12-22" },
  related_statements: [{ document_type: "contract", page: 1, text: "Scope: the provider operates the data centre" }],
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

/** A requirement-check reply; the default wrongly calls the expired licence met. */
const answer = (extra = {}) => ({
  grounding: "supported", statement_support: null, rule_basis: "Article One requires a valid licence.",
  conformity: "meets", status: "compliant", severity: null, observation: "The licence is provided.",
  gap: null, gap_type: null, applicable_rule: null, confirmation_needed: null,
  document_evidence_ids: ["D-2"], regulation_chunk_ids: ["RULE"], ...extra,
});
const open = (extra = {}) => answer({
  conformity: "unclear", status: "insufficient_evidence", rule_basis: "",
  observation: "The licence states an expiry before the submission date.", ...extra,
});

test("the check is told the stated expiry and the related contract statements", async () => {
  model(open());
  await evaluateTask(licenceTask, licence, "en");
  const sent = sentTask();
  assert.equal(sent.document_validity.expiry, "2026-11-30");
  assert.equal(sent.document_validity.compared_with, "2026-12-01");
  assert.equal(sent.document_validity.expired_before_submission, true);
  assert.deepEqual(sent.related_statements, licenceTask.related_statements);
});

test("an expired licence judged met is asked again, then goes to the officer with the expiry cited", async () => {
  model(answer(), open());
  const finding = await evaluateTask(licenceTask, licence, "en");
  assert.deepEqual(rejections(), ["EXPIRED_DOCUMENT_JUDGED"]);
  assert.match(bodies[1].messages.at(-1).content, /EXPIRED_DOCUMENT_JUDGED/);
  assert.equal(finding.status, "insufficient_evidence");
  // Code writes the question when the model did not.
  assert.match(finding.confirmation_needed, /2026-11-30.*2026-12-01/);
  const expiry = finding.document_evidence.find((item) => item.scope === "clause");
  assert.ok(expiry, "the expiry span is cited");
  assert.ok(licencePage.includes(expiry.text));
  assert.equal(outcomeOf(finding), "officer_review");
});

test("an expired licence cannot be a confirmed gap either", async () => {
  model(answer({ conformity: "conflicts", status: "non_compliant", severity: "high", gap: "Licence expired." }), open());
  const finding = await evaluateTask(licenceTask, licence, "en");
  assert.deepEqual(rejections(), ["EXPIRED_DOCUMENT_JUDGED"]);
  assert.equal(finding.status, "insufficient_evidence");
  assert.equal(finding.gap, null);
});

test("a confirmation question with a concluded status is inconsistent", async () => {
  const valid = { ...licence, pages: [{ page: 1, text: "رخصة مزاولة. تاريخ الانتهاء: 2027-11-30.", blocks: [] }] };
  model(answer({ confirmation_needed: "Confirm the renewal." }), open({ confirmation_needed: "Confirm the renewal." }));
  const finding = await evaluateTask(licenceTask, valid, "en");
  assert.deepEqual(rejections(), ["INCONSISTENT_VERDICT"]);
  assert.equal(finding.confirmation_needed, "Confirm the renewal.");
  assert.equal(outcomeOf(finding), "officer_review");
});

test("a valid licence judged met stays met, with no confirmation question", async () => {
  const valid = { ...licence, pages: [{ page: 1, text: "رخصة مزاولة. تاريخ الانتهاء: 2027-11-30.", blocks: [] }] };
  model(answer());
  const finding = await evaluateTask(licenceTask, valid, "en");
  assert.equal(finding.status, "compliant");
  assert.equal(finding.confirmation_needed, undefined);
  assert.equal(outcomeOf(finding), "compliant");
});

function outcomeOf(finding) {
  return requirementResults([finding], undefined, [])[0].outcome;
}

// --- Planner: licence-scope statements are read by the checks, not alone ------

const passage = (id) => ({ ...rule, chunk_id: id, rank: 1, final_rank: 1, version_status: "current", metadata: null });
const search = (origin, results, error = null) => ({ query: { query_id: `Q-${origin.clause_id ?? origin.requirement_id}`,
  text: "q", origins: [origin] }, results, error });

/** The licence has one licence-scope statement and one risk statement. */
function evidence({ requirementSources = ["RULE"] } = {}) {
  const clauses = [
    { clause_id: "L1", text: "Licensed activity: technical services", page_number: 1, kind: "licence_scope" },
    { clause_id: "L2", text: "The licence may be suspended", page_number: 1, kind: "risk" },
  ];
  return {
    regulation_id: "R", issues: [],
    requirements: [{ requirement_id: "REQ-1", text: "A valid licence", document_types: ["practice_license"],
      source_text: rule.chunk_text, source_chunk_ids: requirementSources }],
    source_chunks: [passage("RULE")],
    documents: [
      { document_id: "DOC-L", document_type: "practice_license", clauses, issues: [], requirement_ids: ["REQ-1"],
        retrievals: [
          search({ path: "requirement", document_id: "DOC-L", requirement_id: "REQ-1" }, [passage("RULE")]),
          search({ path: "clause", document_id: "DOC-L", clause_id: "L1" }, [passage("SCOPE-RULE")]),
          search({ path: "clause", document_id: "DOC-L", clause_id: "L2" }, [passage("RISK-RULE")]),
        ] },
      { document_id: "DOC-C", document_type: "contract", issues: [], requirement_ids: [], retrievals: [],
        clauses: [{ clause_id: "C1", text: "The provider operates the data centre", page_number: 1, context: "Scope" }] },
    ],
  };
}

test("a licence-scope statement is folded into its licence check, keeping its evidence; a risk statement stays alone", () => {
  const plan = buildAssessmentPlan(evidence());
  const ids = plan.tasks.map((task) => task.task_id);
  assert.ok(!ids.includes("clause/L1:practice_license"));
  assert.ok(ids.includes("clause/L2:practice_license"));
  assert.deepEqual(plan.folded_statements, [{ document_type: "practice_license", clause_id: "L1" }]);
  const check = plan.tasks.find((task) => task.task_id === "REQ-1:practice_license");
  // Still a citeable statement of the check, and its search results stay citeable.
  assert.ok(check.clauses.some((clause) => clause.clause_id === "L1"));
  assert.ok(check.regulation_evidence.some((item) => item.chunk_id === "SCOPE-RULE"));
  assert.ok(!check.regulation_evidence.some((item) => item.chunk_id === "RISK-RULE"));
  assert.deepEqual(check.related_statements, [{ document_type: "contract", page: 1, text: "Scope: The provider operates the data centre" }]);
});

test("with no requirement check that will be judged, the licence-scope statement keeps its own review", () => {
  const plan = buildAssessmentPlan(evidence({ requirementSources: [] }));
  assert.ok(plan.tasks.some((task) => task.task_id === "clause/L1:practice_license"));
  assert.deepEqual(plan.folded_statements, []);
});

test("in a right-to-left table the date before its label is read, and never another row's date", () => {
  const text = [
    "|  البيانات | الحقل  |", "| --- | --- |",
    "|  1 يناير 2026 | تاريخ بداية الصلاحية  |",
    "|  15 مارس 2026 | تاريخ انتهاء الصلاحية  |",
    "|  قيد الإجراء | حالة التجديد  |",
    "|  REF-017 | المرجع  |",
  ].join("\n");
  const validity = documentValidity([{ page: 1, text }], "2026-04-01");
  assert.equal(validity.expiry, "2026-03-15");
  assert.equal(validity.expired_before_reference, true);
  assert.ok(text.includes(validity.text));
  assert.match(validity.text, /^15 مارس 2026 \| تاريخ انتهاء الصلاحية$/);
  // A left-to-right row still works, and a row with no date gives nothing,
  // even when the next row has one.
  assert.equal(documentValidity([{ page: 1, text: "| Expiry date | 2027-01-31 |" }], "2026-04-01").expiry, "2027-01-31");
  assert.equal(documentValidity([{ page: 1, text: "| تاريخ انتهاء الصلاحية | غير محدد |\n| 2020-01-01 | تاريخ آخر |" }], "2026-04-01"), null);
});
