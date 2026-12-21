// The final assessment node, with a fake model: no request leaves the process.
import assert from "node:assert/strict";
import test from "node:test";
import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

let calls = [];
let reply;
globalThis.fakeModel = async (messages) => {
  calls.push(messages);
  return reply(JSON.parse(messages[1].content), messages);
};
loadBackendTs({
  "../logs": "export const logEvent = () => {};",
  "../../logs": "export const logEvent = () => {};",
  "../../qa/llm": `export const parseJson = JSON.parse;
    export class ChatModelError extends Error {}
    export const chatJson = (messages) => globalThis.fakeModel(messages);`,
  "../db": "export const query = () => [];",
  "./readiness": "export const activatedAt = () => null, checkReadiness = () => {}, workerEnabled = () => false;",
});
const { writeNarrative } = await import("../compliance-agent/nodes/write-narrative.ts");
const { analysisCard } = await import("../compliance-agent/chat.ts");
const { AssessmentContextSchema } = await import("../compliance-agent/schemas.ts");

const finding = (id, status, extra = {}) => ({
  finding_id: `F-${id}`, requirement_id: id, requirement: `Requirement ${id}`, document_type: "contract",
  status, severity: null, observation: "Observed", gap: null, document_evidence: [], regulation_evidence: [], ...extra,
});
const source = { chunk_id: "CH-1", regulation_id: "R", regulation_title: "T", article_label: "Article 8", page_start: 1, page_end: 1, official_source_url: null, text: "Keep a right of audit." };
const excerpt = (page, text) => ({ document_type: "contract", document_ref: "REQ-1/contract", page, text, boxes: [] });
const findings = [
  finding("A", "non_compliant", { gap: "No audit right", severity: "high", regulation_evidence: [source], document_evidence: [excerpt(2, "Services"), excerpt(2, "Term")] }),
  finding("B", "insufficient_evidence", { regulation_evidence: [source] }),
  finding("C", "compliant", { regulation_evidence: [{ ...source, chunk_id: "CH-9" }], document_evidence: [excerpt(3, "Kept")] }),
  finding("D", "insufficient_evidence", { grounding: "unsupported" }),
];
const unmapped = { requirement_id: "E", requirement: "Requirement E", document_type: null, reason: "UNMAPPED_REQUIREMENT" };
const outage = { requirement_id: "H", requirement: "Requirement H", document_type: "contract", reason: "MODEL_HTTP_503" };
const state = (extra = {}) => ({
  input: { language: "en" }, findings, limitations: [], coverage: null, not_assessed: [unmapped, outage],
  evidence: { issues: [], documents: [{ document_type: "contract", issues: ["Clause not found: 'x'"] }] }, ...extra,
});
const only = (list, more = {}) => ({ findings: list, not_assessed: [], evidence: { issues: [], documents: [] }, ...more });

/** A good answer to whatever items the request holds. */
const CONCLUSION = "The audit right is missing and several matters remain open.";
function good(input, messages) {
  const wants = (field) => messages[0].content.includes(`- ${field}: `);
  const groups = (items, text) => Object.fromEntries([...new Set(items.map((item) => item.group_key))]
    .map((category) => [category, text]));
  return {
    ...(wants("conclusion") || messages[0].content.includes("- conclusion:") ? { conclusion: CONCLUSION } : {}),
    ...(messages[0].content.includes("- gaps: an object") ? {
      gaps: Object.fromEntries(input.gaps.map((item) => [item.item, { title: `Issue with ${item.requirement}`, text: "The article requires it, and the contract does not state it." }])),
      met: groups(input.met, "The contract establishes this."),
      undecided: groups(input.unresolved, "The contract does not show enough."),
      localized: Object.fromEntries((input.localized_items ?? []).map((id) => [id, {
        requirement: "المتطلب المحدد",
        explanation: "نتيجة الفحص المحدد.",
      }])),
    } : {}),
  };
}
const run = async (change = () => {}, extra) => {
  calls = [];
  reply = (input, messages) => {
    const draft = good(input, messages);
    change(draft, input);
    return JSON.stringify(draft);
  };
  return writeNarrative(state(extra));
};
const inputOf = (index = 0) => JSON.parse(calls[index][1].content);
const section = (final, name) => final.sections.find((item) => item.section === name)?.items;

