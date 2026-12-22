// Offline tests for the executive summary: error classification, retries,
// backoff, verification and the input size limit. No request leaves the machine:
// fetch is replaced and the settings below are fake.
// Run from the project root: node --test backend/tests/report-summary.test.mjs

import assert from "node:assert/strict";
import { beforeEach, describe, mock, test } from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

process.env.LLM_API_KEY = "test-key-never-sent";
process.env.LLM_BASE_URL = "http://llm.invalid/v1";

// Keep test events out of the real log files.
loadBackendTs({
  "../../logs": "export async function logEvent(...a) { globalThis.logs.push(a); }",
  "../logs": "export async function logEvent(...a) { globalThis.logs.push(a); }",
});
const { chatJson, ChatModelError } = await import("../qa/llm.ts");
const { buildSummaryInput, classifyFailure, generateSummary } = await import(
  "../compliance-agent/assessment/summarizer.ts"
);

const GOOD = "توجد فجوات عالية الخطورة تتعلق بحق البنك في التدقيق، ولا تزال بعض المتطلبات غير محسومة.";
const VERDICT = {
  statuses_preserved: true,
  severity_preserved: true,
  nothing_new: true,
  no_recommendations: true,
  unresolved_not_violations: true,
};

// ---- fake provider ----------------------------------------------------------

/** Every request sent, and what to answer, in order. The last answer repeats. */
let sent = [];
let replies = { writer: [], verifier: [] };
let waits = [];

const wait = async (ms) => void waits.push(ms);
const content = (text) => Response.json({ choices: [{ message: { content: text } }] });
const written = (text = GOOD) => () => content(JSON.stringify({ executive_summary: text }));
const verdict = (overrides = {}) => () => content(JSON.stringify({ ...VERDICT, ...overrides }));
const raw = (text) => () => content(text);
const http = (status, { code, headers, body } = {}) => () =>
  new Response(body ?? JSON.stringify({ error: { code, message: "secret-detail sk-abc" } }), { status, headers });
const connection = (code) => () => {
  throw new TypeError("fetch failed", { cause: { code } });
};
/** Behaves like a request whose time limit has passed. */
const timeout = (signal) => {
  signal.throwIfAborted();
  assert.fail("the timeout signal was not set");
};
const expireAtOnce = () => mock.method(AbortSignal, "timeout", () =>
  AbortSignal.abort(new DOMException("timed out", "TimeoutError")));

globalThis.fetch = async (url, init) => {
  assert.equal(url, "http://llm.invalid/v1/chat/completions");
  const body = JSON.parse(init.body);
  const kind = body.response_format.json_schema?.name === "summary_verification" ? "verifier" : "writer";
  const nth = sent.filter((request) => request.kind === kind).length;
  sent.push({ kind, messages: body.messages });
  const queue = replies[kind];
  assert.ok(queue.length, `unexpected ${kind} request`);
  return queue[Math.min(nth, queue.length - 1)](init.signal);
};

const finding = (n, status = "non_compliant", gap = "لا يوجد بند تدقيق صريح.") => ({
  finding_id: `F-${n}`,
  requirement_id: `R${n}`,
  requirement: "حق البنك في التدقيق على أعمال مقدم الخدمة",
  document_type: "contract",
  status,
  severity: status === "non_compliant" ? "high" : null,
  observation: "ملاحظة",
  gap: status === "non_compliant" ? gap : null,
  document_evidence: [],
  regulation_evidence: [],
});
const FINDINGS = [finding(1), finding(2, "insufficient_evidence")];

const run = ({ writer = [written()], verifier = [verdict()], verify = false, findings = FINDINGS } = {}) => {
  replies = { writer, verifier };
  process.env.REPORT_LLM_VERIFICATION_ENABLED = String(verify);
  return generateSummary(findings, "ar", false, wait);
};
const count = (kind) => sent.filter((request) => request.kind === kind).length;
const lastPrompt = (kind) => sent.filter((request) => request.kind === kind).at(-1).messages.at(-1).content;

beforeEach(() => {
  sent = [];
  waits = [];
  globalThis.logs = [];
});

// ---- classification ---------------------------------------------------------

