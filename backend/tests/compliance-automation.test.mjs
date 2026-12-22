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
    "../assessment/summarizer": "export const validateSummary = () => null; export const generateSummary = () => { throw Error('no summary'); };",
    "./nodes/load-request": "export const loadRequest = () => ({status:'loading_request'});",
    "./nodes/validate-documents":
      "export const validateDocuments = (state) => { globalThis.pinned = state.pinned_paths; return {status:'retrieving_evidence'}; };",
    "./nodes/retrieve-evidence":
      "export const retrieveEvidence = () => ({status:'analyzing', evidence: {issues: ['Source text not found: x'], documents: []}});",
    "./nodes/gap-analysis": "export const gapAnalysis = () => globalThis.assess();",
    "./nodes/validate-findings": "export const validateFindings = (state) => ({status: state.errors.length ? 'failed' : 'completed'});",
    "./nodes/recommendations": "export const generateRecommendations = () => {};",
    "../qa/search": "export const searchRegulations = async () => globalThis.searchHits; export const chunkLayouts = async () => new Map();",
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

    const finding = {
      finding_id: "F-1", requirement_id: "A", requirement: "Yearly review", document_type: "contract",
      verification: { status: "verified", reason_code: null, reason: null },
      grounding: "supported", status: "non_compliant", severity: "high", observation: "Missing", gap: "No yearly review",
      document_evidence: [{ document_type: "contract", document_ref: "REQ-001/contract", page: 1, text: "Excerpt", scope: "clause", boxes: [] }],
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
    const viewed = async (id) => (await db.query(
      "SELECT viewed_version FROM chat_conversations WHERE request_id = $1 AND kind = 'compliance'", [id],
    ))[0]?.viewed_version ?? null;
    const analyses = () => db.query("SELECT * FROM compliance_analysis ORDER BY request_id, analysis_version");

    // The page reads by request number, and no conversation is created.
    globalThis.assess = succeed;
    submit("REQ-001", "v1");
    await runWorkerOnce();
    assert.equal((await chats.listChats()).length, 0);
    let thread = await chat.complianceThread("REQ-001", "en");
    assert.deepEqual([thread.results.length, thread.processing.state, thread.closed], [0, "processing", false]);
    assert.equal((await chat.complianceThread("REQ-003", "en")).closed, true);

    // Not ready, or files that no longer match the report: nothing starts.
    report("REQ-001", "v1", "not_ready");
    await runWorkerOnce();
    thread = await chat.complianceThread("REQ-001", "en");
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
    assert.equal((await chat.complianceThread("REQ-001", "en")).processing.automatic, false);
    await db.query("UPDATE requests SET submitted_at = '2026-01-01T00:00:00Z' WHERE request_id = 'REQ-001'");
    assert.equal((await chat.complianceThread("REQ-001", "en")).processing.automatic, true);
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
    thread = await chat.complianceThread("REQ-001", "en");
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
    assert.equal(await viewed("REQ-001"), null);
    assert.deepEqual(await chat.unreadRequests(), ["REQ-001"]);
    thread = await chat.complianceThread("REQ-001", "en");
    assert.equal(thread.results[0].requirements.find((item) => item.outcome === "gap").assessments[0].detail, "No yearly review");
    assert.deepEqual(thread.results[0].rejected, ["Source text not found: x"]);
    assert.equal(thread.processing, null);
    await chat.markViewed("REQ-001", 7);
    assert.equal(await viewed("REQ-001"), null);
    await chat.markViewed("REQ-001", 1);
    assert.equal(await viewed("REQ-001"), 1);
    assert.deepEqual(await chat.unreadRequests(), []);

    // New files: a new version, and the read mark stays on the old one.
    submit("REQ-001", "v2");
    report("REQ-001", "v2");
    await runWorkerOnce();
    assert.deepEqual([(await analyses()).length, await viewed("REQ-001")], [2, 1]);
    // The conversation row that holds the mark is never listed in the chat.
    assert.equal((await chats.listChats()).length, 0);

    // A failed version is kept and not retried by itself.
    submit("REQ-001", "v3");
    report("REQ-001", "v3");
    globalThis.assess = breaks;
    await runWorkerOnce();
    await runWorkerOnce();
    assert.equal(runs, 3);
    thread = await chat.complianceThread("REQ-001", "en");
    assert.deepEqual(thread.results.map((r) => [r.version, r.status]), [[1, "completed"], [2, "completed"], [3, "failed"]]);
    assert.match(thread.results[2].limitations[0], /model service failed/);
    assert.equal(await assessIfReady("REQ-001", 2), "not-retryable");
    globalThis.assess = succeed;
    assert.equal(await assessIfReady("REQ-001", 3), "assessed");
    assert.equal(runs, 4);

    // A closed request is refused before any version is reserved.
    await db.query("UPDATE requests SET request_status = 'Approved' WHERE request_id = 'REQ-001'");
    assert.equal(await assessIfReady("REQ-001", 4), "not-retryable");
    assert.deepEqual([runs, (await analyses()).length], [4, 4]);
  } finally {
    await bootstrap.end();
    await globalThis.tibyanDb?.end();
    await admin.query("DROP DATABASE " + database);
    await admin.end();
  }
});
