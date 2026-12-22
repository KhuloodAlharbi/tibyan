// Offline tests for the evaluation scorer: made-up findings, no real data.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { normalizeArabic, paragraphNumbers, reasonCode, runTotals, score } from "../evaluation/score.mjs";

const KEY = {
  items: [
    { id: "G01", label: "GAP", documents: [{ type: "contract", page: 2 }], anchors: ["رفض الطلب لأسباب تجارية"], articles: ["20"] },
    { id: "G02", label: "GAP", documents: [{ type: "contract", page: 2 }], anchors: ["مدة غير محددة"], articles: ["26"] },
    { id: "R01", label: "REVIEW_REQUIRED", documents: [{ type: "practice_license", page: 1 }], anchors: ["قيد الإجراء"], articles: [] },
    { id: "E01", label: "INSUFFICIENT_EVIDENCE", documents: [{ type: "commercial_registration", page: 1 }], anchors: ["لا يمثل مستخرجاً رسمياً"], articles: [] },
    { id: "M01", label: "MET", documents: [{ type: "contract", page: 1 }], anchors: ["تسوى النزاعات ودياً"], articles: [] },
  ],
  context_facts: [{ id: "C01", documents: ["contract"], anchors: ["الرياض"] }],
};

function finding(id, overrides) {
  return {
    finding_id: id, requirement_id: `clause/${id}`, requirement: "", document_type: "contract",
    status: "compliant", severity: null, observation: "", gap: null,
    document_evidence: [], regulation_evidence: [], ...overrides,
  };
}

const run = (findings) => ({ request_id: "REQ-T", analysis_version: 1, analysis: { analysis_status: "completed", findings } });

test("normalization folds diacritics, hamza, ta marbuta, tatweel and digits", () => {
  assert.equal(normalizeArabic("مُسْتَخْرَجاً رسمـيـاً"), normalizeArabic("مستخرجا رسميا"));
  assert.equal(normalizeArabic("أسباب تجارية"), "اسباب تجاريه");
  assert.equal(normalizeArabic("المادة ٢٠"), "الماده 20");
  assert.equal(normalizeArabic("99.9%،"), "99.9");
});

test("a confirmed gap on the right page and article is a true positive", () => {
  const report = score(run([
    finding("F1", { status: "non_compliant", requirement: "ويجوز لمقدم الخدمة رفضُ الطلب لأسبابٍ تجارية",
      document_evidence: [{ document_type: "contract", page: 2, text: "x", scope: "clause" }],
      regulation_evidence: [{ chunk_id: "c1", regulation_id: "OUT", article_number: "ط", text: "## ط) الترتيبات ٢٠- يجب أن يتيح العقد" }] }),
  ]), KEY);
  const g01 = report.items.find((item) => item.id === "G01");
  assert.equal(g01.verdict, "confirmed");
  assert.equal(g01.findings[0].page_ok, true);
  assert.equal(g01.findings[0].cites_governing_article, true);
  assert.deepEqual(report.gap_recall, { confirmed: 1, of: 2, value: 0.5 });
  assert.equal(report.precision.true_positive, 1);
});

test("an unresolved candidate is not a true positive, and its reason code is kept", () => {
  const report = score(run([
    finding("F1", { status: "insufficient_evidence", requirement: "الاحتفاظ لمدة غير محددة",
      observation: "تعذر الوصول إلى تقييم موثوق لهذا المتطلب (CLAUSE_SOURCE_UNCONFIRMED)." }),
  ]), KEY);
  const g02 = report.items.find((item) => item.id === "G02");
  assert.equal(g02.verdict, "unresolved");
  assert.equal(g02.findings[0].reason_code, "CLAUSE_SOURCE_UNCONFIRMED");
  assert.equal(report.gap_recall.confirmed, 0);
  assert.equal(report.clause_source_unconfirmed, 1);
});

