import "server-only";

import { agentConfig } from "../config";
import { clauseReviewId } from "../clause-review";

import type { DocumentType, Finding } from "../schemas";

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

  /** Already assessed by the version being retried; only its review failed */
  evaluated?: Finding;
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

/** A retrieved passage in the shape findings keep it. */
export function toRegulationEvidence(item: RetrievedEvidence) {
  return {
    chunk_id: item.chunk_id,
    regulation_id: item.regulation_id,
    regulation_title: item.regulation_title_ar ?? item.regulation_id,
    article_label: item.article_label,
    article_number: item.article_number,
    page_start: item.page_start,
    page_end: item.page_end,
    official_source_url: item.official_source_url,
    text: item.chunk_text,
  };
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

  // The chunk read by its ID wins over a search hit's copy.
  const evidenceById = new Map(
    [...allEvidence, ...(evidence.source_chunks ?? [])].map((item) => [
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

  for (const document of evidence.documents) {
    for (const clause of document.clauses) {
      const id = clauseReviewId(clause.clause_id);
      const searches = document.retrievals.filter((r) => r.query.origins.some((o) =>
        o.path === "clause" && o.document_id === document.document_id && o.clause_id === clause.clause_id));
      const passages = uniqueEvidence(searches.filter((r) => !r.error).flatMap((r) => r.results));
      tasks.push({
        task_id: `${id}:${document.document_type}`, document_type: document.document_type, document_id: document.document_id,
        clauses: [clause], regulation_evidence: passages, source_evidence: passages,
        requirement: { requirement_id: id, text: clause.text, document_types: [document.document_type],
          source_text: "", source_chunk_ids: passages.map((hit) => hit.chunk_id) },
        issues: searches.some((r) => r.error !== null) ? ["REQUIREMENT_RETRIEVAL_FAILED"] : [],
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
