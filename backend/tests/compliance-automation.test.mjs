// The readiness worker and the compliance conversation, on a disposable local
// PostgreSQL (TIBYAN_TEST_PGPORT). Storage, the model, the regulation search
// and the assessment nodes are test doubles: no request leaves the process.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

const SLOTS = ["contract", "risk_assessment", "commercial_registration", "practice_license"];
const sha = (text) => createHash("sha256").update(text).digest("hex");
const rawPath = (id, slot) => `raw/requests/submitted_documents/${id}/${slot}.pdf`;
const pagesPath = (id, slot) => `processed/requests/submitted_documents/${id}/validated/d/h/run/pages.jsonl#${slot}`;

test("automatic assessment and the compliance conversation", { skip: !process.env.TIBYAN_TEST_PGPORT }, async () => {
  const pg = createRequire(new URL("../../frontend/package.json", import.meta.url))("pg");
  const settings = { host: "127.0.0.1", port: Number(process.env.TIBYAN_TEST_PGPORT), user: "postgres", database: "postgres" };
  const admin = new pg.Client(settings);
  await admin.connect();
  const database = "compliance_auto_" + randomUUID().replaceAll("-", "");
  await admin.query("CREATE DATABASE " + database);
  const options = { ...settings, database };
  globalThis.localPg = {
    Pool: class extends pg.Pool { constructor() { super(options); } },
    Client: class extends pg.Client { constructor() { super(options); } },
  };
  // Submitted files and readiness reports, as storage would hold them
  const files = new Map();
  const markers = new Map();
  globalThis.storage = { files, markers };

  const storage = `
    export const readReadinessFile = async (id) => storage.markers.get(id) ?? null;
    export const isExtractedPagesPath = (id, path) => path.includes("/" + id + "/validated/");
    export const readBlob = async (path) => Buffer.from(storage.files.get(path));
    export const complianceFileExists = async () => false;
    export const readComplianceFile = async () => {}, writeComplianceFile = async () => {};`;
  const nothing = "export const logEvent = () => {};";
  loadBackendTs({
    pg: "export const { Client, Pool } = globalThis.localPg;",
    "./logs": nothing, "../logs": nothing, "../../logs": nothing,
    "../azure/storage": storage, "../../azure/storage": storage,
    "../db": "export const {query, transaction, withAnalysisOwner} = globalThis.testDb;",
    "@backend/db": "export const {query, transaction} = globalThis.testDb;",
    "../requests/store": `
      export const documentBlob = async (id, slot) => {
        const path = "raw/requests/submitted_documents/" + id + "/" + slot + ".pdf";
        return storage.files.has(path) ? { path, kind: "pdf" } : null;
      };`,
    "../pdf": "export const renderReportPdf = () => {};",
    "../assessment/summarizer": "export const generateSummary = () => { throw Error('no summary'); };",
    "./nodes/load-request": "export const loadRequest = () => ({status:'loading_request'});",
    "./nodes/validate-documents":
      "export const validateDocuments = (state) => { globalThis.pinned = state.pinned_paths; return {status:'retrieving_evidence'}; };",
    "./nodes/retrieve-evidence":
      "export const retrieveEvidence = () => ({status:'analyzing', evidence: {issues: ['Source text not found: x'], documents: []}});",
    "./nodes/gap-analysis": "export const gapAnalysis = () => globalThis.assess();",
    "./nodes/validate-findings": "export const validateFindings = (state) => ({status: state.errors.length ? 'failed' : 'completed'});",
    "./nodes/recommendations": "export const generateRecommendations = () => {};",
    "../qa/search": "export const searchRegulations = async () => globalThis.searchHits;",
    "../qa/llm": "export const parseJson = JSON.parse; export const chatJson = async (messages) => globalThis.model(messages);",
  });
  Object.assign(process.env, { PGHOST: "127.0.0.1", PGDATABASE: database, PGUSER: "postgres" });
  delete process.env.COMPLIANCE_WORKER_REQUESTS;

  const db = await import("../db.ts");
  globalThis.testDb = db;
  const bootstrap = new pg.Client(options);
  await bootstrap.connect();
  try {
    await bootstrap.query(`DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='tibyan_team')
      THEN CREATE ROLE tibyan_team; END IF; END $$;
      CREATE TYPE request_status AS ENUM ('Pending Review','Approved','Rejected','Needs Adjustment');
      CREATE TABLE requests(request_id text PRIMARY KEY, request_title text, request_status request_status, updated_at timestamptz, submitted_at timestamptz);
      INSERT INTO requests VALUES ('REQ-001','Cloud hosting','Pending Review',now(),'2026-02-01T00:00:00Z'),
        ('REQ-002','Payments','Pending Review',now(),'2026-02-01T00:00:00Z'),
        ('REQ-003','Old','Approved',now(),'2026-02-01T00:00:00Z');`);
    for (const file of ["004_chat_history", "005_request_decisions", "006_chat_documents", "008_compliance", "009_compliance_on_demand"]) {
      await bootstrap.query(await readFile(new URL(`../db/migrations/${file}.sql`, import.meta.url), "utf8"));
    }

    const { runWorkerOnce, assessIfReady } = await import("../compliance-agent/worker.ts");
    const chat = await import("../compliance-agent/chat.ts");
    const chats = await import("../assistant/chats.ts");
    const { answerFromAnalysis } = await import("../compliance-agent/answer.ts");

    const finding = {
      finding_id: "F-1", requirement_id: "A", requirement: "Yearly review", document_type: "contract",
      status: "non_compliant", severity: "high", observation: "Missing", gap: "No yearly review",
      document_evidence: [{ document_type: "contract", document_ref: "REQ-001/contract", page: 1, text: "Excerpt", boxes: [] }],
      regulation_evidence: [{ chunk_id: "C", regulation_id: "R", regulation_title: "Regulation", article_label: "1",
        page_start: 1, page_end: 1, official_source_url: null, text: "Review required" }],
    };
    let runs = 0;
    const succeed = () => { runs++; return { status: "analyzing", findings: [finding] }; };
    const breaks = () => { runs++; return { status: "analyzing", findings: [finding], errors: ["ASSESSMENT_INCOMPLETE"],
      limitations: ["B:contract:MODEL_HTTP_500"] }; };

    const submit = (id, version) => {
      for (const slot of SLOTS) files.set(rawPath(id, slot), `${slot} ${version}`);
    };
    const report = (id, version, status = "ready", run = "1") => markers.set(id, JSON.stringify({
      request_id: id, status, passed_documents: status === "ready" ? 4 : 2, run,
      reasons: status === "ready" ? [] : ["contract:not_passed"],
      documents: SLOTS.map((slot) => ({ slot, source_blob_path: rawPath(id, slot),
        file_sha256: sha(`${slot} ${version}`), output_path: pagesPath(id, slot) })),
    }));
    const chatOf = async (id) => (await chats.listChats()).find((c) => c.requestId === id && c.kind === "compliance");
    const analyses = () => db.query("SELECT * FROM compliance_analysis ORDER BY request_id, analysis_version");

    // Conversations exist before any result, once, and not for closed requests.
    globalThis.assess = succeed;
    submit("REQ-001", "v1");
    await runWorkerOnce();
    await chat.ensureComplianceChats();
    const first = await chatOf("REQ-001");
    assert.equal(first.requestTitle, "Cloud hosting");
    assert.equal(first.latestVersion, null);
    assert.equal(await chatOf("REQ-003"), undefined);
    assert.equal((await chats.listChats()).length, 2);
    let thread = await chat.complianceThread(first.id, "en");
    assert.deepEqual([thread.results.length, thread.processing.state], [0, "processing"]);

    // Not ready, or files that no longer match the report: nothing starts.
    report("REQ-001", "v1", "not_ready");
    await runWorkerOnce();
    thread = await chat.complianceThread(first.id, "en");
    assert.deepEqual(thread.processing, { state: "not_ready", reasons: ["contract:not_passed"], automatic: false });
    report("REQ-001", "other");
    await runWorkerOnce();
    assert.equal((await analyses()).length, 0);

    // A ready request is left alone without a usable activation time, when it
    // was submitted before it, or when it has no submission time.
    report("REQ-001", "v1");
    for (const value of [undefined, "", "soon", "2026-01-01", "2026-01-01T00:00:00", "2026-03-01T00:00:00Z"]) {
      if (value === undefined) delete process.env.COMPLIANCE_WORKER_ACTIVATED_AT;
      else process.env.COMPLIANCE_WORKER_ACTIVATED_AT = value;
      await runWorkerOnce();
    }
    process.env.COMPLIANCE_WORKER_ACTIVATED_AT = "2026-01-01T03:00:00+03:00";
    await db.query("UPDATE requests SET submitted_at = NULL WHERE request_id = 'REQ-001'");
    await runWorkerOnce();
    assert.equal((await analyses()).length, 0);
    // The waiting message promises an assessment only to an eligible request.
    process.env.COMPLIANCE_WORKER_ENABLED = "true";
    assert.equal((await chat.complianceThread(first.id, "en")).processing.automatic, false);
    await db.query("UPDATE requests SET submitted_at = '2026-01-01T00:00:00Z' WHERE request_id = 'REQ-001'");
    assert.equal((await chat.complianceThread(first.id, "en")).processing.automatic, true);
    delete process.env.COMPLIANCE_WORKER_ENABLED;

    // Ready and submitted at the activation time or later: assessed once, with
    // the exact paths the report named.
    let release;
    const hold = new Promise((resolve) => { release = resolve; });
    let started;
    const running = new Promise((resolve) => { started = resolve; });
    globalThis.assess = async () => { started(); await hold; return succeed(); };
    const pass = runWorkerOnce();
    await running;
    thread = await chat.complianceThread(first.id, "en");
    assert.deepEqual(thread.results.map((r) => r.status), ["running"]);
    // A second worker at the same time starts nothing more.
    await runWorkerOnce();
    release();
    await pass;
    assert.equal(runs, 1);
    assert.equal(globalThis.pinned.contract, pagesPath("REQ-001", "contract"));
    globalThis.assess = succeed;
    // Repeated passes, and the same files validated again, reuse the version.
    await runWorkerOnce();
    report("REQ-001", "v1", "ready", "2");
    await runWorkerOnce();
    assert.equal(runs, 1);

    // Unread until viewed; the result names what was not covered.
    let item = await chatOf("REQ-001");
    assert.deepEqual([item.latestVersion, item.viewedVersion], [1, null]);
    thread = await chat.complianceThread(first.id, "en");
    assert.equal(thread.results[0].requirements.find((item) => item.outcome === "gap").assessments[0].detail, "No yearly review");
    assert.deepEqual(thread.results[0].rejected, ["Source text not found: x"]);
    assert.equal(thread.processing, null);
    await chat.markViewed(first.id, 7);
    assert.equal((await chatOf("REQ-001")).viewedVersion, null);
    await chat.markViewed(first.id, 1);
    assert.equal((await chatOf("REQ-001")).viewedVersion, 1);

    // New files: a new version in the same conversation, unread again.
    submit("REQ-001", "v2");
    report("REQ-001", "v2");
    await runWorkerOnce();
    item = await chatOf("REQ-001");
    assert.deepEqual([item.id, item.latestVersion, item.viewedVersion], [first.id, 2, 1]);

    // A failed version is kept and not retried by itself.
    submit("REQ-001", "v3");
    report("REQ-001", "v3");
    globalThis.assess = breaks;
    await runWorkerOnce();
    await runWorkerOnce();
    assert.equal(runs, 3);
    thread = await chat.complianceThread(first.id, "en");
    assert.deepEqual(thread.results.map((r) => [r.version, r.status]), [[1, "completed"], [2, "completed"], [3, "failed"]]);
    assert.match(thread.results[2].limitations[0], /model service failed/);
    assert.equal((await chatOf("REQ-001")).latestVersion, 2);
    assert.equal(await assessIfReady("REQ-001", 2), "not-retryable");
    globalThis.assess = succeed;
    assert.equal(await assessIfReady("REQ-001", 3), "assessed");
    assert.equal(runs, 4);

    // Questions are stored with their version, and only this request's.
    const [v1] = await analyses();
    const turn = { id: randomUUID(), question: "Why?", fileName: null, documents: [], text: "Because",
      sources: [], highlights: [], status: "done", error: null, analysisId: v1.analysis_id };
    const info = { id: first.id, name: null, requestId: "REQ-002", regulationIds: null, documents: [] };
    await chats.saveTurn(info, turn, null);
    assert.equal((await chats.getTurns(first.id))[0].analysisId, v1.analysis_id);
    const other = await chatOf("REQ-002");
    await assert.rejects(chats.saveTurn({ ...info, id: other.id }, { ...turn, id: randomUUID() }, null), /ANALYSIS_NOT_IN_CONVERSATION/);
    await chats.updateChat(info);
    assert.equal((await chats.getTurns(first.id)).length, 1);
    assert.equal((await chatOf("REQ-001")).requestId, "REQ-001");
    await chats.deleteChat(first.id);
    assert.ok(await chatOf("REQ-001"));

    // An answer about version 1 cites its evidence; search results are marked.
    let prompt;
    globalThis.searchHits = [{ chunk_id: "S", regulation_id: "R", regulation_title_ar: null, article_label: "9",
      article_number: null, page_start: 2, page_end: 2, official_source_url: null, chunk_text: "Extra rule",
      final_rank: 1, rrf_score: null, source_blob_path: null, file: null, regions: [] }];
    globalThis.model = (messages) => {
      prompt = messages.at(-1).content;
      return JSON.stringify({ found: true, parts: [
        { kind: "sentence", text: "The contract has no yearly review.", clause_ids: ["C1"], chunk_ids: ["C"] },
        { kind: "sentence", text: "Another rule applies.", clause_ids: [], chunk_ids: ["S", "made-up"] },
      ] });
    };
    const ask = { question: "What is missing?", history: [], language: "en", request_id: "REQ-001",
      regulation_ids: null, documents: [], analysis_id: v1.analysis_id };
    const events = [];
    for await (const event of answerFromAnalysis(ask, new AbortController().signal)) events.push(event);
    const sources = events.find((e) => e.type === "sources").sources;
    assert.deepEqual(sources.map((s) => s.chunk_id), ["C", "S"]);
    assert.match(events.find((e) => e.type === "text").text, /References \[2\] come from an additional regulation search/);
    assert.equal(events.find((e) => e.type === "highlights").highlights[0].status, "non-compliant");
    assert.match(prompt, /^Assessment version 1/);
    assert.equal(events.at(-1).type, "done");
    // Another request cannot read this analysis.
    const refused = [];
    for await (const event of answerFromAnalysis({ ...ask, request_id: "REQ-002" }, new AbortController().signal)) refused.push(event);
    assert.deepEqual(refused.map((e) => e.type), ["error"]);
  } finally {
    await bootstrap.end();
    await globalThis.tibyanDb?.end();
    await admin.query("DROP DATABASE " + database);
    await admin.end();
  }
});
