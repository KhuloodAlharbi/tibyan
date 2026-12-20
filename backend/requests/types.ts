import type { Decision } from "./decision";
import type { RequestFormValues } from "./schema";

/**
 * - draft: saved, not sent.
 * - uploading: request ID and folder assigned, documents being uploaded.
 *   request.json isn't written yet, so the pipeline doesn't see it.
 *   It can be continued from My requests.
 * - submitted: documents checked and request.json written with
 *   request_status "Pending Review". The officer's decision changes it in
 *   PostgreSQL only; request.json stays as it was submitted.
 */
export type RequestState = "draft" | "uploading" | "submitted";

/** Where a request stands: not sent, waiting for review, or decided. */
export type RequestStage = RequestState | Decision;

export type AppLocale = "en" | "ar";

/** One document the browser must upload. */
export interface ExpectedBlob {
  /** Links to the browser's File (FileMeta.key) */
  key: string;
  /** Full path, e.g. raw/requests/submitted_documents/REQ-011/sla.pdf */
  path: string;
  size: number;
  kind: "pdf" | "png" | "jpg";
}

export interface StoredRequest {
  /** request_id, e.g. "REQ-011" */
  id: string;
  status: RequestState;
  values: RequestFormValues;
  /** Request folder (ends with /), once a submission has started */
  folder: string | null;
  /** Language used when submitting */
  locale: AppLocale | null;
  expected: ExpectedBlob[];
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
}

/** What the pages show. Never the whole stored record. */
export interface RequestSummary {
  id: string;
  status: RequestStage;
  requestTitle: string;
  providerName: string;
  requestDescription: string;
  documentNames: string[];
  /** ISO date, or null until submitted */
  submittedAt: string | null;
}

export type DocumentKind = ExpectedBlob["kind"];

/** One submitted document, as the detail page shows it. No storage path. */
export interface SubmittedDocument {
  /** Stored name without extension, e.g. "risk_assessment" */
  slot: string;
  kind: DocumentKind;
  sizeBytes: number;
}

/** One submitted request, as the detail page shows it. */
export interface SubmittedRequest {
  id: string;
  requestTitle: string;
  providerName: string;
  requestDescription: string;
  status: RequestStage;
  /** The officer's latest decision */
  decision: { note: string; decidedAt: string } | null;
  /** request_date, YYYY-MM-DD (Riyadh) */
  requestDate: string;
  /** ISO date-time */
  submittedAt: string | null;
  documents: SubmittedDocument[];
}

export type FailReason = "invalid" | "storage" | "not-found";

export type SaveResult =
  { ok: true; request: RequestSummary } | { ok: false; reason: FailReason };

/** Where the browser uploads one file. The URL is a short-lived SAS link. */
export interface UploadTarget {
  key: string;
  blobPath: string;
  url: string;
  contentType: string;
  expiresAt: string;
}

export type StartResult =
  | { ok: true; requestId: string; uploads: UploadTarget[] }
  | { ok: false; reason: FailReason };

/** Why the server refused an uploaded document. It deletes the blob. */
export type FileRejection = "missing" | "size" | "type";

export type CompleteResult =
  | { ok: true; request: RequestSummary }
  | { ok: false; reason: FailReason }
  | {
      ok: false;
      reason: "files";
      rejected: { key: string; problem: FileRejection }[];
    };
