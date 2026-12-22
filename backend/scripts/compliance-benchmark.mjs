// Compares assessment settings on the same made-up submission, offline. The
// model is simulated: its delay grows with the size of its answer, and time runs
// 20 times faster. Token counts are estimates (characters / 3). Use the results
// to compare settings with each other, never as real prices or durations.
// Run from the project root: node backend/scripts/compliance-benchmark.mjs
import { loadBackendTs } from "./load-backend-ts.mjs";
import { upgradeFakeReplies } from "../tests/helpers/model-replies.mjs";

// The fake below answers in the earlier reply shape; this fills in the newer fields.
upgradeFakeReplies();

const SPEED = 20;
const quiet = "export const logEvent = () => {};";
loadBackendTs({
  "../logs": quiet, "../../logs": quiet,
  "../db": "export const query = () => { throw Error('unused'); };",
});
process.env.LLM_API_KEY = "simulated";
const { assessTasks } = await import("../compliance-agent/assessment/run-tasks.ts");
const { writeNarrative } = await import("../compliance-agent/nodes/write-narrative.ts");

const words = (label, chars) => `${label} ${"clause text ".repeat(Math.ceil(chars / 12))}`.slice(0, chars);
const documents = [["contract", 12, 2_500], ["risk_assessment", 5, 2_000], ["commercial_registration", 1, 1_500], ["practice_license", 1, 1_500]]
  .map(([type, pages, chars]) => ({
    ref: `REQ-1/${type}`, problem: null, cut: false,
    pages: Array.from({ length: pages }, (_, i) => ({ page: i + 1, text: words(`${type} page ${i + 1}`, chars), blocks: [] })),
  }));
const passage = (n) => ({
  chunk_id: `C-${n}`, regulation_id: "R", regulation_title_ar: "Regulation", article_label: `Article ${n}`, article_number: `${n}`,
  page_start: 1, page_end: 1, official_source_url: null, version_status: "current", chunk_text: words(`rule ${n}`, 1_200),
  metadata: null, rank: 1, final_rank: 1,
});
let count = 0;
const task = (type, clause) => {
  const n = ++count;
  const id = clause ? `clause/S${n}` : `R${n}`;
  const hits = Array.from({ length: 5 }, (_, i) => passage((n + i * 7) % 40));
  return {
    task_id: `${id}:${type}`, document_type: type, document_id: type, issues: [],
    clauses: clause ? [{ clause_id: `S${n}`, text: `Fact ${n}`, page_number: 1 + (n % documents.find((d) => d.ref.endsWith(type)).pages.length) }] : [],
    requirement: { requirement_id: id, text: `Requirement ${n}`, document_types: [type], source_text: "x", source_chunk_ids: hits.map((hit) => hit.chunk_id) },
    regulation_evidence: hits, source_evidence: hits,
  };
};
const plan = [["contract", 12, 20], ["risk_assessment", 6, 10], ["commercial_registration", 3, 5], ["practice_license", 3, 5]]
  .flatMap(([type, requirements, clauses]) => [
    ...Array.from({ length: requirements }, () => task(type, false)),
    ...Array.from({ length: clauses }, () => task(type, true)),
  ]);

const yes = { passed: true, reason: "supported by the cited passage" };
const number = (requirement) => Number(requirement.split(" ").at(-1));
function answer(name, content) {
  if (name === "final_assessment") {
    const input = JSON.parse(content);
    const groups = (items) => Object.fromEntries(Object.entries(Object.groupBy(items, (item) => item.group_key))
      .map(([key, group]) => [key, words("The documents establish this", 40 * group.length)]));
    return {
      conclusion: words("The contract omits audit rights", 700),
      gaps: Object.fromEntries(input.gaps.map((item) => [item.item, { title: "A specific gap", text: words("The document states", 700) }])),
      met: groups(input.met), undecided: groups(input.unresolved), localized: {},
    };
  }
  const shared = name.endsWith("_batch");
  if (name.startsWith("finding")) {
    const input = JSON.parse(content);
    const verdict = { requirement: yes, status: yes, gap: yes, severity: yes, applicability: yes, materiality: yes };
    return shared ? { items: input.findings.map((item) => ({ item_id: item.item_id, ...verdict })) } : verdict;
  }
  const input = JSON.parse(content.split(shared ? "ASSESSMENT TASKS:\n" : "ASSESSMENT TASK:\n")[1].split("\n\nREGULATORY")[0]);
  const draft = (item) => {
    const gap = number(item.requirement) % 5 === 0;
    return {
      grounding: "supported", status: gap ? "non_compliant" : "compliant", severity: gap ? "high" : null,
      observation: words("The document states", 350), gap: gap ? words("It lacks", 150) : null, gap_type: gap ? "conflict" : null,
      document_evidence_ids: [item.document_evidence_ids?.[0] ?? "D-1"], regulation_chunk_ids: [item.source_chunk_ids[0]],
    };
  };
  return shared ? { items: input.map((item) => ({ item_id: item.item_id, ...draft(item) })) } : draft(input);
}

let used;
const tokens = (text) => Math.ceil(text.length / 3);
globalThis.fetch = async (_url, { body }) => {
  const request = JSON.parse(body);
  const { name, schema } = request.response_format.json_schema;
  // Only the fields asked for: a part of a long text has no conclusion
  const reply = JSON.stringify(Object.fromEntries(
    Object.entries(answer(name, request.messages[1].content)).filter(([field]) => field in schema.properties)));
  const input = tokens(request.messages.map((message) => message.content).join(""));
  const output = tokens(reply);
  // About 1 s to start, 0.1 s per 1,000 input tokens, 80 output tokens a second
  const ms = 1_000 + input / 10 + output * 12.5;
  used.calls++;
  used.input += input;
  used.output += output;
  await new Promise((done) => setTimeout(done, ms / SPEED));
  return Response.json({ choices: [{ message: { content: reply } }] });
};

const settings = [
  ["one check per request", 1, 3],
  ["batches of 4 (default)", 4, 3],
  ["batches of 4, 6 at once", 4, 6],
];
const rows = [];
let expected;
for (const [label, batch, concurrency] of settings) {
  process.env.COMPLIANCE_ASSESSMENT_BATCH_SIZE = String(batch);
  process.env.COMPLIANCE_ASSESSMENT_CONCURRENCY = String(concurrency);
  used = { calls: 0, input: 0, output: 0 };
  let start = performance.now();
  const run = await assessTasks(plan, { requestId: "REQ-1", documents, language: "en", anyQueryFailed: false });
  const assessed = { ...used, seconds: ((performance.now() - start) * SPEED) / 1_000 };
  used = { calls: 0, input: 0, output: 0 };
  start = performance.now();
  const { final_assessment: text } = await writeNarrative({
    input: { language: "en" }, findings: run.findings, limitations: run.limitations, coverage: null, not_assessed: run.notAssessed,
    evidence: { issues: [], documents: [] },
  });
  // Evidence texts depend on nothing but the check, so results must be equal.
  expected ??= JSON.stringify(run.findings);
  rows.push({
    settings: label, checks: `${run.findings.length}/${plan.length}`, "same results": JSON.stringify(run.findings) === expected,
    "assess calls": assessed.calls, "assess s": Math.round(assessed.seconds),
    "input tokens": assessed.input, "output tokens": assessed.output,
    "text calls": used.calls, "text s": Math.round(((performance.now() - start) * SPEED) / 1_000),
    "in text": `${text?.sections.flatMap((item) => item.items).length ?? 0}/${plan.length}`,
  });
}
console.table(rows);
