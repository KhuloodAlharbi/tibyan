// Shared requests for evaluation and review: every check keeps its own result,
// whatever the shared reply leaves out. The model is faked.
// Run from the project root: node --test backend/tests/compliance-batches.test.mjs
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";
import { upgradeFakeReplies } from "./helpers/model-replies.mjs";

upgradeFakeReplies();

const quiet = "export const logEvent = () => {};";
loadBackendTs({
  "../logs": quiet,
  "../../logs": quiet,
  "../db": "export const query = () => { throw Error('unused'); };",
});
process.env.LLM_API_KEY = "test-only";
const { assessTasks } = await import("../compliance-agent/assessment/run-tasks.ts");
const { inPool } = await import("../compliance-agent/assessment/pool.ts");
const { withRunMetrics } = await import("../compliance-agent/metrics.ts");
const { progressOf } = await import("../compliance-agent/progress.ts");

const passage = (id) => ({
  chunk_id: id, regulation_id: "R", regulation_title_ar: "T", article_label: "Article 8", article_number: "8",
  page_start: 1, page_end: 1, official_source_url: null, version_status: "current",
  chunk_text: `Rule ${id}`, metadata: null, rank: 1, final_rank: 1,
});
const requirement = (id, type = "contract", chunk = `C-${id}`) => ({
  task_id: `${id}:${type}`, document_type: type, document_id: `d-${type}`, clauses: [], issues: [],
  requirement: { requirement_id: id, text: `Requirement ${id}`, document_types: [type], source_text: "x", source_chunk_ids: [chunk] },
  regulation_evidence: [passage(chunk)], source_evidence: [passage(chunk)],
});
const statement = (id, page) => ({
  ...requirement(`clause/${id}`), clauses: [{ clause_id: id, text: `Fact ${id}`, page_number: page }],
});
const documents = ["contract", "risk_assessment"].map((type) => ({
  ref: `REQ-1/${type}`, problem: null, cut: false,
  pages: [1, 2].map((page) => ({ page, text: `${type} page ${page}`, blocks: [] })),
}));
// R2 has a gap, R3 is rejected by the reviewer.
const tasks = () => [
  ...["R1", "R2", "R3", "R4", "R5", "R6"].map((id) => requirement(id)),
  requirement("R7", "risk_assessment"),
  statement("S1", 1), statement("S2", 2),
];

const yes = { passed: true, reason: "ok" };
const draftFor = (item) => {
  const gap = item.requirement === "Requirement R2";
  return {
    grounding: "supported", status: gap ? "non_compliant" : "compliant", severity: gap ? "high" : null,
    observation: `Observed ${item.requirement}`, gap: gap ? "No audit right" : null,
    gap_type: gap ? "missing_provision" : null,
    document_evidence_ids: [item.document_evidence_ids[0]], regulation_chunk_ids: [item.source_chunk_ids[0]],
  };
};
const verdictFor = (item) => ({
  requirement: yes, status: item.requirement === "Requirement R3" ? { passed: false, reason: "disagree" } : yes,
  gap: yes, severity: yes, applicability: yes, materiality: yes,
});

let calls;
let active;
let peak;
/** change(kind, items, answers) may alter a shared reply, or return a Response */
function model(change = () => undefined) {
  calls = [];
  active = peak = 0;
  globalThis.fetch = async (_url, { body }) => {
    peak = Math.max(peak, ++active);
    await new Promise((done) => setTimeout(done, 5));
    active--;
    const request = JSON.parse(body);
    const { name } = request.response_format.json_schema;
    const content = request.messages[1].content;
    const kind = name.startsWith("finding") ? "verify" : "assess";
    const shared = name.endsWith("_batch");
    let items;
    if (kind === "verify") {
      const input = JSON.parse(content);
      items = shared ? input.findings : [input];
    } else {
      const parsed = JSON.parse(content.split(shared ? "ASSESSMENT TASKS:\n" : "ASSESSMENT TASK:\n")[1].split("\n\nREGULATORY")[0]);
      items = shared ? parsed : [{ ...parsed, document_evidence_ids: ["D-1"] }];
    }
    calls.push({ kind, shared, ids: items.map((item) => item.requirement.split(" ").at(-1)), content });
    const answers = items.map((item) => ({ item_id: item.item_id, ...(kind === "verify" ? verdictFor(item) : draftFor(item)) }));
    const changed = change(kind, shared, answers, items);
    if (changed) return changed;
    const { item_id: _id, ...single } = answers[0] ?? {};
    return Response.json({ choices: [{ message: { content: JSON.stringify(shared ? { items: answers } : single) } }] });
  };
}
const run = (list = tasks(), extra = {}) => assessTasks(list, {
  requestId: "REQ-1", documents, language: "en", anyQueryFailed: false, ...extra,
});
const alone = (kind) => calls.filter((call) => call.kind === kind && !call.shared).flatMap((call) => call.ids).sort();
const failure = (status) => new Response("{}", { status, headers: { "retry-after": "0" } });

