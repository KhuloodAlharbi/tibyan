// Run against a disposable local PostgreSQL cluster on TIBYAN_TEST_PGPORT.
// The agent, PDF renderer, and blob container are in-process test doubles.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { loadBackendTs } from "../scripts/load-backend-ts.mjs";

test(
  "reserve before execution, recover a PDF, review and submit a formal response",
  {
    skip: !process.env.TIBYAN_TEST_PGPORT,
  },
  async () => {
    const pg = createRequire(
      new URL("../../frontend/package.json", import.meta.url),
    )("pg");
    const settings = {
      host: "127.0.0.1",
      port: Number(process.env.TIBYAN_TEST_PGPORT),
      user: "postgres",
      database: "postgres",
    };
    const admin = new pg.Client(settings);
    await admin.connect();
    const database = "compliance_test_" + randomUUID().replaceAll("-", "");
    await admin.query("CREATE DATABASE " + database);
    const options = { ...settings, database };
    const files = new Map();
    let failPdf = true;
    globalThis.localPg = {
      Pool: class extends pg.Pool {
        constructor() {
          super(options);
        }
      },
      Client: class extends pg.Client {
        constructor() {
          super(options);
        }
      },
    };
    globalThis.testFiles = files;
    const storage = `
    export const complianceFileExists = async path => testFiles.has(path);
    export const readComplianceFile = async path => testFiles.get(path).body;
    export const matchesComplianceFile = async (path, identity) => testFiles.get(path)?.identity === identity;
    export const discardResponseFile = async path => testFiles.delete(path);
    export const writeComplianceFile = async (path, body, type, identity) => {
      if (globalThis.failAttachment && path.includes("/comments.")) throw Error("attachment failure");
      if (testFiles.has(path) && testFiles.get(path).identity !== identity) throw Error("conflict");
      if (testFiles.has(path)) return;
      testFiles.set(path, {body, identity});
      return "created";
    };
    export const readBlob = () => {}, readExtractedPagesWithPath = () => {};
    export const highestRequestNumber = () => 0, listFolderWithSizes = () => [], requestFolder = () => "";
  `;
    Object.assign(process.env, {
      PGHOST: "127.0.0.1",
      PGDATABASE: database,
      PGUSER: "postgres",
    });
    loadBackendTs({
      pg: "export const { Client, Pool } = globalThis.localPg;",
      "./logs": "export const logEvent = () => {};",
      "../azure/storage": storage,
      "../../azure/storage": storage,
      "../../logs": "export const logEvent = () => {};",
      "../db": "export const {query, transaction, withAnalysisOwner} = globalThis.testDb;",
      "../../assistant/extracted": "export const extractedPagesWithPath = () => null, extractedPagesAt = () => null;",
      "../../requests/store": "export const getSubmitted = () => null, documentBlob = () => null;",
      "@backend/azure/storage": storage,
      "@backend/db": "export const {query, transaction} = globalThis.testDb;",
      "@backend/config/requests":
        "export const requestConfig = globalThis.testConfig;",
      "./pdf":
        "export const renderReportPdf = (...args) => globalThis.testRender(...args);",
      "../pdf":
        "export const renderReportPdf = (...args) => globalThis.testRender(...args);",
      "../assessment/summarizer":
        "export const validateSummary = () => null; export const generateSummary = async () => { globalThis.summaryCalls++; return {text:null, error:'SUMMARY_TEST'}; };",
      "../../qa/llm":
        "export class ChatModelError extends Error {}; export const parseJson = JSON.parse; export const chatJson = () => globalThis.testRecommendation();",
    });
    globalThis.summaryCalls = 0;
    let renders = 0;
    let holdRender = null;
    globalThis.testRender = async () => {
      renders++;
      await holdRender;
      if (failPdf) {
        failPdf = false;
        throw Error("render failure");
      }
      return Buffer.from("%PDF-local-test");
    };
    const db = await import("../db.ts");
    globalThis.testDb = db;
    globalThis.testConfig = (
      await import("../config/requests.ts")
    ).requestConfig;
    const bootstrap = new pg.Client(options);
    await bootstrap.connect();
    try {
      await bootstrap.query(`DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='tibyan_team')
      THEN CREATE ROLE tibyan_team; END IF; END $$;
      CREATE TYPE request_status AS ENUM ('Pending Review','Approved','Rejected','Needs Adjustment');
      CREATE TABLE requests(request_id text PRIMARY KEY, request_status request_status, updated_at timestamptz);
      INSERT INTO requests VALUES ('REQ-001', 'Pending Review', now()), ('REQ-002', 'Pending Review', now());`);
      const migrate = async (file) =>
        bootstrap.query(
          await readFile(
            new URL("../db/migrations/" + file, import.meta.url),
            "utf8",
          ),
        );
      await migrate("004_chat_history.sql");
      await migrate("005_request_decisions.sql");
      await migrate("006_chat_documents.sql");
      await migrate("008_compliance.sql");
      // A version left waiting for its PDF by the old code.
      await bootstrap.query(`INSERT INTO compliance_analysis (analysis_id, request_id, analysis_version,
        language, analysis_status, findings, executive_summary, summary_source, generated_at)
        VALUES (gen_random_uuid(), 'REQ-002', 1, 'en', 'pending_pdf', '[{}]', 'Old', 'llm', now())`);
      await migrate("009_compliance_on_demand.sql");
      assert.equal(
        (await db.query("SELECT analysis_status FROM compliance_analysis"))[0].analysis_status,
        "completed",
      );
      const { executeAnalysis, rewriteNarrative } =
        await import("../compliance-agent/repository.ts");
      const { requestComplianceReport, requestRecommendations } =
        await import("../compliance-agent/graph.ts");
      const { recordDecision } = await import("../requests/store.ts");
      const input = { request_id: "REQ-001", language: "en" };
      const finding = {
        finding_id: "F-1",
        requirement_id: "A",
        requirement: "Review",
        document_type: "contract",
        status: "non_compliant",
        severity: "high",
        observation: "Missing",
        gap: "Missing approval",
        document_evidence: [
          {
            document_ref: "REQ-001/contract",
            document_type: "contract",
            page: 1,
            text: "Excerpt",
            boxes: [[0, 0, 1, 1]],
          },
        ],
        regulation_evidence: [
          {
            chunk_id: "C",
            regulation_id: "R",
            regulation_title: "Regulation",
            article_label: "1",
            page_start: 1,
            page_end: 2,
            official_source_url: null,
            text: "Review required",
          },
        ],
      };
      let runs = 0;
      const started = Promise.withResolvers();
      const resume = Promise.withResolvers();
      const assess = async (id) => {
        runs++;
        started.resolve();
        await resume.promise;
        return {
          status: "completed",
          run_id: id,
          input,
          findings: [finding],
          documents: [],
          limitations: [],
          errors: [],
        };
      };
      const first = executeAnalysis(input, undefined, assess);
      await Promise.race([started.promise, first]);
      try {
        assert.equal(
          (await executeAnalysis(input, undefined, assess)).analysis_status,
          "running",
        );
      } finally {
        resume.resolve();
      }
      const saved = await first;
      // Completion saves findings only: no summary call, no report files.
      assert.equal(saved.analysis_status, "completed");
      assert.deepEqual(saved.findings, [finding]);
      assert.equal(saved.analysis_report_path, null);
      assert.equal(saved.executive_summary, null);
      assert.ok(saved.generated_at);
      assert.deepEqual(saved.assessment_context.limitations, []);
      assert.deepEqual([files.size, renders, globalThis.summaryCalls], [0, 0, 0]);

      // Writing the analysis again changes its text and nothing else.
      const written = { markdown: "## Text [1]", sources: ["C"], documents: [] };
      const rewrite = (compose) => rewriteNarrative("REQ-001", saved.analysis_id, compose);
      const current = async () => (await db.query(
        "SELECT * FROM compliance_analysis WHERE analysis_id = $1", [saved.analysis_id]))[0];
      assert.equal(await rewrite(async () => ({ narrative_failed: true })), "failed");
      assert.deepEqual(await current(), saved);
      assert.equal(await rewrite(async (state) => {
        assert.deepEqual(state.findings, [finding]);
        return { final_assessment: written };
      }), "written");
      assert.deepEqual(await current(), {
        ...saved, assessment_context: { ...saved.assessment_context, final_assessment: written },
      });

      // A technically incomplete run is kept as failed and not run again by itself.
      const broken = async () => ({
        status: "failed", findings: [finding], documents: [],
        limitations: ["A:contract:MODEL_HTTP_500"], errors: ["ASSESSMENT_INCOMPLETE"],
      });
      const retryOne = { previousVersion: 1, operationId: randomUUID() };
      const failed = await executeAnalysis(input, retryOne, broken);
      assert.equal(failed.analysis_status, "failed");
      assert.equal(failed.generated_at, null);
      assert.deepEqual(failed.assessment_context.errors, ["ASSESSMENT_INCOMPLETE"]);
      assert.deepEqual(failed.findings, [finding]);
      await executeAnalysis(input, undefined, assess);
      await executeAnalysis(input, undefined, assess);
      assert.equal(runs, 1);
      await assert.rejects(requestComplianceReport("REQ-001", failed.analysis_id), /ANALYSIS_NOT_COMPLETE/);
      await assert.rejects(requestRecommendations("REQ-001", failed.analysis_id), /ANALYSIS_NOT_COMPLETE/);

      // Explicit retry: the next version.
      const again = { previousVersion: 2, operationId: randomUUID() };
      const second = await executeAnalysis(input, again, assess);
      assert.equal(second.analysis_version, 3);
      assert.equal(second.analysis_status, "completed");
      assert.equal(
        (await executeAnalysis(input, again, assess)).analysis_id,
        second.analysis_id,
      );
      assert.equal(runs, 2);

      let recommendations = 0;
      globalThis.testRecommendation = () => {
        recommendations++;
        return JSON.stringify({
          action: "Obtain approval",
          rationale: "Address gap",
          regulation_chunk_ids: ["C"],
        });
      };
      // Recommendations need no report and save nothing.
      const review = await requestRecommendations(input.request_id, saved.analysis_id);
      assert.equal(review.recommendations.length, 1);
      assert.deepEqual([files.size, renders, globalThis.summaryCalls], [0, 0, 0]);

      // A failed render keeps the assessment complete and the snapshot for later.
      await assert.rejects(requestComplianceReport("REQ-001", saved.analysis_id), /render failure/);
      assert.equal(globalThis.summaryCalls, 1);
      // Two clicks at once: one report.
      const hold = Promise.withResolvers();
      holdRender = hold.promise;
      const clicks = [
        requestComplianceReport("REQ-001", saved.analysis_id),
        requestComplianceReport("REQ-001", saved.analysis_id),
      ];
      const loser = await Promise.race(clicks);
      assert.equal(loser.status, "in_progress");
      hold.resolve();
      const results = await Promise.all(clicks);
      const ready = results.find((item) => item.status === "ready");
      assert.equal(ready.analysis.analysis_status, "completed");
      assert.equal(ready.analysis.summary_source, "deterministic");
      assert.ok(files.has(ready.analysis.analysis_report_path));
      const rendered = renders;
      assert.equal((await requestComplianceReport("REQ-001", saved.analysis_id)).status, "ready");
      // Recovered from the snapshot, never written again.
      assert.deepEqual([renders, globalThis.summaryCalls], [rendered, 1]);
      const count = files.size;
      assert.equal(
        (await db.query("SELECT * FROM compliance_response")).length,
        0,
      );
      const submission = {
        analysisId: saved.analysis_id,
        responseId: randomUUID(),
        reviewedPlan: {
          summary: "Officer review",
          recommendations: review.recommendations,
        },
        attachment: { extension: "pdf", bytes: Buffer.from("%PDF-comment") },
      };
      const decision = {
        requestId: input.request_id,
        decision: "needs-review",
        note: "Update documentation",
      };
      globalThis.failAttachment = true;
      await assert.rejects(
        recordDecision(decision, submission),
        /attachment failure/,
      );
      assert.equal(
        (await db.query("SELECT * FROM request_decisions")).length,
        0,
      );
      assert.equal(
        (await db.query("SELECT request_status FROM requests WHERE request_id='REQ-001'"))[0]
          .request_status,
        "Pending Review",
      );
      assert.equal(files.size, count);
      globalThis.failAttachment = false;
      assert.equal(await recordDecision(decision, submission), "saved");
      assert.equal(await recordDecision(decision, submission), "saved");
      const [response] = await db.query("SELECT * FROM compliance_response");
      assert.equal(response.analysis_id, saved.analysis_id);
      assert.ok(
        files.has(response.comments_path) &&
          files.has(response.recommendations_path),
      );
      assert.notEqual(response.comments_path, response.recommendations_path);
      // A version that never had a report still takes a reviewed plan.
      assert.ok(!(await db.query("SELECT analysis_report_path FROM compliance_analysis WHERE analysis_id=$1",
        [second.analysis_id]))[0].analysis_report_path);
      await recordDecision(
        { ...decision, decision: "compliant" },
        { analysisId: second.analysis_id, responseId: randomUUID(),
          reviewedPlan: { summary: "Final plan", recommendations: review.recommendations } },
      );
      assert.equal([...files.keys()].filter((path) => path.includes(second.analysis_id + "/report.")).length, 0);

      // Files are found by request and version, never by a path from the page.
      const { reportFile, responseFile, responseFileKinds } = await import("../compliance-agent/files.ts");
      const pdf = await reportFile("REQ-001", saved.analysis_id, true);
      assert.deepEqual([pdf.status, pdf.headers.get("Content-Type")], [200, "application/pdf"]);
      assert.match(pdf.headers.get("Content-Disposition"), /^attachment; filename="REQ-001-v1-report\.pdf"/);
      assert.equal((await reportFile("REQ-001", second.analysis_id, false)).status, 404);
      await assert.rejects(reportFile("REQ-002", saved.analysis_id, false), /ANALYSIS_NOT_FOUND/);
      // Only the latest decision's files are offered.
      assert.deepEqual(await responseFileKinds("REQ-001"), ["recommendations"]);
      assert.equal((await responseFile("REQ-001", "recommendations", false)).status, 200);
      assert.equal((await responseFile("REQ-001", "comments", false)).status, 404);
      assert.deepEqual(await responseFileKinds("REQ-002"), []);
      assert.equal(
        (await db.query("SELECT * FROM request_decisions")).length,
        2,
      );
      assert.equal(
        (
          await db.query(
            "SELECT * FROM compliance_response WHERE comments_path IS NULL",
          )
        ).length,
        1,
      );
      assert.equal(
        (await db.query("SELECT request_status FROM requests WHERE request_id='REQ-001'"))[0]
          .request_status,
        "Approved",
      );
      assert.equal(runs, 2);
      assert.equal(recommendations, 1);
      assert.equal(globalThis.summaryCalls, 1);
    } finally {
      await bootstrap.end();
      await globalThis.tibyanDb?.end();
      await admin.query("DROP DATABASE " + database);
      await admin.end();
    }
  },
);
