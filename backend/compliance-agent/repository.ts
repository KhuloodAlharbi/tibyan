import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  complianceFileExists,
  readComplianceFile,
  writeComplianceFile,
} from "../azure/storage";
import { query, transaction, withAnalysisOwner } from "../db";
import { prepareReport } from "./nodes/generate-report";
import { generateRecommendations } from "./nodes/recommendations";
import { renderReportPdf } from "./pdf";
import {
  ComplianceReportSchema,
  FindingSchema,
  type AgentInput,
  type Finding,
} from "./schemas";
import type { ComplianceAgentState } from "./state";

type AnalysisStatus =
  "running" | "waiting_for_documents" | "pending_pdf" | "completed" | "failed";
export interface Analysis {
  analysis_id: string;
  request_id: string;
  analysis_version: number;
  analysis_status: AnalysisStatus;
  language: AgentInput["language"];
  findings: Finding[] | null;
  executive_summary: string | null;
  summary_source: "llm" | "deterministic" | null;
  analysis_report_path: string | null;
  generated_at: Date | null;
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

async function reserve(input: AgentInput, again?: Reanalysis) {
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
      `INSERT INTO compliance_analysis (analysis_id, request_id, analysis_version, language, analysis_status)
       VALUES ($1,$2,$3,$4,'running') RETURNING *`,
      [
        operationId,
        input.request_id,
        (latest?.analysis_version ?? 0) + 1,
        input.language,
      ],
    );
    return row;
  });
}

export async function executeAnalysis(
  input: AgentInput,
  again: Reanalysis | undefined,
  assess: (
    analysisId: string,
    signal: AbortSignal,
  ) => Promise<ComplianceAgentState>,
) {
  const reserved = await reserve(input, again);
  const id = reserved.analysis_id;
  if (["completed", "failed"].includes(reserved.analysis_status))
    return reserved;

  const result = await withAnalysisOwner(id, async (run, signal) => {
    const row = await getAnalysis(input.request_id, id, run);
    if (["completed", "failed"].includes(row.analysis_status)) return row;
    const folder = analysisFolder(row);
    const snapshotPath = folder + "/report.json";
    // The validated report snapshot also retains the original template inputs for PDF recovery.
    let report;
    if (await complianceFileExists(snapshotPath)) {
      report = ComplianceReportSchema.parse(
        JSON.parse((await readComplianceFile(snapshotPath)).toString("utf8")),
      );
    } else {
      await run(
        "UPDATE compliance_analysis SET analysis_status='running' WHERE analysis_id=$1",
        [id],
      );
      try {
        const state = await assess(id, signal);
        signal.throwIfAborted();
        if (state.status !== "generating_report") {
          const status =
            state.status === "waiting_for_documents" ? state.status : "failed";
          const [ended] = await run<Analysis>(
            "UPDATE compliance_analysis SET analysis_status=$2 WHERE analysis_id=$1 RETURNING *",
            [id, status],
          );
          return ended;
        }
        await run(
          "UPDATE compliance_analysis SET findings=$2::jsonb WHERE analysis_id=$1",
          [id, JSON.stringify(state.findings)],
        );
        const prepared = await prepareReport(state);
        if (!prepared.report) throw new Error("INVALID_REPORT");
        report = prepared.report;
        signal.throwIfAborted();
        const body = JSON.stringify(report);
        await writeComplianceFile(
          snapshotPath,
          Buffer.from(body),
          "application/json",
          contentIdentity(body),
        );
      } catch (error) {
        await run(
          "UPDATE compliance_analysis SET analysis_status='failed' WHERE analysis_id=$1",
          [id],
        );
        throw error;
      }
    }
    if (
      report.report_id !== id ||
      report.request_id !== input.request_id ||
      report.language !== input.language
    )
      throw new Error("ANALYSIS_SNAPSHOT_MISMATCH");
    await run(
      `UPDATE compliance_analysis SET analysis_status='pending_pdf', findings=$2::jsonb,
      executive_summary=$3, summary_source=$4, generated_at=$5 WHERE analysis_id=$1`,
      [
        id,
        JSON.stringify(report.findings),
        report.executive_summary,
        report.summary_source,
        report.generated_at,
      ],
    );
    const path = folder + "/report.pdf";
    if (!(await complianceFileExists(path))) {
      await writeComplianceFile(
        path,
        await renderReportPdf(report),
        "application/pdf",
        contentIdentity(JSON.stringify(report)),
      );
    }
    const [saved] = await run<Analysis>(
      "UPDATE compliance_analysis SET analysis_status='completed', analysis_report_path=$2 WHERE analysis_id=$1 RETURNING *",
      [id, path],
    );
    return saved;
  });
  return result ?? getAnalysis(input.request_id, id);
}

export async function reviewRecommendations(
  requestId: string,
  analysisId: string,
) {
  const row = await getAnalysis(requestId, analysisId);
  if (row.analysis_status !== "completed")
    throw new Error("ANALYSIS_NOT_COMPLETE");
  const result = await generateRecommendations({
    status: "generating_recommendations",
    input: { request_id: requestId, language: row.language },
    findings: z.array(FindingSchema).parse(row.findings),
  });
  if (result.status === "failed")
    throw new Error(result.errors?.[0] ?? "RECOMMENDATIONS_FAILED");
  return {
    analysisId,
    recommendations: result.recommendations,
    limitations: result.limitations,
  };
}