beforeEach(() => {
  delete process.env.COMPLIANCE_ASSESSMENT_BATCH_SIZE;
  delete process.env.COMPLIANCE_ASSESSMENT_CONCURRENCY;
});

test("shared requests give exactly the results of single ones, in plan order, with fewer calls", async () => {
  model();
  const shared = await run();
  const fewer = calls.length;
  // Never more than one document or one kind of check in a request.
  for (const { ids, content } of calls.filter((call) => call.kind === "assess" && call.shared)) {
    assert.ok(ids.length <= 4);
    assert.ok(ids.every((id) => id.startsWith("R")) || ids.every((id) => id.startsWith("clause/")));
    assert.equal(content.split("contract page 1").length, 2, "the document is sent once");
    if (ids[0].startsWith("R")) assert.match(content, /contract page 2/);
  }
  assert.ok(peak <= 3);

  process.env.COMPLIANCE_ASSESSMENT_BATCH_SIZE = "1";
  model();
  const single = await run();
  assert.equal(calls.length, 18);
  assert.ok(fewer <= 8, String(fewer));
  assert.deepEqual(shared, single);
  assert.deepEqual(shared.findings.map((f) => f.finding_id), tasks().map((task) => `F-${task.task_id}`));
  const byId = Object.fromEntries(shared.findings.map((f) => [f.requirement_id, f]));
  assert.deepEqual([byId.R2.status, byId.R2.gap_type], ["non_compliant", "missing_provision"]);
  assert.equal(byId.R3.verification.reason_code, "REVIEWER_DISPUTED");
  assert.equal(byId["clause/S2"].document_evidence[0].page, 2);
});

test("a missing, repeated, unknown or invalid item is asked about alone, the rest are kept", async () => {
  for (const change of [
    (answers) => { answers.splice(1, 1); },
    (answers) => { answers.push(answers[1]); },
    (answers) => { answers[1].item_id = "T99"; },
    (answers) => { answers[1].status = "excellent"; },
    (answers) => { answers[1].regulation_chunk_ids = ["C-R5"]; },
  ]) {
    model((kind, shared, answers) => { if (kind === "assess" && shared && answers.length === 4) change(answers); });
    const result = await run();
    assert.equal(result.findings.length, 9);
    assert.deepEqual(result.failed, []);
    assert.deepEqual(alone("assess"), ["R2", "R7"]);
  }
});

test("an excerpt listed only for another statement cannot be cited", async () => {
  model((kind, shared, answers, items) => {
    if (kind === "assess" && shared && items[0].requirement === "Requirement clause/S1") {
      answers[0].document_evidence_ids = items[1].document_evidence_ids;
    }
  });
  const result = await run([statement("S1", 1), statement("S2", 2)]);
  assert.deepEqual(alone("assess"), ["clause/S1"]);
  assert.deepEqual(result.findings.map((f) => f.document_evidence[0].page), [1, 2]);
});

test("a missing verdict is reviewed alone, and a rejection in a shared review stands", async () => {
  model((kind, shared, answers) => { if (kind === "verify" && shared && answers.length === 4) answers.shift(); });
  const result = await run();
  assert.deepEqual(alone("verify"), ["R1", "R7"]);
  assert.equal(result.findings.find((f) => f.requirement_id === "R3").status, "insufficient_evidence");
  assert.ok(result.findings.every((f) => f.verification));
});

