
import "server-only";

import { query } from "../../db";
import { logEvent } from "../../logs";
import { hooksOf } from "../checkpoint";
import { agentConfig } from "../config";
import { recordService, RUN_HEADER, runFields, runLabel } from "../metrics";
import { setProgress } from "../progress";

import {
  type ComplianceRetrievalResponse,
  ComplianceRetrievalResponseSchema,
  type RetrievedEvidence,
} from "../retrieval-schema";
import { currentFingerprint, retrievalBaseUrl } from "../retry-state";

import type {
  ComplianceAgentState,
  ComplianceAgentUpdate,
} from "../state";

// The same eligibility rule the retrieval service reads requirements with.
const SOURCE_CHUNKS = `SELECT chunk_id, regulation_id, regulation_title_ar, article_label, article_number,
    page_start, page_end, official_source_url, version_status, chunk_text, metadata
  FROM rag.regulation_chunks
  WHERE chunk_id = ANY($1::text[]) AND version_status = 'current' AND metadata ->> 'indexable' = 'true'`;

/** The original passages the requirements cite. A missing one stays missing. */
async function sourceChunks(ids: string[]): Promise<RetrievedEvidence[]> {
  if (ids.length === 0) return [];
  const rows = await query<Omit<RetrievedEvidence, "rank" | "final_rank">>(SOURCE_CHUNKS, [ids]);
  // Not search results, so they have no real rank.
  return rows.map((row) => ({ ...row, rank: 1, final_rank: 1 }));
}

/** What the searches could not cover, as codes. */
function searchLimitations(evidence: ComplianceRetrievalResponse) {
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
  return limitations;
}

export async function retrieveEvidence(
  state: ComplianceAgentState,
  config?: { configurable?: Record<string, unknown> },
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

  // An interrupted run of this version already searched with the same input.
  const { checkpoint } = hooksOf(config);
  const kept = checkpoint?.evidence(fingerprint);
  if (kept) {
    void logEvent("llm", "assessment.resumed", { ...runFields(), checks: checkpoint?.resumed?.done.size });
    return { status: "analyzing", evidence: kept, fingerprint, limitations: searchLimitations(kept) };
  }

  const payload = {
    regulation_id: agentConfig.requirementsRegulationId,
    documents: state.document_paths,
    regulation_ids: null,
    semantic_k: agentConfig.retrieval.semanticK,
    keyword_k: agentConfig.retrieval.keywordK,
    top_k: agentConfig.retrieval.topK,
  };

  const run = runLabel();
  setProgress("extracting_clauses");
  try {
    const response = await fetch(
      `${retrievalBaseUrl()}/compliance/retrieve`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(run && { [RUN_HEADER]: run }),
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

    if (run) recordService(response);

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

    let source_chunks: RetrievedEvidence[];
    try {
      source_chunks = await sourceChunks([
        ...new Set(evidence.requirements.flatMap((item) => item.source_chunk_ids)),
      ]);
    } catch {
      return { status: "failed", errors: ["SOURCE_CHUNKS_UNAVAILABLE"] };
    }

    const complete = { ...evidence, source_chunks };
    await checkpoint?.start(fingerprint, complete);
    return {
      status: "analyzing",
      evidence: complete,
      fingerprint,
      limitations: searchLimitations(complete),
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
