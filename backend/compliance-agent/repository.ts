import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { z } from "zod";

import {
  complianceFileExists,
  readComplianceFile,
  writeComplianceFile,
} from "../azure/storage";
import { query, transaction, withAnalysisOwner } from "../db";
import { isPartial } from "./coverage";
import { requestInfo } from "./nodes/generate-report";
import {
  type AgentInput,
  type AssessmentContext,
  type ComplianceReport,
  ComplianceReportSchema,
  type Finding,
} from "./schemas";
import type { ComplianceAgentState } from "./state";

type AnalysisStatus =
  "running" | "waiting_for_documents" | "completed" | "failed";
export interface Analysis {
  analysis_id: string;
  request_id: string;
  analysis_version: number;
  analysis_status: AnalysisStatus;
  language: AgentInput["language"];
  findings: Finding[] | null;
  assessment_context: AssessmentContext | null;
  executive_summary: string | null;
  summary_source: "llm" | "deterministic" | null;
  analysis_report_path: string | null;
  generated_at: Date | null;
  input_identity: string | null;
  created_at: Date;
}

export interface Reanalysis {
  operationId: string;
  previousVersion: number;
}

export function analysisFolder(row: Analysis) {
  return `reports/compliance/${row.request_id}/v${row.analysis_version}/${row.analysis_id}`;
}

export function contentIdentity(content: string | Buffer) {
  return createHash("sha256").update(content).digest("hex");
}

export async function getAnalysis(
  requestId: string,
  analysisId: string,
  run = query,
) {
  const [row] = await run<Analysis>(
    "SELECT * FROM compliance_analysis WHERE request_id = $1 AND analysis_id = $2",
    [requestId, analysisId],
  );
  if (!row) throw new Error("ANALYSIS_NOT_FOUND");
  return row;
}

async function reserve(input: AgentInput, again?: Reanalysis, identity: string | null = null) {
  const operationId = again ? z.uuid().parse(again.operationId) : randomUUID();
  return transaction(async (run) => {
    const [request] = await run(
      "SELECT request_id FROM requests WHERE request_id = $1 FOR UPDATE",
      [input.request_id],
    );
    if (!request) throw new Error("REQUEST_NOT_FOUND");
    if (again) {
      const [previous] = await run<Analysis>(
        "SELECT * FROM compliance_analysis WHERE analysis_id = $1",
        [operationId],
      );
      if (previous) {
        if (
          previous.request_id !== input.request_id ||
          previous.language !== input.language ||
          previous.analysis_version !== again.previousVersion + 1
        )
          throw new Error("ANALYSIS_COMMAND_CONFLICT");
        return previous;
      }
    }
    const [latest] = await run<Analysis>(
      "SELECT * FROM compliance_analysis WHERE request_id = $1 ORDER BY analysis_version DESC LIMIT 1",
      [input.request_id],
    );
    if (latest && !again) {
      if (latest.language !== input.language)
        throw new Error("REANALYSIS_REQUIRED_FOR_LANGUAGE");
      return latest;
    }
    if (
      again &&
      (!latest ||
        latest.analysis_version !== again.previousVersion ||
        !["failed", "completed"].includes(latest.analysis_status))
    )
      throw new Error("REANALYSIS_CONFLICT");
    const [row] = await run<Analysis>(
      `INSERT INTO compliance_analysis (analysis_id, request_id, analysis_version, language, analysis_status, input_identity)
       VALUES ($1,$2,$3,$4,'running',$5) RETURNING *`,
      [
        operationId,
        input.request_id,
        (latest?.analysis_version ?? 0) + 1,
        input.language,
        identity,
      ],
    );
    return row;
  });
}

/**
 * Runs an assessment once per version and saves its result. No report is made.
 * A failed version is returned as it is: only an explicit reanalysis retries it.
 */