test("whole-page evidence does not link a finding to every item on that page", () => {
  const report = score(run([
    finding("F1", { requirement_id: "REQ-03", status: "non_compliant", requirement: "regulation text",
      document_evidence: [{ document_type: "contract", page: 2, text: "رفض الطلب لأسباب تجارية ومدة غير محددة", scope: "page" }] }),
  ]), KEY);
  assert.equal(report.items.find((item) => item.id === "G01").verdict, "not_found");
  assert.equal(report.precision.pending_adjudication, 1);
});

test("adjudication links a finding and classifies gaps outside the key", () => {
  const findings = [
    finding("F1", { requirement_id: "REQ-03", status: "non_compliant" }),
    finding("F2", { status: "partially_compliant", requirement: "مكان العمل الرياض" }),
    finding("F3", { status: "non_compliant", requirement: "غير ذلك" }),
  ];
  const report = score(run(findings), KEY, {
    links: { G01: ["F1"] }, novel_gaps: { F2: "false_positive", F3: "true_positive" },
  });
  assert.equal(report.items.find((item) => item.id === "G01").verdict, "confirmed");
  assert.equal(report.precision.true_positive, 2);
  assert.equal(report.precision.false_positive, 1);
  assert.equal(report.precision.value, 2 / 3);

  const pending = score(run(findings), KEY).gaps_pending_adjudication;
  assert.deepEqual(pending.find((gap) => gap.finding_id === "F2").matched_context_facts, ["C01"]);
});

test("review, evidence and positive-control items get their own verdicts", () => {
  const report = score(run([
    finding("F1", { document_type: "practice_license", status: "non_compliant", requirement: "حالة التجديد قيد الإجراء" }),
    finding("F2", { document_type: "commercial_registration", status: "insufficient_evidence", requirement: "لا يمثل مستخرجاً رسمياً للسجل" }),
    finding("F3", { status: "non_compliant", requirement: "تسوى النزاعات ودياً خلال 30 يوماً" }),
  ]), KEY);
  assert.equal(report.review_required.items.R01, "surfaced");
  assert.equal(report.precision.review_items_as_gaps, 1);
  assert.equal(report.insufficient_evidence.items.E01, "kept_uncertain");
  assert.equal(report.positive_controls.items.M01, "incorrectly_flagged");
  assert.equal(report.precision.false_positive, 1);
});

test("verifier rejections are counted by reason and failed check", () => {
  const rejected = finding("F1", { status: "insufficient_evidence", verification: { status: "rejected",
    reason_code: "SEMANTIC_VERIFICATION_FAILED", reason: "r",
    checks: [{ check: "requirement", result: "failed", reason: "r" }, { check: "evidence", result: "passed", reason: null }] } });
  assert.equal(reasonCode(rejected), "SEMANTIC_VERIFICATION_FAILED");
  const report = score(run([rejected, finding("F2", {})]), KEY);
  assert.equal(report.verifier.rejected, 1);
  assert.deepEqual(report.verifier.failed_checks, { requirement: 1 });
  assert.equal(report.unresolved_rate, 0.5);
});

test("run totals are read from the matching llm.log line only", () => {
  const log = [
    "2026-12-22 [INFO] [LLM] Assessment run total | Request REQ-1 | Version 1 | Status completed | Findings 3 | Model calls 9 | Input tokens 100 | Output tokens 10 | Retries 0 | 500 ms",
    "2026-12-22 [INFO] [LLM] Assessment run total | Request REQ-2 | Version 1 | Status completed | Findings 3 | Model calls 99 | Input tokens 673256 | Output tokens 71407 | Retries 3 | 267972 ms",
  ].join("\n");
  assert.deepEqual(runTotals(log, "REQ-2", 1),
    { model_calls: 99, input_tokens: 673256, output_tokens: 71407, retries: 3, wall_ms: 267972 });
  assert.equal(runTotals(log, "REQ-3", 1), null);
});

test("no runtime code reads the answer key (evaluation leakage guard)", () => {
  const backend = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const runtime = ["compliance-agent", "app", "assistant", "qa", "requests", "azure", "regulations"];
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name === "__pycache__") continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|mjs|js|py|txt|md)$/.test(name) && /answer[_-]?key/i.test(readFileSync(path, "utf8"))) offenders.push(path);
    }
  };
  for (const dir of runtime) walk(join(backend, dir));
  assert.deepEqual(offenders, []);
});

