
import "server-only";

import type { DocumentText } from "../../assistant/documents";
import { extractedPagesAt, extractedPagesWithPath } from "../../assistant/extracted";
import { readBlob } from "../../azure/storage";
import { documentBlob } from "../../requests/store";
import { agentConfig } from "../config";
import { setProgress } from "../progress";
import type {
  DocumentReadiness,
  DocumentType,
} from "../schemas";
import type {
  ComplianceAgentState,
  ComplianceAgentUpdate,
} from "../state";

interface ValidationResult {
  readiness: DocumentReadiness;
  content: DocumentText | null;
  path: string | null;
}

async function validateDocument(
  requestId: string,
  documentType: DocumentType,
  uploadedCount: number,
  /** The extraction a readiness file named; otherwise the newest one */
  pinnedPath?: string,
): Promise<ValidationResult> {
  const result = (
    status: DocumentReadiness["status"],
    reason: string | null,
    pagesRead = 0,
    content: DocumentText | null = null,
    path: string | null = null,
  ): ValidationResult => ({
    readiness: {
      document_type: documentType,
      status,
      pages_read: pagesRead,
      reason,
    },
    content,
    path,
  });

  if (uploadedCount === 0) {
    return result("missing", "DOCUMENT_NOT_UPLOADED");
  }

  if (uploadedCount > 1) {
    return result("failed", "DUPLICATE_DOCUMENT_SLOT");
  }

  try {
    const document = await documentBlob(
      requestId,
      documentType,
    );

    if (!document) {
      return result("failed", "DOCUMENT_NOT_ACCESSIBLE");
    }

    const bytes = await readBlob(document.path);

    if (bytes.length === 0) {
      return result("failed", "EMPTY_DOCUMENT");
    }

    // Only use validated Databricks extraction.
    const extracted = pinnedPath
      ? await extractedPagesAt(requestId, pinnedPath)
      : await extractedPagesWithPath(
          requestId,
          bytes,
        );

    if (!extracted) {
      return result(
        "processing",
        "VALIDATED_EXTRACTION_NOT_AVAILABLE",
      );
    }

    const { pages, path } = extracted;

    if (
      pages.length === 0 ||
      !pages.some((page) => page.text.trim())
    ) {
      return result("failed", "NO_EXTRACTED_TEXT");
    }

    const continuousPages = pages.every(
      (page, index) => page.page === index + 1,
    );

    if (!continuousPages) {
      return result(
        "failed",
        "INVALID_PAGE_SEQUENCE",
        pages.length,
      );
    }

    return result(
      "ready",
      null,
      pages.length,
      {
        ref: `${requestId}/${documentType}`,
        problem: null,
        pages,
        cut: false,
      },
      path,
    );
  } catch {
    return result(
      "failed",
      "DOCUMENT_VALIDATION_FAILED",
    );
  }
}

export async function validateDocuments(
  state: ComplianceAgentState,
): Promise<ComplianceAgentUpdate> {
  const request = state.request;

  if (!request) {
    return {
      status: "failed",
      errors: ["REQUEST_NOT_LOADED"],
    };
  }

  setProgress("reading_documents");
  const results = await Promise.all(
    agentConfig.requiredDocuments.map((type) =>
      validateDocument(
        request.id,
        type,
        request.documents.filter(
          (doc) => doc.slot === type,
        ).length,
        state.pinned_paths?.[type],
      ),
    ),
  );

  const documents = results.map(
    (item) => item.readiness,
  );

  const document_contents = results.flatMap(
    (item) => item.content ? [item.content] : [],
  );

  // Keep only paths that passed document validation.
  const document_paths: Partial<
    Record<DocumentType, string>
  > = {};

  for (const item of results) {
    if (
      item.readiness.status === "ready" &&
      item.path
    ) {
      document_paths[item.readiness.document_type] =
        item.path;
    }
  }

  const hasFailed = documents.some(
    (doc) => doc.status === "failed",
  );

  const hasProcessing = documents.some(
    (doc) => doc.status === "processing",
  );

  const hasMissing = documents.some(
    (doc) => doc.status === "missing",
  );

  const paths = Object.values(document_paths);

  const hasDuplicatePaths =
    new Set(paths).size !== paths.length;

  const errors: string[] = [];

  if (hasFailed) {
    errors.push("DOCUMENT_VALIDATION_FAILED");
  }

  if (hasMissing) {
    errors.push("REQUIRED_DOCUMENTS_MISSING");
  }

  if (hasDuplicatePaths) {
    errors.push("DUPLICATE_EXTRACTION_PATHS");
  }

  return {
    documents,
    document_contents,
    document_paths,

    limitations: results.flatMap((item) =>
      item.content?.pages.some((page) => "needsReview" in page && page.needsReview)
        ? [`PAGES_NEED_REVIEW:${item.readiness.document_type}`]
        : [],
    ),

    status:
      errors.length > 0
        ? "failed"
        : hasProcessing
          ? "waiting_for_documents"
          : "retrieving_evidence",

    errors,
  };
}