export async function executeAnalysis(
  input: AgentInput,
  again: Reanalysis | undefined,
  assess: (
    analysisId: string,
    signal: AbortSignal,
  ) => Promise<ComplianceAgentState>,
  /** Fingerprint of the submitted files, when a readiness file named them */
  identity: string | null = null,
) {
  const reserved = await reserve(input, again, identity);
  const id = reserved.analysis_id;
  if (["completed", "failed"].includes(reserved.analysis_status))
    return reserved;

  const result = await withAnalysisOwner(id, async (run, signal) => {
    const row = await getAnalysis(input.request_id, id, run);
    if (["completed", "failed"].includes(row.analysis_status)) return row;
    await run(
      "UPDATE compliance_analysis SET analysis_status='running', input_identity=COALESCE($2, input_identity) WHERE analysis_id=$1",
      [id, identity],
    );
    try {
      const state = await assess(id, signal);
      signal.throwIfAborted();
      const status =
        state.status === "completed" || state.status === "waiting_for_documents"
          ? state.status
          : "failed";
      const context: AssessmentContext = {
        request: requestInfo(state.request),
        documents: state.documents,
        limitations: [...new Set(state.limitations)],
        errors: state.errors,
        // A selective retry has no retrieval response: it brings its own.
        coverage: state.coverage ?? {
          rejected_requirements: state.evidence?.issues ?? [],
          document_issues: (state.evidence?.documents ?? [])
            .filter((document) => document.issues.length > 0)
            .map(({ document_type, issues }) => ({ document_type, issues })),
          not_assessed: state.not_assessed ?? [],
        },
        ...(status === "failed" && state.retry ? { retry: state.retry } : {}),
        ...(state.made_by ? { made_by: state.made_by } : {}),
      };
      // A failed run may still hold findings that passed validation.
      const findings = state.findings?.length
        ? JSON.stringify(state.findings)
        : null;
      const [saved] = await run<Analysis>(
        `UPDATE compliance_analysis SET analysis_status=$2, findings=$3::jsonb,
         assessment_context=$4::jsonb,
         generated_at=CASE WHEN $2='completed' THEN now() END
         WHERE analysis_id=$1 RETURNING *`,
        [id, status, findings, JSON.stringify(context)],
      );
      return saved;
    } catch (error) {
      await run(
        "UPDATE compliance_analysis SET analysis_status='failed' WHERE analysis_id=$1",
        [id],
      );
      throw error;
    }
  });
  return result ?? getAnalysis(input.request_id, id);
}

/** A completed or partial version: enough to ask about or to draft from. */
export async function answerableAnalysis(requestId: string, analysisId: string, run = query) {
  const row = await getAnalysis(requestId, analysisId, run);
  if (row.analysis_status !== "completed" && !isPartial(row)) throw new Error("ANALYSIS_NOT_COMPLETE");
  return row;
}

/** The selected version, only if its assessment is complete. */
export async function completedAnalysis(
  requestId: string,
  analysisId: string,
  run = query,
) {
  const row = await getAnalysis(requestId, analysisId, run);
  if (row.analysis_status !== "completed")
    throw new Error("ANALYSIS_NOT_COMPLETE");
  return row;
}

const snapshotPath = (row: Analysis) => analysisFolder(row) + "/report.json";

/** The saved report snapshot, or null if none was ever prepared. */
export async function readReportSnapshot(row: Analysis) {
  if (!(await complianceFileExists(snapshotPath(row)))) return null;
  const report = ComplianceReportSchema.parse(
    JSON.parse((await readComplianceFile(snapshotPath(row))).toString("utf8")),
  );
  if (
    report.report_id !== row.analysis_id ||
    report.request_id !== row.request_id ||
    report.language !== row.language
  )
    throw new Error("ANALYSIS_SNAPSHOT_MISMATCH");
  return report;
}

export async function writeReportSnapshot(
  row: Analysis,
  report: ComplianceReport,
) {
  const body = JSON.stringify(report);
  await writeComplianceFile(
    snapshotPath(row),
    Buffer.from(body),
    "application/json",
    contentIdentity(body),
  );
}

export async function hasReportPdf(row: Analysis) {
  return (
    row.analysis_report_path !== null &&
    complianceFileExists(row.analysis_report_path)
  );
}

/** Stores the PDF (unless it is already there) and marks the report available. */
export async function saveReportPdf(
  run: typeof query,
  row: Analysis,
  report: ComplianceReport,
  render: (report: ComplianceReport) => Promise<Buffer | Uint8Array>,
) {
  const path = analysisFolder(row) + "/report.pdf";
  if (!(await complianceFileExists(path))) {
    await writeComplianceFile(
      path,
      Buffer.from(await render(report)),
      "application/pdf",
      contentIdentity(JSON.stringify(report)),
    );
  }
  const [saved] = await run<Analysis>(
    `UPDATE compliance_analysis SET executive_summary=$2, summary_source=$3,
     analysis_report_path=$4 WHERE analysis_id=$1 RETURNING *`,
    [row.analysis_id, report.executive_summary, report.summary_source, path],
  );
  return saved;
}
