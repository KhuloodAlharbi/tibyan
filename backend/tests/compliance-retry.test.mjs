// Selective retry, through the real graph, repository and locks, on a disposable
// local PostgreSQL (TIBYAN_TEST_PGPORT). The model, the retrieval service,
// storage and document loading are test doubles: no request leaves the process.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

const TYPES = ["contract", "risk_assessment", "commercial_registration", "practice_license"];

test("selective retry", { skip: !process.env.TIBYAN_TEST_PGPORT }, async (t) => {
  const pg = createRequire(new URL("../../frontend/package.json", import.meta.url))("pg");
  const settings = { host: "127.0.0.1", port: Number(process.env.TIBYAN_TEST_PGPORT), user: "postgres", database: "postgres" };
  const admin = new pg.Client(settings);
  await admin.connect();
  const database = "compliance_retry_" + randomUUID().replaceAll("-", "");
  await admin.query("CREATE DATABASE " + database);
  const options = { ...settings, database };
  globalThis.localPg = {
    Pool: class extends pg.Pool { constructor() { super(options); } },
    Client: class extends pg.Client { constructor() { super(options); } },
  };
  const stored = new Map();
  globalThis.stored = stored;

  const storage = `
    export const complianceFileExists = async (path) => stored.has(path);
    export const readComplianceFile = async (path) => stored.get(path);
    export const writeComplianceFile = async (path, body) => { stored.set(path, body); };`;
  const nothing = "export const logEvent = () => {};";
  loadBackendTs({
    pg: "export const { Client, Pool } = globalThis.localPg;",
    "./logs": nothing, "../logs": nothing, "../../logs": nothing,
    "../azure/storage": storage, "../../azure/storage": storage,
    "../db": "export const {query, transaction, withAnalysisOwner} = globalThis.testDb;",
    "./readiness": "export const activatedAt = () => null, checkReadiness = () => {}, workerEnabled = () => false;",
    "../pdf": "export const renderReportPdf = async (report) => { globalThis.rendered = report; return Buffer.from('%PDF'); };",
    "../assessment/summarizer": "export const validateSummary = () => null; export const generateSummary = async () => ({text: null, error: 'SUMMARY_TEST'});",
    "./nodes/load-request": "export const loadRequest = () => ({status:'loading_request'});",
    "./nodes/validate-documents": "export const validateDocuments = () => globalThis.documents();",
  });
  Object.assign(process.env, {
    PGHOST: "127.0.0.1", PGDATABASE: database, PGUSER: "postgres", LLM_API_KEY: "test-only", LLM_MODEL: "model-a",
  });

  const chunk = {
    chunk_id: "C", regulation_id: "R", regulation_title_ar: "Regulation", article_label: "1",
    article_number: "1", page_start: 1, page_end: 1, official_source_url: null,
    version_status: "current", chunk_text: "Review is required", metadata: null, rank: 1, final_rank: 1,
  };

  // What the outside world currently holds; each test starts from the same.
  let world;
  const fresh = () => ({
    identity: "files-1", text: "A yearly review exists", retrieval: "service-1",
    betaSearchFails: false, rerunFails: false, betaModelFails: false, betaReviewFails: false,
    onAssess: null, onText: null, calls: [],
  });
  globalThis.documents = () => ({
    status: "retrieving_evidence",
    documents: TYPES.map((type) => ({ document_type: type, status: "ready", pages_read: 1, reason: null })),
    document_paths: Object.fromEntries(TYPES.map((type) => [type, `processed/${type}/pages.jsonl`])),
    document_contents: TYPES.map((type) => ({
      ref: `${world.request}/${type}`, problem: null, cut: false, pages: [{ page: 1, text: world.text, blocks: [] }],
    })),
  });

  function retrieval() {
    const requirements = [["ALPHA", "contract"], ["BETA", "risk_assessment"], ["LETTER", "other"]].map(([id, type]) => ({
      requirement_id: id, text: `${id} requirement`, document_types: [type],
      source_text: "Review is required", source_chunk_ids: ["C"],
    }));
    return {
      regulation_id: "SAMA-OUTSOURCING-REQUIRED-DOCUMENTS", issues: [], requirements,
      documents: TYPES.map((type, index) => {
        const own = requirements.filter((r) => r.document_types.includes(type));
        return {
          document_id: `doc-${index}`, document_type: type, clauses: [], issues: [],
          requirement_ids: own.map((r) => r.requirement_id),
          retrievals: own.map((r) => {
            const error = r.requirement_id === "BETA" && world.betaSearchFails ? "Hybrid search failed" : null;
            return {
              query_id: `q-${r.requirement_id}`,
              query: { query: r.text, origins: [{ document_id: `doc-${index}`, path: "requirement", clause_id: null, requirement_id: r.requirement_id }] },
              results: error ? [] : [chunk], seconds: 0, error,
            };
          }),
        };
      }),
    };
  }

  const yes = { passed: true, reason: "ok" };
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname;
    if (path === "/health") {
      return world.retrieval ? Response.json({ status: "ok", compliance_fingerprint: world.retrieval }) : new Response(null, { status: 503 });
    }
    if (path === "/compliance/retrieve") {
      world.calls.push("retrieve-all");
      return Response.json(retrieval());
    }
    if (path === "/retrieve") {
      world.calls.push(`search:${JSON.parse(init.body).question}`);
      return world.rerunFails ? new Response(null, { status: 500 }) : Response.json({ hits: [chunk] });
    }
    const request = JSON.parse(init.body);
    // The final assessment is written afterwards; its own tests cover it.
    if (request.response_format.json_schema.name === "final_assessment") {
      world.calls.push("text");
      await world.onText?.();
      return Response.json({ choices: [{ message: { content: "{}" } }] });
    }
    const kind = request.response_format.json_schema.name === "finding_verification" ? "verify" : "assess";
    const requirement = request.messages[1].content.includes("BETA") ? "BETA" : "ALPHA";
    world.calls.push(`${kind}:${requirement}`);
    if (kind === "assess") await world.onAssess?.(requirement);
    if (requirement === "BETA" && (world.betaModelFails || (world.betaReviewFails && kind === "verify"))) {
      return new Response("{}", { status: 500, headers: { "retry-after": "0" } });
    }
    const content = kind === "verify"
      ? { requirement: yes, status: yes, gap: yes, severity: yes, applicability: yes, materiality: yes }
      : { grounding: "supported", status: "compliant", severity: null, observation: "Observed", gap: null, document_evidence_ids: ["D-1"], regulation_chunk_ids: ["C"] };
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
  };

  const db = await import("../db.ts");
  globalThis.testDb = db;
  const bootstrap = new pg.Client(options);
  await bootstrap.connect();
  try {
    await bootstrap.query(`DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='tibyan_team')
      THEN CREATE ROLE tibyan_team; END IF; END $$;
      CREATE TYPE request_status AS ENUM ('Pending Review','Approved','Rejected','Needs Adjustment');
      CREATE TABLE requests(request_id text PRIMARY KEY, request_status request_status, updated_at timestamptz);
      CREATE SCHEMA rag;
      CREATE TABLE rag.regulation_chunks(chunk_id text, regulation_id text, regulation_title_ar text,
        article_label text, article_number text, page_start int, page_end int, official_source_url text,
        chunk_text text, version_status text, metadata jsonb);
      INSERT INTO rag.regulation_chunks VALUES ('C','R','Regulation','1','1',1,1,NULL,'Review is required','current','{"indexable": true}');`);
    for (const file of ["004_chat_history.sql", "005_request_decisions.sql", "006_chat_documents.sql", "008_compliance.sql", "009_compliance_on_demand.sql"]) {
      await bootstrap.query(await readFile(new URL("../db/migrations/" + file, import.meta.url), "utf8"));
    }

    const { runComplianceAgent, requestComplianceReport } = await import("../compliance-agent/graph.ts");
    const { VERSION_COLUMNS } = await import("../compliance-agent/checkpoint.ts");
    const { analysisCard } = await import("../compliance-agent/chat.ts");
    const { reportTemplate } = await import("../compliance-agent/report-template.ts");

    let requests = 0;
    let request;
    const input = () => ({ request_id: request, language: "en" });
    const submission = () => ({ identity: world.identity, paths: {} });
    const rowOf = async (id) => (await db.query("SELECT * FROM compliance_analysis WHERE analysis_id = $1", [id]))[0];
    const versions = async () => db.query("SELECT * FROM compliance_analysis WHERE request_id = $1 ORDER BY analysis_version", [request]);
    const retry = (previous, selective = true, operationId = randomUUID()) => runComplianceAgent(
      input(), { previousVersion: previous.analysis_version, operationId }, submission(), selective ? previous : undefined,
    );
    /** A new request whose first version failed for BETA only. */
    async function partial(failure = { betaModelFails: true }) {
      world = { ...fresh(), ...failure };
      request = `REQ-${++requests}`;
      world.request = request;
      await db.query("INSERT INTO requests VALUES ($1, 'Pending Review', now())", [request]);
      const row = await runComplianceAgent(input(), undefined, submission());
      world = { ...world, betaModelFails: false, betaSearchFails: false, betaReviewFails: false, calls: [] };
      return row;
    }
    /** The paid calls and searches, without the written analysis. */
    const assessments = () => world.calls.filter((call) => call !== "text");
    const byRequirement = (row, id) => row.findings.find((f) => f.requirement_id === id);
    const reasons = (row) => row.assessment_context.coverage.not_assessed.map((n) => [n.requirement_id, n.reason]);

    await t.test("only the failed check runs; everything else is carried over unchanged", async () => {
      const first = await partial();
      assert.equal(first.analysis_status, "failed");
      assert.deepEqual(first.assessment_context.retry.tasks.map((task) => task.task_id), ["BETA:risk_assessment"]);
      assert.equal(analysisCard(first, "en").retryTasks, 1);

      const second = await retry(first);
      assert.deepEqual(assessments(), ["assess:BETA", "verify:BETA"]);
      assert.equal(second.analysis_status, "completed");
      assert.equal(second.analysis_version, 2);
      assert.deepEqual(byRequirement(second, "ALPHA"), byRequirement(first, "ALPHA"));
      assert.equal(byRequirement(second, "BETA").verification.status, "verified");
      // The manual-review item stays; the technical failure is gone.
      assert.deepEqual(reasons(second), [["LETTER", "UNMAPPED_REQUIREMENT"]]);
      assert.ok(!second.assessment_context.limitations.some((l) => l.includes("MODEL_")));
      assert.ok(second.assessment_context.limitations.includes("BETA:risk_assessment:NO_EXTRACTED_CLAUSES"));
      assert.ok(second.assessment_context.limitations.includes("UNMAPPED_REQUIREMENT:LETTER"));
      assert.deepEqual(second.assessment_context.made_by,
        { mode: "selective", from_version: 1, retried: 1, carried: 1, fallback: null });
      assert.equal(second.assessment_context.retry, undefined);
      // The earlier version is exactly as it was.
      assert.deepEqual(await rowOf(first.analysis_id), first);

      const card = analysisCard(second, "en");
      assert.deepEqual(card.coverage, { concluded: 2, applicable: 3, manualReview: 1, severityReview: 0 });
      assert.equal(card.retryTasks, 0);
      assert.equal(card.origin.mode, "selective");

      const result = await requestComplianceReport(request, second.analysis_id);
      assert.equal(result.status, "ready");
      const report = globalThis.rendered;
      assert.deepEqual(report.findings.map((f) => f.requirement_id).sort(), ["ALPHA", "BETA"]);
      assert.deepEqual(report.coverage, second.assessment_context.coverage);
      const html = reportTemplate(report);
      assert.match(html, /Selective retry: 1 failed checks were run again, and 1 findings were carried over unchanged from version 1/);
      assert.match(html, /Applicable requirements with an automated conclusion: 2 of 3/);
      assert.equal((await rowOf(first.analysis_id)).analysis_report_path, null);
    });

    await t.test("a check that fails again stays unassessed and can be retried again", async () => {
      const first = await partial();
      world.betaModelFails = true;
      const second = await retry(first);
      assert.equal(second.analysis_status, "failed");
      assert.equal(second.findings.length, 1);
      assert.deepEqual(byRequirement(second, "ALPHA"), byRequirement(first, "ALPHA"));
      assert.deepEqual(reasons(second), [["LETTER", "UNMAPPED_REQUIREMENT"], ["BETA", "MODEL_HTTP_500"]]);
      assert.equal(second.assessment_context.retry.tasks.length, 1);
      assert.ok(!world.calls.includes("assess:ALPHA"));

      world = { ...world, betaModelFails: false, calls: [] };
      const third = await retry(second);
      assert.equal(third.analysis_status, "completed");
      assert.deepEqual(assessments(), ["assess:BETA", "verify:BETA"]);
      assert.deepEqual(third.assessment_context.made_by.from_version, 2);
    });

    await t.test("a failed search is run again through the single-question endpoint", async () => {
      const first = await partial({ betaSearchFails: true });
      assert.deepEqual(reasons(first).at(-1), ["BETA", "RETRIEVAL_FAILED"]);

      world.rerunFails = true;
      const second = await retry(first);
      assert.deepEqual(assessments(), ["search:BETA requirement"]);
      assert.deepEqual(reasons(second).at(-1), ["BETA", "RETRIEVAL_FAILED"]);

      world = { ...world, rerunFails: false, calls: [] };
      const third = await retry(second);
      assert.deepEqual(assessments(), ["search:BETA requirement", "assess:BETA", "verify:BETA"]);
      assert.equal(third.analysis_status, "completed");
      assert.ok(!third.assessment_context.limitations.some((l) => l.startsWith("FAILED_QUERIES:")));
      assert.ok(!third.assessment_context.limitations.some((l) => l.includes("REQUIREMENT_RETRIEVAL_FAILED")));
    });

    const changes = {
      SUBMISSION_CHANGED: () => { world.identity = "files-2"; },
      DOCUMENTS_CHANGED: () => { world.text = "Another extraction"; },
      REGULATIONS_CHANGED: () => db.query("UPDATE rag.regulation_chunks SET chunk_text = 'Review is required yearly'"),
      ASSESSMENT_CONFIG_CHANGED: () => { process.env.LLM_MODEL = "model-b"; },
      RETRIEVAL_CONFIG_CHANGED: () => { world.retrieval = "service-2"; },
      COMPATIBILITY_UNKNOWN: () => { world.retrieval = null; },
      NO_SAVED_RETRY_DATA: (first) => { delete first.assessment_context.retry; },
    };
    for (const [reason, change] of Object.entries(changes)) {
      await t.test(`${reason}: a full reassessment runs instead`, async () => {
        const first = await partial();
        const before = await rowOf(first.analysis_id);
        await change(first);
        try {
          const second = await retry(first);
          assert.deepEqual(assessments().filter((c) => c !== "verify:ALPHA" && c !== "verify:BETA").sort(),
            ["assess:ALPHA", "assess:BETA", "retrieve-all"]);
          assert.equal(second.assessment_context.made_by.mode, "full");
          assert.equal(second.assessment_context.made_by.fallback, reason);
          assert.equal(analysisCard(second, "en").origin.mode, "full");
          assert.deepEqual(await rowOf(first.analysis_id), before);
        } finally {
          process.env.LLM_MODEL = "model-a";
          await db.query("UPDATE rag.regulation_chunks SET chunk_text = 'Review is required'");
        }
      });
    }

    await t.test("a check whose review failed is only reviewed again", async () => {
      const first = await partial({ betaReviewFails: true });
      assert.equal(first.analysis_status, "failed");
      assert.equal(byRequirement(first, "BETA"), undefined);
      const second = await retry(first);
      assert.deepEqual(assessments(), ["verify:BETA"]);
      assert.equal(second.analysis_status, "completed");
      assert.equal(byRequirement(second, "BETA").verification.status, "verified");
    });

    /** A new request, not assessed yet. */
    async function submitted() {
      world = fresh();
      request = `REQ-${++requests}`;
      world.request = request;
      await db.query("INSERT INTO requests VALUES ($1, 'Pending Review', now())", [request]);
    }
    /** What a crash of the server does to the run's database session. */
    const cutOwner = () => bootstrap.query(
      "SELECT pg_terminate_backend(pid) FROM pg_locks WHERE locktype = 'advisory' AND granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())");
    /** Every look at the clock is half a minute later, so each finished check is saved. */
    async function hurried(work) {
      const now = Date.now;
      let late = 0;
      Date.now = () => now() + (late += 30_000);
      try { return await work(); } finally { Date.now = now; }
    }

    await t.test("an interrupted run continues with its evidence and finished checks", async () => {
      process.env.COMPLIANCE_ASSESSMENT_CONCURRENCY = "1";
      try {
        for (const changed of [false, true]) {
          await submitted();
          world.onAssess = async (id) => {
            if (id !== "BETA") return;
            world.onAssess = null;
            await new Promise((done) => setTimeout(done, 150));
            await cutOwner();
            await new Promise((done) => setTimeout(done, 50));
          };
          await hurried(() => assert.rejects(runComplianceAgent(input(), undefined, submission())));
          const [left] = await versions();
          assert.equal(left.analysis_status, "running");
          assert.equal(left.findings, null);
          assert.deepEqual(left.assessment_context.checkpoint_results.done.map(([id]) => id), ["ALPHA:contract"]);
          // The page never reads the checkpoint.
          assert.doesNotMatch(JSON.stringify(await db.query(
            `SELECT ${VERSION_COLUMNS} FROM compliance_analysis WHERE request_id = $1`, [request])), /checkpoint/);

          world.calls = [];
          if (changed) world.retrieval = "service-2";
          const row = await runComplianceAgent(input(), undefined, submission());
          assert.deepEqual(assessments().sort(), changed
            ? ["assess:ALPHA", "assess:BETA", "retrieve-all", "verify:ALPHA", "verify:BETA"]
            : ["assess:BETA", "verify:BETA"]);
          assert.deepEqual([row.analysis_version, row.analysis_status, row.findings.length], [1, "completed", 2]);
          assert.doesNotMatch(JSON.stringify(row.assessment_context), /checkpoint/);
          assert.deepEqual(reasons(row), [["LETTER", "UNMAPPED_REQUIREMENT"]]);
        }
      } finally {
        delete process.env.COMPLIANCE_ASSESSMENT_CONCURRENCY;
      }
    });

    await t.test("validated findings are saved before their analysis is written", async () => {
      await submitted();
      let during;
      world.onText = async () => { [during] = await versions(); };
      const row = await runComplianceAgent(input(), undefined, submission());
      assert.deepEqual([during.analysis_status, during.findings.length], ["completed", 2]);
      assert.ok(Date.parse(during.assessment_context.narrative_pending));
      // The fake model's text is unusable: that fails the text, nothing else.
      const { narrative_pending: _at, ...context } = during.assessment_context;
      assert.deepEqual(row, { ...during, assessment_context: { ...context, narrative_failed: true } });
    });

    await t.test("a crash while the analysis is written loses no findings and assesses nothing again", async () => {
      await submitted();
      world.onText = async () => {
        await cutOwner();
        await new Promise((done) => setTimeout(done, 50));
      };
      await assert.rejects(runComplianceAgent(input(), undefined, submission()));
      const [left] = await versions();
      assert.deepEqual([left.analysis_status, left.findings.length], ["completed", 2]);
      world = { ...world, onText: null, calls: [] };
      assert.equal((await runComplianceAgent(input(), undefined, submission())).analysis_id, left.analysis_id);
      assert.deepEqual(world.calls, []);
    });

    await t.test("an officer can still ask for a full reassessment", async () => {
      const first = await partial();
      const second = await retry(first, false);
      assert.ok(world.calls.includes("retrieve-all") && world.calls.includes("assess:ALPHA"));
      assert.equal(second.assessment_context.made_by, undefined);
      assert.deepEqual(analysisCard(second, "en").origin, { mode: "full", fallback: null });
    });

    await t.test("two retries at once make one version", async () => {
      const first = await partial();
      const settled = await Promise.allSettled([retry(first), retry(first)]);
      assert.deepEqual(settled.map((s) => s.status).sort(), ["fulfilled", "rejected"]);
      assert.match(settled.find((s) => s.status === "rejected").reason.message, /REANALYSIS_CONFLICT/);
      assert.equal((await versions()).length, 2);
      assert.deepEqual(assessments(), ["assess:BETA", "verify:BETA"]);
    });

    await t.test("the same command sent twice runs once", async () => {
      const first = await partial();
      const operation = randomUUID();
      await Promise.all([retry(first, true, operation), retry(first, true, operation)]);
      assert.equal((await versions()).length, 2);
      assert.deepEqual(assessments(), ["assess:BETA", "verify:BETA"]);
      assert.equal((await versions())[1].analysis_status, "completed");
    });
  } finally {
    await bootstrap.end();
    await globalThis.tibyanDb?.end();
    await admin.query(`DROP DATABASE ${database}`);
    await admin.end();
  }
});