test("paragraph numbers are read from the text, not the section letter", () => {
  assert.deepEqual([...paragraphNumbers("# ط) الترتيبات التعاقدية ١٨- يتعين على البنك ... ٢١- يفضل أن")], ["18", "21"]);
  assert.deepEqual([...paragraphNumbers("بنسبة 99.9% خلال 30 دقيقة")], []);
});

test("a review item reached only by a technical fallback is not surfaced", () => {
  const fallback = finding("F1", { document_type: "practice_license", status: "insufficient_evidence",
    requirement: "طلب التجديد قيد الإجراء", observation: "تعذر (CLAUSE_SOURCE_UNCONFIRMED)." });
  assert.equal(score(run([fallback]), KEY).review_required.items.R01, "fallback_only");
  const deliberate = { ...fallback, observation: "الترخيص منتهي ويحتاج إلى نسخة رسمية" };
  assert.equal(score(run([deliberate]), KEY).review_required.items.R01, "surfaced");
});

test("unconfirmed statements that are on the page word for word are counted", () => {
  const unconfirmed = (id, text) => finding(id, { status: "insufficient_evidence", requirement: text,
    observation: "(CLAUSE_SOURCE_UNCONFIRMED)" });
  const exported = { ...run([unconfirmed("F1", "يجوز لمقدم الخدمة رفض الطلب."), unconfirmed("F2", "نص معاد صياغته")]),
    documents: { contract: { pages: [{ page_number: 1, content: "ويجوزُ لمقدم الخدمة رفض الطلب، لأسباب" }] } } };
  assert.equal(score(exported, KEY).unconfirmed_but_verbatim, 1);
  assert.equal(score(run([]), KEY).unconfirmed_but_verbatim, null, "unknown without document text");
});

test("an item absent from the processed text is reported as such", () => {
  const key = { items: [{ id: "E04", label: "CONTEXT", documents: [{ type: "contract", page: 2 }], anchors: ["بانتظار"], articles: [], not_in_processed_text: true }] };
  assert.equal(score(run([]), key).context.items.E04, "not_in_processed_text");
});

test("one key gap raised by several findings counts once; a finding can be moved to another item", () => {
  const onG01 = (id) => finding(id, { status: "non_compliant", requirement: "ويجوز لمقدم الخدمة رفض الطلب لأسباب تجارية" });
  const findings = [onG01("F1"), onG01("F2"),
    finding("F3", { status: "partially_compliant", requirement: "تسوى النزاعات ودياً", verification: { status: "verified" } })];
  // F3 matched the MET item's anchor but asserts G02's substance: moved, status kept.
  const report = score(run(findings), KEY, { links: { G02: ["F3"] }, unlinks: { M01: ["F3"] } });
  assert.equal(report.precision.true_positive, 2);
  assert.equal(report.precision.duplicates, 1);
  assert.equal(report.precision.false_positive, 0);
  assert.equal(report.items.find((item) => item.id === "G02").findings[0].verification, "verified");
  assert.equal(report.items.find((item) => item.id === "M01").verdict, "not_found");
});

test("a requirement check's gap flags a met item only when its gap text is about it", () => {
  const quoted = { document_type: "contract", page: 1, text: "تسوى النزاعات ودياً", scope: "clause" };
  const elsewhere = finding("F1", { requirement_id: "REQ-03.18", status: "non_compliant", gap: "غياب خطة الاستمرارية",
    document_evidence: [quoted] });
  assert.equal(score(run([elsewhere]), KEY).items.find((item) => item.id === "M01").verdict, "not_found");
  const about = { ...elsewhere, gap: "تسوى النزاعات ودياً دون تحكيم ملزم" };
  assert.equal(score(run([about]), KEY).items.find((item) => item.id === "M01").verdict, "incorrectly_flagged");
  // A statement review of the clause itself still links through its quote.
  const review = finding("F2", { status: "non_compliant", requirement: "x", document_evidence: [quoted] });
  assert.equal(score(run([review]), KEY).items.find((item) => item.id === "M01").verdict, "incorrectly_flagged");
});
