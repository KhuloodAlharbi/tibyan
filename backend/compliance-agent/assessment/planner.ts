import "server-only";

import { agentConfig } from "../config";

import type { DocumentType } from "../schemas";

import type {
  ComplianceRetrievalResponse,
  RegulatoryRequirement,
  RetrievedEvidence,
  DocumentRetrieval,
} from "../retrieval-schema";

export interface AssessmentTask {
  task_id: string;

  requirement: RegulatoryRequirement;

  document_type: DocumentType;

  document_id: string | null;

  clauses: DocumentRetrieval["clauses"];

  regulation_evidence: RetrievedEvidence[];

  source_evidence: RetrievedEvidence[];

  issues: string[];
}

export interface AssessmentPlan {
  tasks: AssessmentTask[];
  issues: string[];
  total_requirements: number;
  total_tasks: number;
}

function uniqueEvidence(
  evidence: RetrievedEvidence[],
): RetrievedEvidence[] {
  const unique = new Map<string, RetrievedEvidence>();

  for (const item of evidence) {
    if (!unique.has(item.chunk_id)) {
      unique.set(item.chunk_id, item);
    }
  }

  return [...unique.values()];
}

export function buildAssessmentPlan(
  evidence: ComplianceRetrievalResponse,
): AssessmentPlan {
  const tasks: AssessmentTask[] = [];

  const issues: string[] = [];

  const taskIds = new Set<string>();

  const requirementIds = new Set<string>();

  const requiredDocuments =
    agentConfig.requiredDocuments;

  const allEvidence = uniqueEvidence(
    evidence.documents.flatMap((document) =>
      document.retrievals
        .filter((retrieval) => retrieval.error === null)
        .flatMap((retrieval) => retrieval.results),
    ),
  );

  const evidenceById = new Map(
    allEvidence.map((item) => [
      item.chunk_id,
      item,
    ]),
  );

  if (evidence.issues.length > 0) {
    issues.push(
      "REGULATORY_REQUIREMENT_EXTRACTION_ISSUES",
    );
  }

  for (const requirement of evidence.requirements) {
    if (requirementIds.has(requirement.requirement_id)) {
      throw new Error("DUPLICATE_REQUIREMENT_ID");
    }

    requirementIds.add(requirement.requirement_id);

    const applicableTypes = requiredDocuments.filter(
      (type) =>
        requirement.document_types.includes(type),
    );

    const unsupportedTypes =
      requirement.document_types.filter(
        (type) =>
          !requiredDocuments.some(
            (supported) => supported === type,
          ),
      );

    if (unsupportedTypes.length > 0) {
      issues.push(
        `UNSUPPORTED_DOCUMENT_MAPPING:${requirement.requirement_id}`,
      );
    }

    if (applicableTypes.length === 0) {
      issues.push(
        `UNMAPPED_REQUIREMENT:${requirement.requirement_id}`,
      );

      continue;
    }

    for (const documentType of applicableTypes) {
      const taskId =
        `${requirement.requirement_id}:${documentType}`;

      if (taskIds.has(taskId)) {
        continue;
      }

      taskIds.add(taskId);

      const document = evidence.documents.find(
        (item) =>
          item.document_type === documentType,
      );

      const taskIssues: string[] = [];

      if (!document) {
        taskIssues.push(
          "DOCUMENT_RETRIEVAL_NOT_FOUND",
        );
      }

      if (
        document &&
        !document.requirement_ids.includes(
          requirement.requirement_id,
        )
      ) {
        taskIssues.push(
          "REQUIREMENT_MAPPING_MISMATCH",
        );
      }

      const relevantRetrievals =
        document?.retrievals.filter(
          (retrieval) =>
            retrieval.query.origins.some(
              (origin) =>
                origin.document_id ===
                  document.document_id &&
                origin.path === "requirement" &&
                origin.requirement_id ===
                  requirement.requirement_id,
            ),
        ) ?? [];

      const successfulRetrievals =
        relevantRetrievals.filter(
          (retrieval) => retrieval.error === null,
        );

      const regulationEvidence = uniqueEvidence(
        successfulRetrievals.flatMap(
          (retrieval) => retrieval.results,
        ),
      );

      const sourceEvidence =
        requirement.source_chunk_ids.flatMap(
          (chunkId) => {
            const source = evidenceById.get(chunkId);

            return source ? [source] : [];
          },
        );

      if (relevantRetrievals.length === 0) {
        taskIssues.push(
          "NO_REQUIREMENT_RETRIEVAL",
        );
      }

      if (
        relevantRetrievals.some(
          (retrieval) => retrieval.error !== null,
        )
      ) {
        taskIssues.push(
          "REQUIREMENT_RETRIEVAL_FAILED",
        );
      }

      if (regulationEvidence.length === 0) {
        taskIssues.push(
          "NO_REGULATORY_EVIDENCE",
        );
      }

      if (
        requirement.source_chunk_ids.length === 0 ||
        requirement.source_chunk_ids.some(
          (id) => !evidenceById.has(id),
        )
      ) {
        taskIssues.push(
          "INCOMPLETE_REQUIREMENT_SOURCE_EVIDENCE",
        );
      }

      if (!document?.clauses.length) {
        taskIssues.push(
          "NO_EXTRACTED_CLAUSES",
        );
      }

      if (document?.issues.length) {
        taskIssues.push(
          "DOCUMENT_RETRIEVAL_ISSUES",
        );
      }

      tasks.push({
        task_id: taskId,

        requirement,

        document_type: documentType,

        document_id:
          document?.document_id ?? null,

        clauses: document?.clauses ?? [],

        regulation_evidence: uniqueEvidence([
          ...sourceEvidence,
          ...regulationEvidence,
        ]),

        source_evidence:
          uniqueEvidence(sourceEvidence),

        issues: taskIssues,
      });
    }
  }

  return {
    tasks,
    issues: [...new Set(issues)],
    total_requirements:
      evidence.requirements.length,
    total_tasks: tasks.length,
  };
}