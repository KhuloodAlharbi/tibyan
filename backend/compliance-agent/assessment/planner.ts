import "server-only";

import { clauseReviewId } from "../clause-review";
import { agentConfig } from "../config";
import type {
  ComplianceRetrievalResponse,
  DocumentRetrieval,
  RegulatoryRequirement,
  RetrievedEvidence,
} from "../retrieval-schema";
import type { DocumentType, Finding } from "../schemas";

export interface AssessmentTask {
  task_id: string;

  requirement: RegulatoryRequirement;

  document_type: DocumentType;

  document_id: string | null;

  clauses: DocumentRetrieval["clauses"];

  regulation_evidence: RetrievedEvidence[];

  source_evidence: RetrievedEvidence[];

  submitted_document_types?: DocumentType[];

  issues: string[];

  /** Already assessed by the version being retried; only its review failed */
  evaluated?: Finding;

  /** What dates in the document are judged against (YYYY-MM-DD) */
  dates?: { submission_date: string | null; assessment_date: string };

  /**
   * Statements of another submitted document this check must be read with:
   * the contract's description of the outsourced service, for a licence or
   * registration. Context only; the finding cites this task's own document.
   */
  related_statements?: { document_type: DocumentType; page: number; text: string }[];
}

export interface AssessmentPlan {
  tasks: AssessmentTask[];
  issues: string[];
  /**
   * Statements not reviewed alone because a requirement check of their
   * document reads them as evidence (by ID, no text).
   */
  folded_statements: { document_type: DocumentType; clause_id: string }[];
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

/**
 * Statement kinds judged inside their document's requirement checks instead of
 * alone: a licence's activities, validity or restrictions are facts that only
 * mean something against the service described in another document. Reused
 * kinds from the extraction; the classification itself is unchanged.
 * "risk" stays standalone: its reviews carry gaps the requirement checks miss.
 */
export const FOLDED_KINDS = new Set(["licence_scope"]);

/** Which document describes the service a licence or registration must cover. */
const RELATED_DOCUMENTS: Partial<Record<DocumentType, DocumentType[]>> = {
  practice_license: ["contract"],
  commercial_registration: ["contract"],
};
// Bound on the related statements sent with one check.
const RELATED_LIMIT = { statements: 40, chars: 8000 };

function relatedStatements(evidence: ComplianceRetrievalResponse, documentType: DocumentType) {
  const out: NonNullable<AssessmentTask["related_statements"]> = [];
  let chars = 0;
  for (const type of RELATED_DOCUMENTS[documentType] ?? []) {
    const document = evidence.documents.find((item) => item.document_type === type);
    for (const clause of document?.clauses ?? []) {
      const text = clause.context ? `${clause.context}: ${clause.text}` : clause.text;
      if (out.length >= RELATED_LIMIT.statements || chars + text.length > RELATED_LIMIT.chars) return out;
      out.push({ document_type: type, page: clause.page_number, text });
      chars += text.length;
    }
  }
  return out;
}

export function buildAssessmentPlan(
  evidence: ComplianceRetrievalResponse,
  submittedDocumentTypes: DocumentType[] = [],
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

        submitted_document_types: [...submittedDocumentTypes],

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

        ...(RELATED_DOCUMENTS[documentType] ? { related_statements: relatedStatements(evidence, documentType) } : {}),
      });
    }
  }

  // A statement is folded only when a requirement check of its document will
  // read it; otherwise it keeps its own review, so nothing goes unjudged.
  const blocking = new Set(["DOCUMENT_RETRIEVAL_NOT_FOUND", "REQUIREMENT_MAPPING_MISMATCH", "INCOMPLETE_REQUIREMENT_SOURCE_EVIDENCE"]);
  const checked = new Set(tasks
    .filter((task) => task.requirement.source_chunk_ids.length > 0 && !task.issues.some((issue) => blocking.has(issue)))
    .map((task) => task.document_type));
  const folded: AssessmentPlan["folded_statements"] = [];
  const requirementTasks = [...tasks];
  for (const document of evidence.documents) {
    for (const clause of document.clauses) {
      const searches = document.retrievals.filter((r) => r.query.origins.some((o) =>
        o.path === "clause" && o.document_id === document.document_id && o.clause_id === clause.clause_id));
      const passages = uniqueEvidence(searches.filter((r) => !r.error).flatMap((r) => r.results));
      if (FOLDED_KINDS.has(clause.kind ?? "") && checked.has(document.document_type)) {
        folded.push({ document_type: document.document_type, clause_id: clause.clause_id });
        // The statement's own search results stay citeable in the checks that read it.
        for (const task of requirementTasks) {
          if (task.document_type !== document.document_type) continue;
          task.regulation_evidence = uniqueEvidence([...task.regulation_evidence, ...passages]);
        }
        continue;
      }
      const id = clauseReviewId(clause.clause_id);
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
    folded_statements: folded,
    total_requirements:
      evidence.requirements.length,
    total_tasks: tasks.length,
  };
}