describe("classification", () => {
  const api = (status, details = {}) => new ChatModelError("x", { status, ...details });
  for (const [label, error, code, retryInMs] of [
    ["429 rate limit", api(429), "HTTP_429", 2000],
    ["500", api(500), "HTTP_500", 2000],
    ["502", api(502), "HTTP_502", 2000],
    ["503", api(503), "HTTP_503", 2000],
    ["504", api(504), "HTTP_504", 2000],
    ["400", api(400), "HTTP_400", null],
    ["401", api(401), "HTTP_401", null],
    ["403", api(403), "HTTP_403", null],
    ["404", api(404), "HTTP_404", null],
    ["413", api(413), "HTTP_413", null],
    ["422", api(422), "HTTP_422", null],
    ["insufficient quota", api(429, { providerCode: "insufficient_quota" }), "QUOTA_EXCEEDED", null],
    ["billing limit", api(429, { providerCode: "billing_hard_limit_reached" }), "QUOTA_EXCEEDED", null],
    ["context limit", api(400, { providerCode: "context_length_exceeded" }), "CONTEXT_EXCEEDED", null],
    ["Retry-After within limit", api(429, { retryAfterMs: 10_000 }), "HTTP_429", 10_000],
    ["Retry-After too long", api(429, { retryAfterMs: 10_001 }), "HTTP_429", null],
    ["temporary network", new ChatModelError("x", { transient: true }), "NETWORK", 2000],
    ["permanent network", new ChatModelError("x"), "NETWORK", null],
    ["timeout", new DOMException("t", "TimeoutError"), "TIMEOUT", 2000],
    ["connection cut mid-reply", new TypeError("terminated"), "NETWORK", 2000],
    ["unknown", new Error("bug"), "FAILED", null],
  ]) {
    test(label, () => {
      assert.deepEqual(classifyFailure(error, "GENERATION"), { code: `SUMMARY_GENERATION_${code}`, retryInMs });
    });
  }
});

// ---- retry counts and backoff -----------------------------------------------

describe("API and network failures", () => {
  for (const [label, reply, code] of [
    ["401", http(401), "SUMMARY_GENERATION_HTTP_401"],
    ["400", http(400), "SUMMARY_GENERATION_HTTP_400"],
    ["quota", http(429, { code: "insufficient_quota" }), "SUMMARY_GENERATION_QUOTA_EXCEEDED"],
    ["context limit", http(400, { code: "context_length_exceeded" }), "SUMMARY_GENERATION_CONTEXT_EXCEEDED"],
    ["host not found", connection("ENOTFOUND"), "SUMMARY_GENERATION_NETWORK"],
  ]) {
    test(`${label}: one request, no wait`, async () => {
      assert.deepEqual(await run({ writer: [reply] }), { text: null, error: code });
      assert.equal(sent.length, 1);
      assert.deepEqual(waits, []);
    });
  }

  for (const [label, reply, code] of [
    ["429", http(429), "SUMMARY_GENERATION_HTTP_429"],
    ["503", http(503), "SUMMARY_GENERATION_HTTP_503"],
    ["HTML error page", http(502, { body: "<html>bad gateway</html>" }), "SUMMARY_GENERATION_HTTP_502"],
    // The shared client would normally resend this itself, making 4 requests.
    ["connection reset", connection("ECONNRESET"), "SUMMARY_GENERATION_NETWORK"],
  ]) {
    test(`${label}: exactly two requests, 2 s apart`, async () => {
      assert.deepEqual(await run({ writer: [reply] }), { text: null, error: code });
      assert.equal(sent.length, 2);
      assert.deepEqual(waits, [2000]);
    });
  }

  test("timeout: exactly two requests, 2 s apart", async () => {
    const timer = expireAtOnce();
    try {
      assert.deepEqual(await run({ writer: [timeout] }), { text: null, error: "SUMMARY_GENERATION_TIMEOUT" });
      assert.equal(sent.length, 2);
      assert.deepEqual(waits, [2000]);
    } finally {
      timer.mock.restore();
    }
  });

  test("the second attempt can succeed, with the same prompt", async () => {
    assert.deepEqual(await run({ writer: [http(500), written()] }), { text: GOOD, error: null });
    assert.deepEqual(sent[1].messages, sent[0].messages);
  });

  test("Retry-After in seconds is used", async () => {
    await run({ writer: [http(429, { headers: { "retry-after": "7" } }), written()] });
    assert.deepEqual(waits, [7000]);
  });

  test("Retry-After as a date is used", async () => {
    const date = new Date(Date.now() + 5000).toUTCString();
    await run({ writer: [http(503, { headers: { "retry-after": date } }), written()] });
    assert.ok(waits[0] > 3000 && waits[0] <= 5000, String(waits[0]));
  });

  test("a long Retry-After falls back at once", async () => {
    const result = await run({ writer: [http(429, { headers: { "retry-after": "60" } })] });
    assert.equal(result.error, "SUMMARY_GENERATION_HTTP_429");
    assert.equal(sent.length, 1);
    assert.deepEqual(waits, []);
  });

  test("missing API key: no request", async () => {
    delete process.env.LLM_API_KEY;
    try {
      assert.equal((await run()).error, "SUMMARY_NOT_CONFIGURED");
      assert.equal(sent.length, 0);
    } finally {
      process.env.LLM_API_KEY = "test-key-never-sent";
    }
  });
});

