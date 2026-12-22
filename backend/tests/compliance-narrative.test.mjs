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
  assert.match(final.markdown, /### Confirmed violations \(1\)\n\n\*\*Violation 1: /);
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
  // A low-severity gap is numbered after the others and written by code, not the model.
  assert.match(final.markdown, /\*\*Violation 2: No exit plan\*\*\n\n- \*\*Status:\*\* Partially compliant · Low severity\n- \*\*Regulatory requirement:\*\* Requirement M/);
  assert.doesNotMatch(final.markdown, /Violation \d: Issue with Requirement M/);
  // One list per document, with no separate subsections.
  assert.doesNotMatch(final.markdown, /### (Lower-severity gaps|Missing provisions within the document)/);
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
  assert.match(final.markdown, /## رخصة مزاولة النشاط\n\n\*\*حالة المستند:\*\* مرفق ومقروء/);
  assert.match(final.markdown, /## السجل التجاري\n\n\*\*حالة المستند:\*\* مرفق ومقروء/);
  assert.doesNotMatch(final.markdown, /لم يتم تقديم ترخيص النشاط/);
  assert.match(final.markdown, /متطلبات إضافية على مستوى الطلب/);
  assert.deepEqual(section(final, "review"), ["F-registration", "E:none"]);
  const bad = await run((draft, input) => {
    ar(draft, input);
    draft.conclusion = "لم يتم تقديم ترخيص النشاط.";
  }, extra);
  assert.ok(bad.final_assessment);
  assert.doesNotMatch(bad.final_assessment.markdown, /لم يتم تقديم ترخيص النشاط/);
  assert.match(bad.final_assessment.markdown, /## رخصة مزاولة النشاط\n\n\*\*حالة المستند:\*\* مرفق ومقروء/);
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
    ...Array.from({ length: 30 }, (_, i) => finding(`C${i}`, "compliant")),
    ...Array.from({ length: 12 }, (_, i) => finding(`B${i}`, "insufficient_evidence")),
  ];
  const { final_assessment: final } = await run(undefined, { findings: many });
  // The conclusion, two parts of the 12 high/medium gaps, three of other items
  // (the 7 low gaps among them, for translation only)
  assert.equal(calls.length, 6);
  const conclusion = calls.find((messages) => !messages[0].content.includes("- gaps: an object"));
  assert.deepEqual(JSON.parse(conclusion[1].content).counts, {
    gaps: 19, high_or_medium_gaps: 12, low_gaps: 7, statements_without_issue: 0, met: 30, unresolved: 14,
  });
  assert.equal(JSON.parse(conclusion[1].content).gaps.length, 12);
  assert.equal(JSON.parse(conclusion[1].content).minor_gaps.length, 7);
  for (const messages of calls.filter((item) => item !== conclusion)) {
    const input = JSON.parse(messages[1].content);
    assert.ok(input.gaps.length <= 8);
    assert.deepEqual(new Set(input.passages.map((item) => item.id)), new Set(input.gaps.flatMap((gap) => gap.cites)));
  }
  assert.equal(final.gap_finding_ids.length, 19);
  assert.equal(final.sections.flatMap((item) => item.items).length, 63);
  for (const item of many) assert.ok(final.markdown.includes(item.requirement), item.requirement);
  // The summary, key risks, four documents, the request-level section and the limits
  // (top level, so folding the last document never hides them)
  assert.equal(final.markdown.match(/^## /gm).length, 8);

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
    ...Array.from({ length: 43 }, (_, i) => finding(`M${i}`, "compliant")),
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
    ...Array.from({ length: 44 }, (_, i) => finding(`M${i}`, "compliant")),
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

test("an upload claim in one group is removed while other groups and confirmed gaps remain", async () => {
  const { final_assessment: final } = await run((draft) => {
    draft.undecided.contract_insufficient = "The practice licence was not submitted.";
    draft.gaps.G1.text = "The audit right is not provided in the contract. [1]";
  });
  assert.ok(final);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(final.markdown, /practice licence was not submitted/);
  assert.match(final.markdown, /audit right is not provided in the contract/);
  assert.match(final.markdown, /The contract establishes this/);
  assert.deepEqual(final.gap_finding_ids, ["F-A"]);
  assert.deepEqual(section(final, "review"), ["F-B", "F-D", "E:none", "H:contract"]);
});

test("a statement about missing content inside an Arabic contract is retained", async () => {
  const { final_assessment: final } = await run((draft) => {
    draft.conclusion = "توجد فجوة مؤكدة في العقد.";
    draft.gaps.G1.title = "حق التدقيق";
    draft.gaps.G1.text = "لم يتم تقديم ما يثبت حق التدقيق في العقد. [1]";
  }, only([{ ...findings[0], requirement: "حق التدقيق" }], { input: { language: "ar" } }));
  assert.ok(final);
  assert.equal(calls.length, 1);
  assert.match(final.markdown, /لم يتم تقديم ما يثبت حق التدقيق في العقد/);
});

for (const [name, text] of Object.entries({
  "its own recommendation": "We recommend adding the right.",
  "an unattributed recommendation": "Approval is recommended.",
  "a recommendation no document makes": "The contract recommends approval.",
  "a decision on the request": "The request should be approved.",
  "an invented number": "This leaves 9 matters.",
  "an item id": "See G1 for the audit right.",
})) {
  test(`only the paragraph is removed, without asking again: ${name}`, async () => {
    const { final_assessment: final } = await run((draft) => {
      draft.conclusion = `${CONCLUSION}\n\n${text}`;
      draft.gaps.G1.text = `- The article requires it [1].\n- ${text}\n- The contract does not state it [D1].`;
      draft.met.contract_met = text;
    });
    assert.equal(calls.length, 1);
    assert.ok(!final.markdown.includes(text));
    assert.ok(final.markdown.includes(CONCLUSION));
    assert.match(final.markdown, /- The article requires it \[1\]\.\n- The contract does not state it \[D1\]\./);
    assert.match(final.markdown, /The contract does not show enough/);
    assert.deepEqual(final.gap_finding_ids, ["F-A"]);
    assert.deepEqual([section(final, "met"), section(final, "review")], [["F-C"], ["F-B", "F-D", "E:none", "H:contract"]]);
  });
}

test("a gap whose whole text is advice falls back to the saved finding and its citations", async () => {
  const { final_assessment: final } = await run((draft) => { draft.gaps.G1.text = "We recommend adding the right [1]."; });
  assert.match(final.markdown, /No audit right \[1, D1\]/);
  assert.doesNotMatch(final.markdown, /recommend/);
});

// The case that failed a whole analysis: the document itself recommends.
const RECOMMENDS = finding("clause/R1", "insufficient_evidence", {
  requirement: "Conditional approval is recommended subject to six conditions", document_type: "risk_assessment",
});
const PLAIN = finding("clause/R2", "insufficient_evidence", { requirement: "The provider keeps a register", document_type: "risk_assessment" });
const arabic = (list, change = () => {}) => run((draft, input) => {
  draft.conclusion = "شمل التقييم المستندات المقدمة.";
  for (const key of Object.keys(draft.met)) draft.met[key] = "تقتصر النتيجة على ما ورد في هذا المستند.";
  for (const key of Object.keys(draft.undecided)) draft.undecided[key] = "لا تكفي الأدلة للحكم على هذه المعلومة.";
  change(draft, input);
}, only(list, { input: { language: "ar" } }));

test("a document's own recommendation is translated and credited to that document", async () => {
  const translation = "يُوصى بالموافقة المشروطة رهناً باستيفاء ستة شروط";
  const { final_assessment: final } = await arabic([RECOMMENDS, PLAIN], (draft) => {
    draft.localized.U1.requirement = translation;
    draft.localized.U2.requirement = "يحتفظ مقدم الخدمة بسجل";
  });
  assert.equal(calls.length, 1);
  assert.ok(final.markdown.includes(`ورد في تقييم المخاطر: ${translation}`));
  assert.match(final.markdown, /يحتفظ مقدم الخدمة بسجل/);
  assert.deepEqual(section(final, "review"), ["F-clause/R1", "F-clause/R2"]);
});

test("a translation cannot add a recommendation its original does not make", async () => {
  const { final_assessment: final } = await arabic([RECOMMENDS, PLAIN], (draft) => {
    draft.localized.U1.requirement = "يوصى بالموافقة المشروطة";
    draft.localized.U2.requirement = "يوصى بأن يحتفظ مقدم الخدمة بسجل";
  });
  assert.equal(calls.length, 1);
  assert.match(final.markdown, /يوصى بالموافقة المشروطة/);
  assert.doesNotMatch(final.markdown, /يوصى بأن يحتفظ/);
  assert.match(final.markdown, /The provider keeps a register/);
});

test("prose may report a document's recommendation, but not adopt it", async () => {
  const conclusion = async (text) => (await run((draft) => { draft.conclusion = `${text}\n\nThe checks are listed below.`; },
    only([RECOMMENDS]))).final_assessment.markdown;
  for (const text of [
    "The risk assessment recommends conditional approval.",
    "According to the risk assessment, conditional approval is recommended.",
  ]) assert.ok((await conclusion(text)).includes(text), text);
  for (const text of [
    "Conditional approval is recommended.",
    "It is recommended that the contract states six conditions.",
    "We recommend approval, according to the risk assessment.",
  ]) {
    const markdown = await conclusion(text);
    assert.ok(!markdown.includes(text), text);
    assert.match(markdown, /The checks are listed below/);
  }
  const inArabic = async (text) => (await arabic([RECOMMENDS], (draft) => { draft.conclusion = text; })).final_assessment.markdown;
  assert.match(await inArabic("وفقًا لتقييم المخاطر، يُوصى بالموافقة المشروطة."), /وفقًا لتقييم المخاطر، يُوصى/);
  assert.doesNotMatch(await inArabic("يُوصى بالموافقة المشروطة."), /يُوصى بالموافقة المشروطة\./);
  assert.doesNotMatch(await inArabic("يوصى بأن ينص العقد على ستة شروط."), /ينص العقد/);
});

test("one bad translation in a long analysis does not discard the other parts", async () => {
  const many = [RECOMMENDS, ...Array.from({ length: 60 }, (_, i) => finding(`M${i}`, "compliant"))];
  const { final_assessment: final } = await run((draft, input) => {
    if (draft.conclusion) draft.conclusion = "شمل التقييم المستندات المقدمة.";
    for (const key of Object.keys(draft.met ?? {})) draft.met[key] = "تقتصر النتيجة على الفحص المحدد.";
    if (draft.localized?.M30) draft.localized.M30.requirement = "نوصي بقبول الطلب";
  }, only(many, { input: { language: "ar" } }));
  assert.equal(calls.length, 4);
  assert.doesNotMatch(final.markdown, /نوصي/);
  assert.equal(section(final, "met").length, 60);
  assert.deepEqual(section(final, "review"), ["F-clause/R1"]);
});

test("a reply in the wrong language is asked for once more, then only its text is replaced", async () => {
  const wrong = (draft) => {
    draft.conclusion = "شمل التقييم المستندات المقدمة وتوجد فجوة مؤكدة";
    draft.gaps.G1 = { title: "حق التدقيق", text: "لا يتضمن العقد حق التدقيق المطلوب" };
    draft.met.contract_met = draft.undecided.contract_insufficient = "تقتصر النتيجة على الفحص المحدد في هذا المستند";
    for (const key of Object.keys(draft.undecided)) draft.undecided[key] = "تقتصر النتيجة على الفحص المحدد في هذا المستند";
  };
  let attempt = 0;
  const recovered = await run((draft) => { if (!attempt++) wrong(draft); });
  assert.equal(calls.length, 2);
  assert.match(calls[1][2].content, /not written in the requested language/);
  assert.ok(recovered.final_assessment.markdown.includes(CONCLUSION));

  const { final_assessment: final } = await run(wrong);
  assert.equal(calls.length, 2);
  assert.doesNotMatch(final.markdown, /\p{Script=Arabic}/u);
  assert.match(final.markdown, /No audit right \[1, D1\]/);
  assert.equal(final.sections.flatMap((item) => item.items).length, 6);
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
  assert.match(final.markdown, /\*\*Violation 2: Clause omits an audit right\*\*\n\n- \*\*Status:\*\* Non-compliant · Low severity\n- \*\*Contract clause:\*\* Contract wording for audit/);
  // Key risks: high and medium only, highest first.
  assert.match(final.markdown, /## Key risks\n\n- \*\*Issue with Requirement A\*\* — contract · Non-compliant · High severity\n- \*\*Issue with Requirement A\*\* — risk assessment · Partially compliant · Medium severity\n\n/);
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
  // The document is the section heading, so the status line does not repeat it.
  assert.match(final.markdown, /- \*\*Status:\*\* Non-compliant · Medium severity\n- \*\*Document statement:\*\* Residual risk is high/);
  assert.doesNotMatch(final.markdown, /risk assessment · Document statement/);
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
  for (const heading of ["التقييم التنفيذي", "العقد", "تقييم المخاطر", "السجل التجاري", "رخصة مزاولة النشاط", "متطلبات إضافية على مستوى الطلب"]) {
    assert.ok(final.markdown.includes(`## ${heading}`), heading);
  }
  assert.match(final.markdown, /### إخفاق تقني/);
  // Numbered in Arabic; the model's plain text becomes a bullet.
  assert.match(final.markdown, /\*\*المخالفة الأولى: حق التدقيق\*\*\n\n- \*\*الحالة:\*\* عدم التزام · خطورة عالية\n- \*\*المتطلب التنظيمي:\*\* [^\n]+\n- لا ينص العقد على ذلك بوضوح\./);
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

test("document statements with no regulatory issue are counted, never listed or sent", async () => {
  const quiet = [
    ...Array.from({ length: 5 }, (_, i) => finding(`clause/Q${i}`, "compliant", { requirement: `Routine statement ${i}` })),
    finding("clause/Q9", "not_applicable", { requirement: "The team meets weekly", no_applicable_rule: true,
      document_evidence: [excerpt(1, "The team meets weekly")] }),
  ];
  const { final_assessment: final } = await run(undefined, only([findings[0], findings[2], ...quiet]));
  assert.equal(calls.length, 1);
  assert.doesNotMatch(calls[0][1].content, /Routine statement|meets weekly/);
  assert.equal(inputOf().counts.statements_without_issue, 6);
  assert.match(final.markdown, /\*\*6\*\* document statements were checked and raised no regulatory issue \(1 of them are not governed by any reviewed regulation\)\./);
  assert.doesNotMatch(final.markdown, /Routine statement|meets weekly/);
  // Still in the saved sections, so the page and the coverage check see every item.
  assert.equal(section(final, "met").length, 7);
  assert.match(final.markdown, /Requirement C/);
});

test("with only low-severity gaps, the key risks say so and nothing is explained at length", async () => {
  const low = finding("L", "non_compliant", { gap: "Reference format differs", severity: "low", regulation_evidence: [source] });
  const { final_assessment: final } = await run(undefined, only([low]));
  assert.deepEqual(inputOf().gaps, []);
  assert.deepEqual(inputOf().minor_gaps.map((item) => item.item), ["G1"]);
  assert.match(final.markdown, /## Key risks\n\nNo high or medium severity gap was established/);
  assert.match(final.markdown, /\*\*Violation 1: Reference format differs\*\*\n\n- \*\*Status:\*\* Non-compliant · Low severity\n- \*\*Regulatory requirement:\*\* Requirement L \[1\]/);
  assert.deepEqual(section(final, "gaps"), ["F-L"]);
});

test("Arabic: key risks and the statement count are in Arabic", async () => {
  const { final_assessment: final } = await run((draft) => {
    draft.conclusion = "أظهر التقييم فجوة في حق التدقيق.";
    draft.gaps.G1 = { title: "غياب حق التدقيق", text: "تشترط المادة حق التدقيق ولا ينص العقد عليه [1]." };
    for (const key of Object.keys(draft.localized)) draft.localized[key] = { requirement: "المتطلب المحدد", explanation: "" };
  }, only([findings[0], finding("clause/Q1", "compliant")], { input: { language: "ar" } }));
  assert.match(final.markdown, /## أبرز المخاطر\n\n- \*\*غياب حق التدقيق\*\* — العقد · عدم التزام · خطورة عالية/);
  assert.match(final.markdown, /رُوجعت \*\*1\*\* من معلومات المستند ولم يتبيّن فيها ما يستدعي ملاحظة تنظيمية\./);
});