test("every outcome is sent, listed by name, and mapped to its section", async () => {
  const { final_assessment: final } = await run((draft) => {
    draft.gaps.G1.title = "Audit right";
    draft.gaps.G1.text = "The article requires it [1], and the contract does not state it [D1].";
  });
  assert.equal(calls.length, 1);
  const input = inputOf();
  assert.equal(input.complete, false);
  assert.deepEqual(input.gaps.map((item) => [item.item, item.severity, item.gap, item.cites]), [["G1", "high", "No audit right", ["1", "D1"]]]);
  assert.deepEqual(input.unresolved.map((item) => item.category), ["insufficient", "grounding", "scope", "technical"]);
  // Only what gaps cite is sent; the rest is linked by code.
  assert.deepEqual(input.passages.map((item) => [item.id, item.text]), [["1", "Keep a right of audit."], ["D1", "Services\nTerm"]]);
  assert.ok(input.limitations.some((item) => item.includes("may not have been reviewed")));
  assert.doesNotMatch(calls[0][1].content, /Clause not found|"F-/);

  assert.deepEqual(final.sections, [
    { section: "gaps", items: ["F-A"] }, { section: "missing", items: [] }, { section: "met", items: ["F-C"] },
    { section: "review", items: ["F-B", "F-D", "E:none", "H:contract"] },
  ]);
  assert.deepEqual([final.sources, final.gap_finding_ids], [["CH-1", "CH-9"], ["F-A"]]);
  assert.deepEqual(final.documents.map((item) => item.page), [2, 3]);
  assert.match(final.markdown, /## Executive Assessment/);
  assert.match(final.markdown, /## contract\n/);
  assert.match(final.markdown, /### Compliance Violations and Gaps/);
  assert.match(final.markdown, /Requirement A/);
  assert.match(final.markdown, /Requirement C/);
  assert.doesNotMatch(final.markdown, /Requirement C \[2, D2\]/);
  assert.match(final.markdown, /## Additional request-level requirements/);
  assert.match(final.markdown, /Requirement E/);
  assert.match(final.markdown, /Limits of this assessment/);
  // It survives being saved and read again.
  assert.deepEqual(AssessmentContextSchema.shape.final_assessment.parse(final), final);
});

test("a confirmed missing provision has its own section, apart from conflicts", async () => {
  const { final_assessment: final } = await run(undefined, only([
    findings[0], finding("M", "partially_compliant", { gap: "No exit plan", gap_type: "missing_provision", severity: "low" }),
    finding("N", "not_applicable"),
  ]));
  assert.deepEqual([section(final, "gaps"), section(final, "missing"), section(final, "met")], [["F-A"], ["F-M"], ["F-N"]]);
  assert.match(final.markdown, /### Missing provisions within the document \(1\)\n\n#### Issue with Requirement M/);
  assert.match(final.markdown, /#### Not applicable\n\n/);
  assert.doesNotMatch(final.markdown, /### Items Requiring Further Review/);
});

test("submitted registration and licence remain distinct from inconclusive checks and additional requirements", async () => {
  const list = [
    finding("registration", "insufficient_evidence", { document_type: "commercial_registration", requirement: "السجل التجاري وترخيص النشاط", observation: "لم يتم تقديم ترخيص النشاط." }),
    finding("licence", "compliant", { document_type: "practice_license", requirement: "ترخيص النشاط الساري" }),
    finding("contract-check", "compliant", { document_type: "contract", requirement: "بند التدقيق" }),
  ];
  const documents = ["contract", "risk_assessment", "commercial_registration", "practice_license"].map((document_type) => ({
    document_type, status: "ready", pages_read: 1, reason: null,
  }));
  const ar = (draft, input) => {
    draft.conclusion = "تستلزم بعض النتائج مراجعة إضافية.";
    for (const group of [draft.met, draft.undecided]) {
      for (const category of Object.keys(group)) group[category] = "تقتصر النتيجة على الفحص المحدد.";
    }
  };
  const extra = only(list, { input: { language: "ar" }, documents, not_assessed: [unmapped] });
  const { final_assessment: final } = await run(ar, extra);
  assert.ok(final);
  assert.equal(inputOf().document_inventory.filter((item) => item.status === "ready").length, 4);
  assert.equal(Object.keys(good(inputOf(), calls[0]).met).length, 2);
  assert.match(final.markdown, /## ترخيص النشاط\n\n\*\*حالة المستند:\*\* مرفق ومقروء/);
  assert.match(final.markdown, /## السجل التجاري\n\n\*\*حالة المستند:\*\* مرفق ومقروء/);
  assert.doesNotMatch(final.markdown, /لم يتم تقديم ترخيص النشاط/);
  assert.match(final.markdown, /متطلبات إضافية على مستوى الطلب/);
  assert.deepEqual(section(final, "review"), ["F-registration", "E:none"]);
  const bad = await run((draft, input) => {
    ar(draft, input);
    draft.conclusion = "لم يتم تقديم ترخيص النشاط.";
  }, extra);
  assert.deepEqual(bad, { narrative_failed: true });
  const overclaim = await run((draft, input) => {
    ar(draft, input);
    draft.conclusion = "جميع المتطلبات التنظيمية والشروط قد تم الوفاء بها بشكل كامل.";
  }, extra);
  assert.ok(overclaim.final_assessment);
  assert.doesNotMatch(overclaim.final_assessment.markdown, /جميع المتطلبات التنظيمية والشروط قد تم الوفاء/);
  assert.match(overclaim.final_assessment.markdown, /لا يمكن تأكيد الالتزام الكامل/);
});

test("markers are made linkable: digits converted, invented ones dropped, missing ones added", async () => {
  const written = async (text) => (await run((draft) => { draft.gaps.G1.text = text; })).final_assessment.markdown;
  assert.match(await written("Required [١] and absent [D١]."), /Required \[1\] and absent \[D1\]\./);
  assert.match(await written("Required [1] and absent [D7]."), /Required \[1\] and absent \. \[D1\]/);
  assert.match(await written("Nothing is cited."), /Nothing is cited\. \[1, D1\]/);
  assert.equal(calls.length, 1);
});

const WRONG = {
  "a gap left out": (draft) => { delete draft.gaps.G1; },
  "an invented gap": (draft) => { draft.gaps.G9 = draft.gaps.G1; },
  "a met category left out": (draft) => { delete draft.met.contract_met; },
  "an open category left out": (draft) => { delete draft.undecided.contract_insufficient; },
  "an open category called met": (draft) => { draft.met.contract_insufficient = draft.undecided.contract_insufficient; },
  "a technical failure mixed with other reasons": (draft) => {
    draft.undecided = { combined: "All of these are open." };
  },
  "an invented category": (draft) => { draft.undecided.other = "Unknown."; },
  "a recommendation": (draft) => { draft.conclusion = "We recommend adding the right."; },
  "an invented number": (draft) => { draft.conclusion = "This leaves 9 matters."; },
  "an item id": (draft) => { draft.conclusion = "See G1 for the audit right."; },
};
for (const [name, change] of Object.entries(WRONG)) {
  test(`rejected, explained to the model once, and never saved: ${name}`, async () => {
    assert.deepEqual(await run(change), { narrative_failed: true });
    assert.equal(calls.length, 2);
    assert.match(calls[1][2].content, /was rejected because .+Write the whole reply again/);
    let attempt = 0;
    assert.ok((await run((draft) => { if (!attempt++) change(draft); })).final_assessment);
  });
}

test("a product name that looks like an item id is allowed", async () => {
  const result = await run((draft) => { draft.conclusion = "The contract covers M365 services only."; },
    { findings: [{ ...findings[0], observation: "Covers M365 only" }, ...findings.slice(1)] });
  assert.ok(result.final_assessment);
});

test("a long assessment is written in parts, and no item is lost", async () => {
  const many = [
    ...Array.from({ length: 19 }, (_, i) => finding(`A${i}`, "non_compliant", {
      gap: `Gap ${i}`, severity: ["low", "high", "medium"][i % 3], gap_type: i % 2 ? "conflict" : "missing_provision",
      regulation_evidence: [{ ...source, chunk_id: `CH-${i}`, text: `Rule ${i}` }], document_evidence: [excerpt(i + 1, `Page ${i}`)],
    })),
    ...Array.from({ length: 30 }, (_, i) => finding(`clause/C${i}`, "compliant")),
    ...Array.from({ length: 12 }, (_, i) => finding(`B${i}`, "insufficient_evidence")),
  ];
  const { final_assessment: final } = await run(undefined, { findings: many });
  // The conclusion, three parts of gaps and two of other items
  assert.equal(calls.length, 6);
  const conclusion = calls.find((messages) => !messages[0].content.includes("- gaps: an object"));
  assert.deepEqual(JSON.parse(conclusion[1].content).counts, { gaps: 19, met: 30, unresolved: 14 });
  assert.equal(JSON.parse(conclusion[1].content).gaps.length, 19);
  for (const messages of calls.filter((item) => item !== conclusion)) {
    const input = JSON.parse(messages[1].content);
    assert.ok(input.gaps.length <= 8);
    assert.deepEqual(new Set(input.passages.map((item) => item.id)), new Set(input.gaps.flatMap((gap) => gap.cites)));
  }
  assert.equal(final.gap_finding_ids.length, 19);
  assert.equal(final.sections.flatMap((item) => item.items).length, 63);
  for (const item of many) assert.ok(final.markdown.includes(item.requirement), item.requirement);
  assert.equal(final.markdown.match(/^## /gm).length, 6);

  // One part that stays wrong fails the text, never publishes half of it.
  assert.deepEqual(await run((draft, input) => {
    if (input.met.length && draft.met) draft.met = {};
  }, { findings: many }), { narrative_failed: true });
});

test("long passages are shortened to fit, never a reason to skip the analysis", async () => {
  const sources = Array.from({ length: 60 }, (_, i) => ({ ...source, chunk_id: `CH-${i}`, text: `${i} ${"word ".repeat(900)}` }));
  const result = await run(undefined, { findings: [{ ...findings[0], regulation_evidence: sources }, ...findings.slice(1)] });
  assert.ok(result.final_assessment);
  assert.ok(calls[0][1].content.length <= 120_000);
  assert.equal(inputOf().passages.length, 61);
});

test("zero confirmed gaps with many open and met checks uses code-owned categories", async () => {
  const many = [
    ...Array.from({ length: 43 }, (_, i) => finding(`clause/M${i}`, "compliant")),
    ...Array.from({ length: 25 }, (_, i) => finding(`U${i}`, "insufficient_evidence")),
  ];
  const { final_assessment: final } = await run((draft) => {
    if (draft.conclusion) draft.conclusion = "No violations were established, and several items need further review.";
  }, only(many));
  assert.deepEqual(final.gap_finding_ids, []);
  assert.equal(section(final, "met").length, 43);
  assert.equal(section(final, "review").length, 25);
  assert.equal(calls.length, 4);
  for (const item of many) assert.ok(final.markdown.includes(item.requirement));
});

test("saying it is not compliant is not an overall claim", async () => {
  assert.ok((await run((draft) => { draft.conclusion = "The submission is not fully compliant."; })).final_assessment);
});

test("a finished assessment with a confirmed gap cannot claim full compliance", async () => {
  const result = await run((draft) => { draft.conclusion = "The submission is fully compliant."; }, only([findings[0]]));
  assert.equal(inputOf().complete, true);
  assert.ok(result.final_assessment);
  assert.doesNotMatch(result.final_assessment.markdown, /The submission is fully compliant/);
  assert.match(result.final_assessment.markdown, /identified confirmed gaps/);
});

test("an overclaim in one group of a long narrative does not discard other text or saved items", async () => {
  const many = [
    ...Array.from({ length: 44 }, (_, i) => finding(`clause/M${i}`, "compliant")),
    ...Array.from({ length: 30 }, (_, i) => finding(`open-${i}`, "insufficient_evidence")),
  ];
  const { final_assessment: final } = await run((draft) => {
    for (const key of Object.keys(draft.met ?? {})) draft.met[key] = "All requirements are satisfied.";
  }, only(many));
  assert.ok(final);
  assert.doesNotMatch(final.markdown, /All requirements are satisfied/);
  assert.match(final.markdown, /The contract does not show enough/);
  assert.equal(final.sections.flatMap((item) => item.items).length, 74);
  assert.equal(calls.length, 4);
});

test("a gap cannot link to another gap's evidence", async () => {
  const second = finding("F", "partially_compliant", {
    gap: "Incomplete term", severity: "medium",
    regulation_evidence: [{ ...source, chunk_id: "CH-2" }], document_evidence: [excerpt(3, "Incomplete term")],
  });
  const { final_assessment: final } = await run((draft) => {
    draft.gaps.G1.text = "Missing audit right [2, D2].";
    draft.gaps.G2.text = "The term is incomplete [2, D2].";
  }, only([findings[0], second]));
  assert.match(final.markdown, /Missing audit right\s*\. \[1, D1\]/);
  assert.match(final.markdown, /Partially compliant · Medium severity/);
  assert.match(final.markdown, /The term is incomplete \[2, D2\]/);
});

test("all confirmed regulatory and contract-clause gaps are included, even low severity or overlapping issues", async () => {
  const mixed = [
    findings[0],
    finding("clause/C01", "non_compliant", { requirement: "Contract wording for audit", severity: "low", gap: "Clause omits an audit right" }),
    finding("A", "partially_compliant", { finding_id: "F-A-risk", document_type: "risk_assessment", severity: "medium", gap: "Audit risk is only partly assessed" }),
    finding("clause/C02", "non_compliant", { severity: "high", gap: "Not confirmed", verification: { status: "rejected", reason_code: "SEMANTIC_VERIFICATION_FAILED", reason: "Review disagreed" } }),
  ];
  const { final_assessment: final } = await run(undefined, only(mixed));
  assert.deepEqual(new Set(final.gap_finding_ids), new Set(["F-A", "F-A-risk", "F-clause/C01"]));
  assert.match(final.markdown, /Contract clause · Non-compliant · Low severity/);
  // The disputed one is open, never a violation.
  assert.deepEqual(section(final, "review"), ["F-clause/C02"]);
  assert.match(final.markdown, /### Independent review disagreed/);
});

test("a model outage changes nothing but the summary", async () => {
  calls = [];
  reply = () => { throw new Error("down"); };
  assert.deepEqual(await writeNarrative(state()), { narrative_failed: true });
});

test("risk assessment statements are explained as document facts rather than contractual clauses", async () => {
  const risk = finding("clause/R01", "non_compliant", {
    document_type: "risk_assessment", requirement: "Residual risk is high", severity: "medium", gap: "Unaddressed residual risk",
  });
  const { final_assessment: final } = await run(undefined, only([risk]));
  assert.equal(inputOf().gaps[0].kind, "document statement");
  assert.match(final.markdown, /risk assessment · Document statement · Non-compliant · Medium severity/);
  assert.match(final.markdown, /Document statement:\*\* Residual risk is high/);
});

test("Arabic: the sections, categories and names are in Arabic", async () => {
  const { final_assessment: final } = await run((draft) => {
    draft.conclusion = "العقد لا ينص على حق التدقيق.";
    for (const item of Object.values(draft.gaps)) item.text = "لا ينص العقد على ذلك بوضوح.";
    for (const group of [draft.met, draft.undecided]) {
      for (const category of Object.keys(group)) group[category] = "لا ينص العقد على ذلك بوضوح.";
    }
    draft.gaps.G1.title = "حق التدقيق";
  }, { input: { language: "ar" } });
  for (const heading of ["التقييم التنفيذي", "العقد", "تقييم المخاطر", "السجل التجاري", "ترخيص النشاط", "متطلبات إضافية على مستوى الطلب"]) {
    assert.ok(final.markdown.includes(`## ${heading}`), heading);
  }
  assert.match(final.markdown, /### إخفاق تقني/);
});

test("no findings means no model call", async () => {
  calls = [];
  assert.deepEqual(await writeNarrative(state({ findings: [] })), {});
  assert.equal(calls.length, 0);
});

test("the card carries the final assessment, and older versions keep their sentences", async () => {
  const card = (context) => analysisCard({
    analysis_id: "00000000-0000-4000-8000-000000000000", request_id: "REQ-1", analysis_version: 1,
    analysis_status: "completed", language: "en", findings: [findings[0]], analysis_report_path: null,
    generated_at: new Date(0), created_at: new Date(0),
    assessment_context: { request: null, documents: [], limitations: [], errors: [], ...context },
  }, "en");
  const { final_assessment: final } = await run();
  assert.deepEqual(card({ final_assessment: final }).summary, final);
  const old = card({ final_assessment: { overview: "Earlier shape" } });
  assert.deepEqual([old.summary, old.summaryFailed, old.coverage.applicable], [null, false, 1]);
  assert.equal(card({ narrative_failed: true }).summaryFailed, true);
});
