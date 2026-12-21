
import "server-only";

import { agentConfig } from "../config";

import {
  ComplianceRetrievalResponseSchema,
} from "../retrieval-schema";
import { currentFingerprint, retrievalBaseUrl } from "../retry-state";

import type {
  ComplianceAgentState,
  ComplianceAgentUpdate,
} from "../state";

export async function retrieveEvidence(
  state: ComplianceAgentState,
): Promise<ComplianceAgentUpdate> {
  const requiredDocuments = agentConfig.requiredDocuments;

  const allReady = requiredDocuments.every(
    (type) =>
      state.documents.some(
        (doc) =>
          doc.document_type === type &&
          doc.status === "ready",
      ) &&
      Boolean(state.document_paths[type]),
  );

  if (!allReady) {
    return {
      status: "failed",
      errors: ["DOCUMENTS_NOT_READY_FOR_RETRIEVAL"],
    };
  }

  // Taken before searching, so a change during the run is noticed later.
  const fingerprint = await currentFingerprint(state);

  const payload = {
    regulation_id: agentConfig.requirementsRegulationId,
    documents: state.document_paths,
    regulation_ids: null,
    semantic_k: agentConfig.retrieval.semanticK,
    keyword_k: agentConfig.retrieval.keywordK,
    top_k: agentConfig.retrieval.topK,
  };

  try {
    const response = await fetch(
      `${retrievalBaseUrl()}/compliance/retrieve`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: AbortSignal.timeout(600_000),
      },
    );

    if (!response.ok) {
      return {
        status: "failed",
        errors: [`RETRIEVAL_HTTP_${response.status}`],
      };
    }

    const parsed =
      ComplianceRetrievalResponseSchema.safeParse(
        await response.json(),
      );

    if (!parsed.success) {
      return {
        status: "failed",
        errors: ["INVALID_RETRIEVAL_RESPONSE"],
      };
    }

    const evidence = parsed.data;

    if (
      evidence.regulation_id !==
      agentConfig.requirementsRegulationId
    ) {
      return {
        status: "failed",
        errors: ["REGULATION_ID_MISMATCH"],
      };
    }

    const returnedTypes = new Set(
      evidence.documents.map(
        (doc) => doc.document_type,
      ),
    );

    if (
      evidence.documents.length !== requiredDocuments.length ||
      !requiredDocuments.every(
        (type) => returnedTypes.has(type),
      )
    ) {
      return {
        status: "failed",
        errors: ["INCOMPLETE_RETRIEVAL_DOCUMENTS"],
      };
    }

    if (evidence.requirements.length === 0) {
      return {
        status: "failed",
        errors: ["NO_REGULATORY_REQUIREMENTS"],
      };
    }

    const limitations: string[] = [];

    if (evidence.issues.length > 0) {
      limitations.push(
        "REGULATORY_REQUIREMENT_EXTRACTION_ISSUES",
      );
    }

    for (const doc of evidence.documents) {
      if (doc.issues.length > 0) {
        limitations.push(
          `DOCUMENT_RETRIEVAL_ISSUES:${doc.document_type}`,
        );
      }

      const failedQueries = doc.retrievals.filter(
        (item) => item.error !== null,
      ).length;

      if (failedQueries > 0) {
        limitations.push(
          `FAILED_QUERIES:${doc.document_type}:${failedQueries}`,
        );
      }

      const hasEvidence = doc.retrievals.some(
        (item) =>
          item.error === null &&
          item.results.length > 0,
      );

      if (!hasEvidence) {
        limitations.push(
          `NO_REGULATORY_EVIDENCE:${doc.document_type}`,
        );
      }
    }

    return {
      status: "analyzing",
      evidence,
      fingerprint,
      limitations,
    };
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      error.name === "TimeoutError";

    return {
      status: "failed",
      errors: [
        timedOut
          ? "RETRIEVAL_TIMEOUT"
          : "RETRIEVAL_REQUEST_FAILED",
      ],
    };
  }
}
