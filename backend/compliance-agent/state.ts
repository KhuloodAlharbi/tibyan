
import { Annotation } from "@langchain/langgraph";

import type { DocumentText } from "../assistant/documents";
import type { SubmittedRequest } from "../requests/types";
import type { Analysis } from "./repository";
import type {
  ComplianceRetrievalResponse,
} from "./retrieval-schema";
import type { Fingerprint, RetryState } from "./retry-state";
import type {
  AgentInput,
  AssessmentContext,
  ComplianceReport,
  DocumentReadiness,
  DocumentType,
  FinalAssessment,
  Finding,
  MadeBy,
  NotAssessed,
  Recommendation,
  RequestInfo,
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

/** Chosen by code, never by the model. Only "analysis" runs on its own. */
export type AgentOperation = "analysis" | "report" | "recommendations";

export const AgentState = Annotation.Root({
  operation: Annotation<AgentOperation>(),

  // The saved version the report and recommendations paths work from
  analysis: Annotation<Analysis | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // Request details saved with that version
  request_info: Annotation<RequestInfo | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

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

  // Extraction paths named by the readiness file
  pinned_paths: Annotation<Partial<Record<DocumentType, string>>>({
    reducer: (_, next) => next,
    default: () => ({}),
  }),

  // Accepted requirements that got no assessment
  not_assessed: Annotation<NotAssessed[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),

  // Compliance retrieval results
  evidence: Annotation<ComplianceRetrievalResponse | null>({
  reducer: (_, next) => next,
  default: () => null,
}),

  // Fingerprint of the submitted files
  submission_identity: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // The partial version a selective retry starts from
  retry_from: Annotation<Analysis | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // What this run's results depend on
  fingerprint: Annotation<Fingerprint | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // What a later selective retry needs
  retry: Annotation<RetryState | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  made_by: Annotation<MadeBy | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // Set by a selective retry, which has no retrieval response to derive it from
  coverage: Annotation<AssessmentContext["coverage"] | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  // The model's final assessment, for the chat
  final_assessment: Annotation<FinalAssessment | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),

  narrative_failed: Annotation<boolean>({
    reducer: (_, next) => next,
    default: () => false,
  }),

  // Compliance findings
  findings: Annotation<Finding[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),

  // Planned assessments that failed technically and have no finding
  failed_tasks: Annotation<string[]>({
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
