import "server-only";

import {
  END,
  START,
  StateGraph,
} from "@langchain/langgraph";

import { withAnalysisOwner } from "../db";
import { hooksOf } from "./checkpoint";
import { timed, withRunMetrics } from "./metrics";
import { gapAnalysis } from "./nodes/gap-analysis";
import { loadRequest } from "./nodes/load-request";
import { generateRecommendations } from "./nodes/recommendations";
import { retrieveEvidence } from "./nodes/retrieve-evidence";
import { checkRetry, retryFailedTasks } from "./nodes/retry";
import {
  loadSavedAnalysis,
  prepareSavedReport,
  renderSavedReport,
} from "./nodes/saved-report";
import { validateDocuments } from "./nodes/validate-documents";
import { validateFindings } from "./nodes/validate-findings";
import { writeNarrative } from "./nodes/write-narrative";
import { setProgress } from "./progress";
import {
  type Analysis,
  completedAnalysis,
  executeAnalysis,
  hasReportPdf,
  type Reanalysis,
  rewriteNarrative,
} from "./repository";
import { AgentInputSchema, type DocumentType } from "./schemas";
import { AgentState, type ComplianceAgentState, type ComplianceAgentUpdate } from "./state";

/** The findings are final here: only their written analysis is missing. */
async function saveFindings(
  state: ComplianceAgentState,
  config?: { configurable?: Record<string, unknown> },
): Promise<ComplianceAgentUpdate> {
  if (state.findings?.length) {
    await hooksOf(config).saveFindings?.(state);
    setProgress("writing");
  }
  return {};
}

async function finish():
  Promise<ComplianceAgentUpdate> {
  return {
    completed_at: new Date().toISOString(),
  };
}

// One graph, three paths. Which one runs is set by the calling code.
const complianceAgentGraph =
  new StateGraph(AgentState)

    .addNode("load_request", timed("load_request", loadRequest))
    .addNode("validate_documents", timed("validate_documents", validateDocuments))
    .addNode("retrieve_evidence", timed("retrieval", retrieveEvidence))
    .addNode("check_retry", checkRetry)
    .addNode("retry_failed_tasks", timed("assessment", retryFailedTasks))
    .addNode("gap_analysis", timed("assessment", gapAnalysis))
    .addNode("validate_findings", validateFindings)
    .addNode("save_findings", saveFindings)
    .addNode("write_narrative", timed("narrative", writeNarrative))
    .addNode("load_saved_analysis", loadSavedAnalysis)
    .addNode("prepare_report", prepareSavedReport)
    .addNode("render_report", renderSavedReport)
    .addNode("recommend", (state) =>
      generateRecommendations({
        ...state,
        status: "generating_recommendations",
      }),
    )
    .addNode("finish", finish)

    .addConditionalEdges(
      START,
      (state) =>
        state.operation === "analysis"
          ? "load_request"
          : "load_saved_analysis",
      ["load_request", "load_saved_analysis"],
    )

    // Analysis: ends with validated findings. No report, no PDF.
    .addConditionalEdges(
      "load_request",
      (state) =>
        state.status === "failed"
          ? "finish"
          : "validate_documents",
      ["finish", "validate_documents"],
    )
    .addConditionalEdges(
      "validate_documents",
      (state) => {
        if (state.status !== "retrieving_evidence") return "finish";
        return state.retry_from ? "check_retry" : "retrieve_evidence";
      },
      ["retrieve_evidence", "check_retry", "finish"],
    )
    // Reuse the previous version only if it is still compatible.
    .addConditionalEdges(
      "check_retry",
      (state) =>
        state.made_by?.mode === "selective"
          ? "retry_failed_tasks"
          : "retrieve_evidence",
      ["retry_failed_tasks", "retrieve_evidence"],
    )
    .addEdge("retry_failed_tasks", "save_findings")
    .addConditionalEdges(
      "retrieve_evidence",
      (state) =>
        state.status === "analyzing"
          ? "gap_analysis"
          : "finish",
      ["gap_analysis", "finish"],
    )
    .addConditionalEdges(
      "gap_analysis",
      (state) =>
        state.status === "analyzing"
          ? "validate_findings"
          : "finish",
      ["validate_findings", "finish"],
    )
    .addEdge("validate_findings", "save_findings")
    .addEdge("save_findings", "write_narrative")
    .addEdge("write_narrative", "finish")

    // Report and recommendations: start from the saved findings.
    .addConditionalEdges(
      "load_saved_analysis",
      async (state) => {
        if (state.operation === "recommendations") return "recommend";
        // The report node sets "completed" when the PDF is already there.
        return state.status === "completed" ? "finish" : "prepare_report";
      },
      ["recommend", "prepare_report", "finish"],
    )
    .addEdge("prepare_report", "render_report")
    .addEdge("render_report", "finish")
    .addEdge("recommend", "finish")

    .addEdge("finish", END)

    .compile();

