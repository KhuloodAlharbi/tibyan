// The analysis path of the real graph, with the evaluator and verifier. Only the
// nodes that need the database, storage or retrieval service are replaced, and
// fetch is faked: no request leaves the process.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { loadBackendTs } from "../scripts/load-backend-ts.mjs";
import { upgradeFakeReplies } from "./helpers/model-replies.mjs";

upgradeFakeReplies();

loadBackendTs({
  "../logs": "export const logEvent = () => {};",
  "../../logs": "export const logEvent = () => {};",
  "../db": "export const withAnalysisOwner = () => { throw Error('unused'); }, query = () => { throw Error('unused'); };",
  "./repository": `
    export const executeAnalysis = (input, again, assess) => assess("A-1");
    export const completedAnalysis = () => {}, hasReportPdf = () => {}, rewriteNarrative = () => {};`,
  "./nodes/load-request": "export const loadRequest = () => ({status:'loading_request'});",
  "./nodes/validate-documents":
    "export const validateDocuments = () => globalThis.fixture.documents;",
  "./nodes/retrieve-evidence":
    "export const retrieveEvidence = () => ({status:'analyzing', evidence: globalThis.fixture.evidence});",
  "./nodes/saved-report": `
    export const loadSavedAnalysis = () => {}, prepareSavedReport = () => {}, renderSavedReport = () => {};`,
});
process.env.LLM_API_KEY = "test-only";
const { runComplianceAgent } = await import("../compliance-agent/graph.ts");

const chunk = {
  chunk_id: "C", regulation_id: "R", regulation_title_ar: null, article_label: "1",
  article_number: "1", page_start: 1, page_end: 1, official_source_url: null,
  version_status: "current", chunk_text: "Review is required", metadata: null,
  rank: 1, final_rank: 1,
};
const TYPES = ["contract", "risk_assessment", "commercial_registration", "practice_license"];

/** Requirement "ALPHA" applies to the contract, "BETA" to the risk assessment. */
function fixture({ betaSearchError = null } = {}) {
  const requirements = [["ALPHA", "contract"], ["BETA", "risk_assessment"]].map(([id, type]) => ({
    requirement_id: id, text: `${id} requirement`, document_types: [type],
    source_text: "Review is required", source_chunk_ids: ["C"],
  }));
  return {
    documents: {
      status: "retrieving_evidence",
      documents: [],
      document_contents: TYPES.map((type) => ({
        ref: `REQ-001/${type}`, problem: null, cut: false,
        pages: [{ page: 1, text: "A yearly review exists", blocks: [] }],
      })),
    },
    evidence: {
      regulation_id: "SAMA-OUTSOURCING-REQUIRED-DOCUMENTS", issues: [], requirements,
      documents: TYPES.map((type, index) => {
        const own = requirements.filter((r) => r.document_types.includes(type));
        return {
          document_id: `doc-${index}`, document_type: type, clauses: [], issues: [],
          requirement_ids: own.map((r) => r.requirement_id),
          retrievals: own.map((r) => {
            const error = r.requirement_id === "BETA" ? betaSearchError : null;
            return {
              query_id: `q-${r.requirement_id}`,
              query: { query: r.text, origins: [{ document_id: `doc-${index}`, path: "requirement", clause_id: null, requirement_id: r.requirement_id }] },
              results: error ? [] : [chunk], seconds: 0, error,
            };
          }),
        };
      }),
    },
  };
}

const assessment = (status = "compliant") => JSON.stringify({
  grounding: "supported", status, severity: null, observation: "Observed", gap: null,
  document_evidence_ids: ["D-1"], regulation_chunk_ids: ["C"],
});
const verdict = (supported = true) => JSON.stringify({
  requirement: { passed: true, reason: "ok" }, status: { passed: supported, reason: "checked" },
  gap: { passed: true, reason: "ok" }, severity: { passed: true, reason: "ok" },
  applicability: { passed: true, reason: "ok" },
  materiality: { passed: true, reason: "ok" },
});
const reply = (content) => new Response(JSON.stringify({ choices: [{ message: { content } }] }));
const httpError = (status) => new Response("{}", { status, headers: { "retry-after": "0" } });

let calls;
/** answer(kind, requirement, callNumber) -> Response, or undefined for a good reply */
function model(answer = () => undefined) {
  calls = [];
  globalThis.fetch = async (_url, { body }) => {
    const request = JSON.parse(body);
    // The final assessment is written afterwards; its own tests cover it.
    if (request.response_format.json_schema.name === "final_assessment") return reply("{}");
    const kind = request.response_format.json_schema.name === "finding_verification" ? "verify" : "assess";
    const requirement = request.messages[1].content.includes("BETA") ? "BETA" : "ALPHA";
    calls.push(`${kind}:${requirement}`);
    const number = calls.filter((call) => call === `${kind}:${requirement}`).length;
    return answer(kind, requirement, number) ?? reply(kind === "verify" ? verdict() : assessment());
  };
}
const run = () => runComplianceAgent({ request_id: "REQ-001", language: "en" });
const count = (call) => calls.filter((item) => item === call).length;

