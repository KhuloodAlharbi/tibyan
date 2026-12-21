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
      "@backend/azure/storage": storage,
      "@backend/db": "export const {query, transaction} = globalThis.testDb;",
      "@backend/config/requests":
        "export const requestConfig = globalThis.testConfig;",
      "./pdf":
        "export const renderReportPdf = (...args) => globalThis.testRender(...args);",
      "../pdf":
        "export const renderReportPdf = (...args) => globalThis.testRender(...args);",
      "../assessment/summarizer":
        "export const generateSummary = async () => ({text:null, error:'SUMMARY_TEST'});",
      "../../qa/llm":
        "export const parseJson = JSON.parse; export const chatJson = () => globalThis.testRecommendation();",
    });
    globalThis.testRender = () => {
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
      INSERT INTO requests VALUES ('REQ-001', 'Pending Review', now());`);
      for (const file of ["005_request_decisions.sql", "008_compliance.sql"]) {
        await bootstrap.query(
          await readFile(
            new URL("../db/migrations/" + file, import.meta.url),
            "utf8",
          ),
        );
      }
      const { executeAnalysis, reviewRecommendations } =
        await import("../compliance-agent/repository.ts");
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
          status: "generating_report",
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
      await assert.rejects(first, /render failure/);
      const saved = await executeAnalysis(input, undefined, assess);
      assert.equal(saved.analysis_status, "completed");
      assert.deepEqual(saved.findings, [finding]);
      assert.equal(saved.summary_source, "deterministic");
      assert.equal(runs, 1);
      const again = { previousVersion: 1, operationId: randomUUID() };
      const second = await executeAnalysis(input, again, assess);
      assert.equal(second.analysis_version, 2);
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
      const count = files.size;
      const review = await reviewRecommendations(
        input.request_id,
        saved.analysis_id,
      );
      assert.equal(files.size, count);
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
        (await db.query("SELECT request_status FROM requests"))[0]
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
      await recordDecision(
        { ...decision, decision: "compliant" },
        { analysisId: second.analysis_id, responseId: randomUUID() },
      );
      assert.equal(
        (await db.query("SELECT * FROM request_decisions")).length,
        2,
      );
      assert.equal(
        (
          await db.query(
            "SELECT * FROM compliance_response WHERE recommendations_path IS NULL",
          )
        ).length,
        1,
      );
      assert.equal(
        (await db.query("SELECT request_status FROM requests"))[0]
          .request_status,
        "Approved",
      );
      assert.equal(runs, 2);
      assert.equal(recommendations, 1);
    } finally {
      await bootstrap.end();
      await globalThis.tibyanDb?.end();
      await admin.query("DROP DATABASE " + database);
      await admin.end();
    }
  },
);