describe("invalid output", () => {
  for (const [label, reply, code, reason] of [
    ["not JSON", raw("oops"), "SUMMARY_INVALID_OUTPUT", /requested JSON object/],
    ["empty reply", raw(""), "SUMMARY_INVALID_OUTPUT", /requested JSON object/],
    ["extra field", raw(JSON.stringify({ executive_summary: GOOD, x: 1 })), "SUMMARY_INVALID_OUTPUT", /JSON object/],
    ["invented number", written(`${GOOD} خلال 90 يوماً.`), "SUMMARY_UNSUPPORTED_NUMBER", /number that is not/],
    ["citation", written(`${GOOD} وفق المادة الخامسة.`), "SUMMARY_CONTAINS_CITATION", /cites an article/],
    ["recommendation", written(`${GOOD} نوصي بتعديل العقد.`), "SUMMARY_CONTAINS_RECOMMENDATION", /recommends/],
    ["decision", written(`${GOOD} نرفض الطلب.`), "SUMMARY_CONTAINS_DECISION", /approves or rejects/],
    ["internal code", written(`${GOOD} non_compliant`), "SUMMARY_CONTAINS_CODE", /internal code/],
    ["wrong language", written("The audit rights are missing."), "SUMMARY_WRONG_LANGUAGE", /requested language/],
  ]) {
    test(`${label}: one corrective retry naming the problem`, async () => {
      assert.deepEqual(await run({ writer: [reply] }), { text: null, error: code });
      assert.equal(sent.length, 2);
      assert.match(lastPrompt("writer"), reason);
      // Bad output is not a provider problem, so there is nothing to wait for.
      assert.deepEqual(waits, []);
    });
  }

  test("the corrected reply is accepted", async () => {
    assert.deepEqual(await run({ writer: [raw("oops"), written()] }), { text: GOOD, error: null });
    assert.equal(sent[1].messages.at(-2).content, "oops");
  });

  test("an API failure and a bad reply share the two attempts", async () => {
    const result = await run({ writer: [http(500), raw("oops")] });
    assert.equal(result.error, "SUMMARY_INVALID_OUTPUT");
    assert.equal(sent.length, 2);
  });
});

// ---- verification -----------------------------------------------------------