/** BETA failed technically: the run failed, and only ALPHA's finding is kept. */
function assertBetaNotAssessed(state, code) {
  assert.equal(state.status, "failed");
  assert.deepEqual(state.errors, ["ASSESSMENT_INCOMPLETE"]);
  assert.deepEqual(state.findings.map((f) => f.requirement_id), ["ALPHA"]);
  assert.equal(state.findings[0].status, "compliant");
  assert.ok(state.limitations.includes(`BETA:risk_assessment:${code}`), state.limitations.join());
}

beforeEach(() => { globalThis.fixture = fixture(); });

test("the first assessment checks a contract clause against its own retrieved article", async () => {
  const doc = globalThis.fixture.evidence.documents[0];
  doc.clauses = [{ clause_id: "K1", text: "A yearly review exists", page_number: 1 },
    { clause_id: "K2", text: "No passage retrieved", page_number: 2 }];
  doc.retrievals.push({ query_id: "q-clause", seconds: 0, error: null,
    query: { query: "review frequency", origins: [{ document_id: doc.document_id, path: "clause", clause_id: "K1" }] },
    results: [{ ...chunk, chunk_id: "MONTHLY", article_label: "Article 8", chunk_text: "Review monthly" }] });
  model();
  const usual = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const input = JSON.parse(options.body);
    if (input.messages[0].content.includes("STEP 1 - DOCUMENT SUPPORT")) {
      assert.match(input.messages[1].content, /Review monthly/);
      return reply(JSON.stringify({ grounding: "supported", status: "non_compliant", severity: "medium", observation: "Review is yearly.",
        gap: "The article requires monthly review.", document_evidence_ids: ["D-1"], regulation_chunk_ids: ["MONTHLY"] }));
    }
    return usual(url, options);
  };
  const state = await run();
  assert.equal(state.status, "completed");
  const checked = state.findings.find((f) => f.requirement_id === "clause/K1");
  assert.equal(checked.verification.status, "verified");
  assert.equal(checked.status, "non_compliant");
  assert.equal(checked.document_evidence[0].page, 1);
  assert.equal(checked.document_evidence[0].scope, "clause");
  assert.deepEqual(checked.regulation_evidence.map((e) => e.article_label), ["Article 8"]);
  assert.equal(state.findings.find((f) => f.requirement_id === "clause/K2").status, "insufficient_evidence");
  const { coverageSummary, requirementResults } = await import("../compliance-agent/coverage.ts");
  assert.equal(coverageSummary(requirementResults(state.findings, undefined, [])).applicable, 2);
});

test("failed statement extraction retains other valid findings but cannot complete or selectively retry", async () => {
  globalThis.fixture.evidence.documents[0].issues.push("CLAUSE_EXTRACTION_FAILED");
  model();
  const state = await run();
  assert.equal(state.status, "failed");
  assert.deepEqual(state.errors, ["ASSESSMENT_INCOMPLETE"]);
  assert.equal(state.findings.length, 2);
  assert.equal(state.retry, null);
});

test("a working model completes, with no report or summary", async () => {
  model();
  const state = await run();
  assert.equal(state.status, "completed");
  assert.equal(state.findings.length, 2);
  assert.equal(state.report, null);
  assert.equal(calls.length, 4);
});