/**
 * Assessment only. To retry a failed version, or to reassess, pass
 * `reanalysis`: it creates the next version.
 */
export function runComplianceAgent(
  input: unknown,
  reanalysis?: Reanalysis,
  /** The submission a readiness file vouched for */
  submission?: { identity: string; paths: Partial<Record<DocumentType, string>> },
  /** The partial version to reuse: only its failed tasks run again */
  retryFrom?: Analysis,
) {
  const validated = AgentInputSchema.parse(input);
  return executeAnalysis(validated, reanalysis, (analysisId, signal, version, hooks) =>
    withRunMetrics(
      { request: validated.request_id, version },
      () => complianceAgentGraph.invoke({
        operation: "analysis",
        run_id: analysisId,
        input: validated,
        pinned_paths: submission?.paths ?? {},
        submission_identity: submission?.identity ?? null,
        retry_from: retryFrom ?? null,
        started_at: new Date().toISOString(),
      }, { signal, configurable: { hooks } }),
      (state) => ({
        status: state.status,
        findings: state.findings.length,
        failed_tasks: state.failed_tasks.length,
        narrative: state.narrative_failed ? "failed" : state.final_assessment ? "written" : "none",
      }),
    ),
  submission?.identity ?? null,
  );
}

/** Called only when an officer asks for the report. */
export async function requestComplianceReport(
  requestId: string,
  analysisId: string,
): Promise<{ status: "ready"; analysis: Analysis } | { status: "in_progress" }> {
  const saved = await completedAnalysis(requestId, analysisId);
  if (await hasReportPdf(saved)) return { status: "ready", analysis: saved };

  const result = await withAnalysisOwner(analysisId, async (run, signal) => {
    const state = await complianceAgentGraph.invoke({
      operation: "report",
      run_id: analysisId,
      input: { request_id: requestId, language: saved.language },
      started_at: new Date().toISOString(),
    }, { signal, configurable: { run } });
    return state.analysis!;
  });
  // Someone else holds this version: their report is the one to show.
  return result
    ? { status: "ready", analysis: result }
    : { status: "in_progress" };
}

/** The officer's request to write a saved version's analysis again. */
export function requestAnalysisText(requestId: string, analysisId: string) {
  return rewriteNarrative(requestId, analysisId, (state, signal) => writeNarrative(state, { signal }));
}

/** A draft for the officer to review. Nothing is saved. */
export async function requestRecommendations(
  requestId: string,
  analysisId: string,
) {
  const saved = await completedAnalysis(requestId, analysisId);
  const state = await complianceAgentGraph.invoke({
    operation: "recommendations",
    run_id: analysisId,
    input: { request_id: requestId, language: saved.language },
    started_at: new Date().toISOString(),
  });
  if (state.status === "failed")
    throw new Error(state.errors[0] ?? "RECOMMENDATIONS_FAILED");
  return {
    analysisId,
    recommendations: state.recommendations,
    limitations: state.limitations,
  };
}