test("an unusable or slow shared reply falls back to single checks", async () => {
  for (const response of [
    () => Response.json({ choices: [{ message: { content: '{"items":[{"item' } }] }),
    () => ({ ok: true, json: async () => { throw new DOMException("slow", "TimeoutError"); } }),
  ]) {
    model((_kind, shared) => (shared ? response() : undefined));
    const result = await run(tasks().slice(0, 2));
    assert.equal(result.findings.length, 2);
    assert.deepEqual(alone("assess"), ["R1", "R2"]);
    assert.equal(calls.filter((call) => call.shared).length, 2);
  }
});

test("an outage is not multiplied by the size of the batch, and creates no finding", async () => {
  model(() => failure(503));
  const result = await run(tasks().slice(0, 4));
  assert.equal(calls.length, 2);
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.failed.map((task) => task.task_id), tasks().slice(0, 4).map((task) => task.task_id));
  assert.deepEqual(result.notAssessed.map((item) => item.reason), Array(4).fill("MODEL_HTTP_503"));
});

test("when only the review fails, the assessment is kept and only the review runs again", async () => {
  model((kind) => (kind === "verify" ? failure(500) : undefined));
  const first = await run(tasks().slice(0, 4));
  assert.deepEqual(first.findings, []);
  assert.ok(first.failed.every((task) => task.evaluated));
  // Never shown as a result: it was not verified.
  assert.ok(first.notAssessed.every((item) => item.reason === "MODEL_HTTP_500"));

  model();
  const second = await run(first.failed);
  assert.deepEqual(calls.map((call) => call.kind), ["verify"]);
  model();
  assert.deepEqual(second.findings, (await run(tasks().slice(0, 4))).findings);
});

test("an interrupted run continues with what it had finished", async () => {
  let kept;
  process.env.COMPLIANCE_ASSESSMENT_CONCURRENCY = "1";
  model();
  const whole = await run(tasks(), {
    onProgress: ({ done, evaluated }) => {
      if (done.size === 4) kept = structuredClone({ done, evaluated });
    },
  });
  assert.equal(kept.done.size, 4);
  model();
  const resumed = await run(tasks(), { resumed: kept });
  assert.deepEqual(resumed, whole);
  assert.ok(!calls.some((call) => call.kind === "assess" && call.ids.some((id) => ["R1", "R2", "R3", "R4"].includes(id))));
});

test("documents too large to share stay within the limit, and nothing is cut", async () => {
  const big = [documents[0], { ...documents[1] }];
  const list = ["A", "B", "C"].map((id) => {
    const task = requirement(id);
    const hit = { ...passage(`C-${id}`), chunk_text: `${id}${"y".repeat(29_000)}` };
    return { ...task, regulation_evidence: [hit], source_evidence: [hit] };
  });
  model();
  const result = await run(list, { documents: big });
  assert.deepEqual(calls.filter((call) => call.kind === "assess").map((call) => call.ids.length).sort(), [1, 2]);
  assert.ok(result.findings.every((finding) => finding.regulation_evidence[0].text.length === 29_001));
});

test("progress counts finished checks, for the running version only", async () => {
  model();
  const seen = [];
  await withRunMetrics({ request: "REQ-1", version: 3 }, () => run(tasks(), {
    onProgress: () => seen.push({ ...progressOf("REQ-1", 3) }),
  }), () => ({}));
  assert.deepEqual(seen[0], { phase: "assessing", done: 0, total: 9 });
  assert.deepEqual(seen.at(-1), { phase: "verifying", done: 9, total: 9 });
  assert.equal(progressOf("REQ-1", 2), null);
});

test("the pool keeps order, respects its limit and starts nothing after a failure", async () => {
  const started = [];
  let running = 0;
  const work = async (n) => {
    started.push(n);
    assert.ok(++running <= 2);
    await new Promise((done) => setTimeout(done, n === 1 ? 15 : 2));
    running--;
    if (n === 3) throw new Error("bug");
    return n * 2;
  };
  assert.deepEqual(await inPool([1, 2, 4], 2, work), [2, 4, 8]);
  await assert.rejects(inPool([3, 1, 2, 4, 5, 6], 2, work), /bug/);
  await new Promise((done) => setTimeout(done, 30));
  assert.ok(!started.includes(5));
});
