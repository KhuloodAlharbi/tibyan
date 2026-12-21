
import { Annotation } from "@langchain/langgraph";
import type { SubmittedRequest } from "../requests/types";
import type { DocumentText } from "../assistant/documents";

import type {
  ComplianceRetrievalResponse,
} from "./retrieval-schema";

import type {
  AgentInput,
  ComplianceReport,
  DocumentReadiness,
  DocumentType,
  Finding,
  Recommendation,
} from "./schemas";

export type AgentStatus =
  | "pending"
  | "loading_request"
  | "waiting_for_documents"
  | "retrieving_evidence"
  | "analyzing"
  | "generating_recommendations"
  | "generating_report"
  | "completed"
  | "failed";

export const AgentState = Annotation.Root({
  // Execution identity
  run_id: Annotation<string>(),

  // Agent input
  input: Annotation<AgentInput>(),

  // Execution status
  status: Annotation<AgentStatus>({
    reducer: (_, next) => next,
    default: () => "pending",
  }),

  // Request information
  request: Annotation<SubmittedRequest | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // Document readiness
  documents: Annotation<DocumentReadiness[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),

  // Validated document content
  document_contents: Annotation<DocumentText[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),

  // Validated Databricks extraction paths
  document_paths: Annotation<
    Partial<Record<DocumentType, string>>
  >({
    reducer: (_, next) => next,
    default: () => ({}),
  }),

  // Compliance retrieval results
  evidence: Annotation<ComplianceRetrievalResponse | null>({
  reducer: (_, next) => next,
  default: () => null,
}),

  // Compliance findings
  findings: Annotation<Finding[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),

  // Recommendations
  recommendations: Annotation<Recommendation[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),

  // Final report
  report: Annotation<ComplianceReport | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // PDF bytes for the storage layer, available when report rendering succeeds.
  report_pdf: Annotation<Uint8Array | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // Analysis limitations
  limitations: Annotation<string[]>({
    reducer: (previous, next) => [...previous, ...next],
    default: () => [],
  }),

  // Execution errors
  errors: Annotation<string[]>({
    reducer: (previous, next) => [...previous, ...next],
    default: () => [],
  }),

  // Execution timing
  started_at: Annotation<string>(),

  completed_at: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
});

export type ComplianceAgentState = typeof AgentState.State;
export type ComplianceAgentUpdate = typeof AgentState.Update;
