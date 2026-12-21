// The report path. Each step reuses what an earlier attempt already saved, so
// an interrupted report is finished rather than written again.

import "server-only";

import type { RunnableConfig } from "@langchain/core/runnables";
import { z } from "zod";

import type { query } from "../../db";
import { isPartial } from "../coverage";
import { renderReportPdf } from "../pdf";
import {
  answerableAnalysis,
  completedAnalysis,
  hasReportPdf,
  readReportSnapshot,
  saveReportPdf,
  writeReportSnapshot,
} from "../repository";
import { AgentInputSchema, AssessmentContextSchema, FindingSchema } from "../schemas";
import type { ComplianceAgentState, ComplianceAgentUpdate } from "../state";
import { prepareReport } from "./generate-report";

export async function loadSavedAnalysis(
  state: ComplianceAgentState,
): Promise<ComplianceAgentUpdate> {
  const analysis = await completedAnalysis(state.input.request_id, state.run_id);
  const context = analysis.assessment_context
    ? AssessmentContextSchema.parse(analysis.assessment_context)
    : null;
  const saved = {
    analysis,
    findings: z.array(FindingSchema).parse(analysis.findings),
    request_info: context?.request ?? null,
    documents: context?.documents ?? [],
    limitations: context?.limitations ?? [],
  };
  if (state.operation === "recommendations") {
    // The recommendations step reports its own limitations.
    return { analysis, findings: saved.findings };
  }
  return (await hasReportPdf(analysis))
    ? { ...saved, status: "completed" }
    : { ...saved, status: "generating_report" };
}

export async function prepareSavedReport(
  state: ComplianceAgentState,
): Promise<ComplianceAgentUpdate> {
  const analysis = state.analysis!;
  const snapshot = await readReportSnapshot(analysis);
  if (snapshot) return { report: snapshot };

  // Older versions have no saved context; don't invent one.
  if (!analysis.assessment_context) throw new Error("ASSESSMENT_CONTEXT_MISSING");
  const { coverage, made_by: madeBy } = AssessmentContextSchema.parse(analysis.assessment_context);
  const prepared = await prepareReport(state, { coverage, madeBy });
  if (!prepared.report) throw new Error("INVALID_REPORT");
  await writeReportSnapshot(analysis, prepared.report);
  return { report: prepared.report };
}

/**
 * A PDF of a partial assessment, made when asked and not stored: only a
 * completed version may have a saved report. No model is called.
 */
export async function renderIncompleteDraft(requestId: string, analysisId: string) {
  const analysis = await answerableAnalysis(requestId, analysisId);
  if (!isPartial(analysis)) throw new Error("ANALYSIS_NOT_PARTIAL");
  const context = AssessmentContextSchema.parse(analysis.assessment_context);
  const prepared = await prepareReport({
    status: "generating_report",
    run_id: analysisId,
    input: AgentInputSchema.parse({ request_id: requestId, language: analysis.language }),
    findings: z.array(FindingSchema).parse(analysis.findings),
    request_info: context.request,
    documents: context.documents,
    limitations: context.limitations,
    errors: [],
  } as unknown as ComplianceAgentState, { coverage: context.coverage, incomplete: true, madeBy: context.made_by });
  if (!prepared.report) throw new Error("INVALID_REPORT");
  return { analysis, pdf: await renderReportPdf(prepared.report) };
}

export async function renderSavedReport(
  state: ComplianceAgentState,
  config: RunnableConfig,
): Promise<ComplianceAgentUpdate> {
  const run = config.configurable?.run as typeof query;
  return {
    analysis: await saveReportPdf(run, state.analysis!, state.report!, renderReportPdf),
    status: "completed",
  };
}
