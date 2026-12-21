import "server-only";

import { executeAnalysis, type Reanalysis } from "./repository";

import {
  StateGraph,
  START,
  END,
} from "@langchain/langgraph";

import {
  validateFindings,
} from "./nodes/validate-findings";

import { AgentInputSchema } from "./schemas";

import { AgentState } from "./state";

import { loadRequest } from "./nodes/load-request";


import {
  validateDocuments,
} from "./nodes/validate-documents";

import {
  retrieveEvidence,
} from "./nodes/retrieve-evidence";

import {
  gapAnalysis,
} from "./nodes/gap-analysis";

import type {
  ComplianceAgentUpdate,
} from "./state";

async function finish():
  Promise<ComplianceAgentUpdate> {
  return {
    completed_at: new Date().toISOString(),
  };
}

const complianceAgentGraph =
  new StateGraph(AgentState)

    .addNode(
      "load_request",
      loadRequest,
    )

    .addNode(
      "validate_documents",
      validateDocuments,
    )

    .addNode(
      "retrieve_evidence",
      retrieveEvidence,
    )

    .addNode(
      "gap_analysis",
      gapAnalysis,
    )
    .addNode(
      "validate_findings",
       validateFindings,
  )

    .addNode(
      "finish",
      finish,
    )

    .addEdge(
      START,
      "load_request",
    )

    .addConditionalEdges(
      "load_request",
      (state) =>
        state.status === "failed"
          ? "finish"
          : "validate_documents",
    )

    .addConditionalEdges(
      "validate_documents",
      (state) =>
        state.status === "retrieving_evidence"
          ? "retrieve_evidence"
          : "finish",
    )

    .addConditionalEdges(
      "retrieve_evidence",
      (state) =>
        state.status === "analyzing"
          ? "gap_analysis"
          : "finish",
    )

    .addConditionalEdges(
       "gap_analysis",
       (state) =>
         state.status === "analyzing"
          ? "validate_findings"
          : "finish",
   )

    .addEdge("validate_findings", "finish")
    .addEdge(
      "finish",
      END,
    )

    .compile();

export function runComplianceAgent(input: unknown, reanalysis?: Reanalysis) {
  const validated = AgentInputSchema.parse(input);
  return executeAnalysis(validated, reanalysis, (analysisId, signal) =>
    complianceAgentGraph.invoke({
      run_id: analysisId,
      input: validated,
      started_at: new Date().toISOString(),
    }, { signal }),
  );
}