describe("verification", () => {
  test("off: no verification request", async () => {
    await run();
    assert.equal(count("verifier"), 0);
  });

  test("on: one request each when it passes", async () => {
    assert.deepEqual(await run({ verify: true }), { text: GOOD, error: null });
    assert.deepEqual([count("writer"), count("verifier")], [1, 1]);
  });

  test("temporary failure: only verification is retried", async () => {
    const result = await run({ verify: true, verifier: [http(503), verdict()] });
    assert.deepEqual(result, { text: GOOD, error: null });
    assert.deepEqual([count("writer"), count("verifier")], [1, 2]);
    assert.deepEqual(waits, [2000]);
  });

  test("permanent failure: fails closed without rewriting", async () => {
    const result = await run({ verify: true, verifier: [http(401)] });
    assert.deepEqual(result, { text: null, error: "SUMMARY_VERIFICATION_HTTP_401" });
    assert.deepEqual([count("writer"), count("verifier")], [1, 1]);
  });

  test("invalid verdict: only verification is retried", async () => {
    const result = await run({ verify: true, verifier: [raw("{}")] });
    assert.deepEqual(result, { text: null, error: "SUMMARY_VERIFICATION_INVALID_OUTPUT" });
    assert.deepEqual([count("writer"), count("verifier")], [1, 2]);
    assert.match(lastPrompt("verifier"), /five true or false/);
  });

  test("rejected summary: rewritten once with the reason, then verified", async () => {
    const verifier = [verdict({ severity_preserved: false }), verdict()];
    assert.deepEqual(await run({ verify: true, verifier }), { text: GOOD, error: null });
    assert.deepEqual([count("writer"), count("verifier")], [2, 2]);
    assert.match(lastPrompt("writer"), /changes a severity/);
  });

  test("always rejected: at most two requests each", async () => {
    const result = await run({ verify: true, verifier: [verdict({ nothing_new: false })] });
    assert.deepEqual(result, { text: null, error: "SUMMARY_VERIFICATION_REJECTED" });
    assert.deepEqual([count("writer"), count("verifier")], [2, 2]);
  });

  test("no verification attempts left: no pointless rewrite", async () => {
    const verifier = [http(500), verdict({ nothing_new: false })];
    const result = await run({ verify: true, verifier });
    assert.equal(result.error, "SUMMARY_VERIFICATION_REJECTED");
    assert.deepEqual([count("writer"), count("verifier")], [1, 2]);
  });
});

// ---- input size -------------------------------------------------------------

describe("input size limit", () => {
  /** Findings whose summary input is exactly this many characters. */
  const sized = (chars) => {
    const base = JSON.stringify(buildSummaryInput([finding(1, "non_compliant", "")], "ar", false)).length;
    const findings = [finding(1, "non_compliant", "ب".repeat(chars - base))];
    assert.equal(JSON.stringify(buildSummaryInput(findings, "ar", false)).length, chars);
    return findings;
  };

  for (const chars of [59_999, 60_000]) {
    test(`${chars} characters are sent in full`, async () => {
      const result = await run({ findings: sized(chars) });
      assert.equal(result.error, null);
      assert.equal(sent[0].messages[1].content.length, chars);
    });
  }

  test("60,001 characters: no request, nothing cut", async () => {
    const result = await run({ findings: sized(60_001) });
    assert.deepEqual(result, { text: null, error: "SUMMARY_INPUT_TOO_LARGE" });
    assert.equal(sent.length, 0);
    assert.deepEqual(globalThis.logs[0], ["llm", "report.summary.input", { chars: 60_001, limit: 60_000 }]);
  });
});

// ---- shared client and logs -------------------------------------------------

describe("shared chat client", () => {
  const call = () => chatJson([{ role: "user", content: "hi" }]);

  test("other callers still get one automatic reconnect", async () => {
    replies = { writer: [connection("ECONNRESET")] };
    await assert.rejects(call, { name: "Error", message: "Chat model connection failed (ECONNRESET)" });
    assert.equal(sent.length, 2);
  });

  test("error messages are unchanged and only known codes are kept", async () => {
    replies = { writer: [http(429, { code: "sk-abcdefghijklmnop" })] };
    await assert.rejects(call, (error) => {
      assert.equal(error.name, "Error");
      assert.equal(error.message, "Chat model returned HTTP 429");
      assert.equal(error.providerCode, undefined);
      assert.doesNotMatch(JSON.stringify(error), /sk-|secret-detail|test-key|llm\.invalid/);
      return true;
    });
    assert.equal(sent.length, 1);
  });

  test("summary logs hold codes and counts only", async () => {
    await run({ writer: [http(500)] });
    assert.doesNotMatch(JSON.stringify(globalThis.logs), /sk-|secret-detail|test-key|llm\.invalid|التدقيق/);
  });
});