test("semantic statement checks cover every document, cite original pages, and cannot establish an unsupported fact", async () => {
  const docs = globalThis.fixture.evidence.documents;
  const text = ["Review every twelve months", "High impact and low probability", "The firm has a registered capital of 100", "The licence permits all activities"];
  for (const [i, doc] of docs.entries()) {
    doc.clauses = [{ clause_id: `S${i}`, text: text[i], page_number: 1, page_numbers: i === 1 ? [1, 2] : [1] }];
    doc.retrievals.push({ query_id: `q-S${i}`, seconds: 0, error: null,
      query: { query: `regulation for statement ${i}`, origins: [{ document_id: doc.document_id, path: "clause", clause_id: `S${i}` }] },
      results: [{ ...chunk, chunk_id: `R${i}`, article_label: "Article 8", chunk_text: "Synthetic regulatory rule" }] });
  }
  const actual = globalThis.fixture.documents.document_contents;
  actual[1].pages = [{ page: 1, text: "Impact: severe", blocks: [] }, { page: 2, text: "Likelihood: remote", blocks: [] }];
  actual[2].pages = [{ page: 1, text: "Capital: 100 monetary units", blocks: [] }];
  actual[3].pages = [{ page: 1, text: "Licence restricted to one activity", blocks: [] }];
  model();
  const usual = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const input = JSON.parse(options.body);
    if (input.messages[0].content.includes("STEP 1 - DOCUMENT SUPPORT")) {
      const match = /clause\/S(\d)/.exec(input.messages[1].content);
      assert.ok(match);
      const i = Number(match[1]);
      assert.match(input.messages[1].content, new RegExp(actual[i].pages[0].text));
      if (i === 1) assert.match(input.messages[1].content, /Likelihood: remote/);
      return reply(JSON.stringify({ grounding: null, statement_support: i === 3 ? "not_found" : "supported", status: "non_compliant", severity: "medium", observation: "Synthetic observation", gap: "Synthetic gap", document_evidence_ids: i === 1 ? ["D-1", "D-2"] : ["D-1"], regulation_chunk_ids: [`R${i}`] }));
    }
    return usual(url, options);
  };
  const state = await run();
  assert.equal(state.status, "completed");
  const statements = state.findings.filter((f) => f.requirement_id.startsWith("clause/"));
  assert.equal(statements.length, 4);
  assert.deepEqual(statements.map((f) => f.document_type), TYPES);
  assert.deepEqual(statements[1].document_evidence.map((e) => [e.page, e.text, e.scope]), [[1, "Impact: severe", "page"], [2, "Likelihood: remote", "page"]]);
  assert.equal(statements[0].document_evidence[0].text, "A yearly review exists");
  assert.equal(statements[3].status, "insufficient_evidence");
  assert.equal(statements[3].gap, null);
  assert.match(statements[3].observation, /CLAUSE_SOURCE_UNCONFIRMED/);
});

for (const stage of ["assess", "verify"]) {
  test(`${stage}: a provider outage fails the run and creates no finding`, async () => {
    model((kind, requirement) => kind === stage && requirement === "BETA" ? httpError(500) : undefined);
    assertBetaNotAssessed(await run(), "MODEL_HTTP_500");
    assert.equal(count(`${stage}:BETA`), 2);
  });

  test(`${stage}: unusable output, once retried, then fails the run`, async () => {
    model((kind, requirement) => kind === stage && requirement === "BETA" ? reply("not json") : undefined);
    assertBetaNotAssessed(await run(), "MODEL_INVALID_OUTPUT");
    assert.equal(count(`${stage}:BETA`), 2);
  });

  test(`${stage}: a timeout fails the run`, async () => {
    model((kind, requirement) => kind === stage && requirement === "BETA"
      ? { ok: true, json: async () => { throw new DOMException("slow", "TimeoutError"); } }
      : undefined);
    assertBetaNotAssessed(await run(), "MODEL_TIMEOUT");
    assert.equal(count(`${stage}:BETA`), 2);
  });

  test(`${stage}: one temporary error is retried and the run completes`, async () => {
    model((kind, requirement, number) => kind === stage && requirement === "BETA" && number === 1 ? httpError(429) : undefined);
    assert.equal((await run()).status, "completed");
  });
}

test("an error that retrying cannot fix is asked once", async () => {
  model(() => httpError(401));
  const state = await run();
  assert.equal(state.status, "failed");
  assert.deepEqual(state.findings, []);
  assert.deepEqual(calls.sort(), ["assess:ALPHA", "assess:BETA"]);
});

test("genuine insufficient evidence is a finding, and the run completes", async () => {
  model((kind) => kind === "assess" ? reply(assessment("insufficient_evidence")) : undefined);
  const state = await run();
  assert.equal(state.status, "completed");
  assert.deepEqual(state.findings.map((f) => f.status), ["insufficient_evidence", "insufficient_evidence"]);
});

test("a finding the verifier rejects is downgraded, and the run completes", async () => {
  model((kind) => kind === "verify" ? reply(verdict(false)) : undefined);
  const state = await run();
  assert.equal(state.status, "completed");
  assert.equal(state.findings[0].status, "insufficient_evidence");
});

test("a failed search is a technical failure, not missing evidence", async () => {
  globalThis.fixture = fixture({ betaSearchError: "Hybrid search failed" });
  model();
  assertBetaNotAssessed(await run(), "RETRIEVAL_FAILED");
  assert.equal(count("assess:BETA"), 0);
});

test("a document over the limit is reported as a limitation", async () => {
  globalThis.fixture.documents.document_contents[1].pages[0].text = "x".repeat(60_001);
  model();
  const state = await run();
  assert.equal(state.status, "completed");
  assert.ok(state.limitations.includes("BETA:risk_assessment:CONTEXT_LIMIT_EXCEEDED"));
  assert.equal(count("assess:BETA"), 0);
});
