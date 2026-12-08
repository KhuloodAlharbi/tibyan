// Request list for "My requests" (every request: there are no accounts): kept in server memory, so it resets when
// the server restarts. The real data is in Azure Storage (documents and
// request.json); this only tracks drafts and progress for the UI.
// TODO(backend): replace these functions with calls to the real requests API
// (see docs/backend.md). Keep the signatures and the pages won't change.

import "server-only";

import { highestRequestNumber } from "@backend/azure/storage";
import { requestConfig } from "@backend/config/requests";

import { EMPTY_REQUEST, type RequestFormValues } from "./schema";
import type {
  AppLocale,
  ExpectedBlob,
  RequestSummary,
  StoredRequest,
} from "./types";

// On globalThis so dev hot reloads keep the data.
const g = globalThis as typeof globalThis & {
  tibyanRequestStore?: {
    /** Next REQ number, once read from storage */
    next: number | null;
    seeding: Promise<void> | null;
    items: Map<string, StoredRequest>;
  };
};
const db = (g.tibyanRequestStore ??= {
  next: null,
  seeding: null,
  items: new Map(),
});

/**
 * The next request ID: REQ-011, REQ-012, ...
 * Starts after the highest REQ number already in storage, so a server
 * restart never reuses a folder.
 * TODO(backend): the real backend must own this sequence.
 */
async function nextRequestId() {
  if (db.next === null) {
    db.seeding ??= highestRequestNumber()
      .then((highest) => {
        db.next ??= Math.max(requestConfig.firstRequestNumber, highest + 1);
      })
      .finally(() => {
        db.seeding = null;
      });
    await db.seeding;
  }
  const n = db.next!;
  db.next = n + 1;
  return `REQ-${String(n).padStart(3, "0")}`;
}

/** All requests, newest first. */
export function listRequests(): RequestSummary[] {
  return [...db.items.values()]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(toSummary);
}

/** A draft or unfinished submission that can be continued, or null. */
export function getResumable(id: string) {
  const r = db.items.get(id);
  return r && r.status !== "submitted" ? r : null;
}

/** A submission that was started and hasn't finished, or null. */
export function getUploading(id: string) {
  const r = db.items.get(id);
  return r && r.status === "uploading" ? r : null;
}

/** Drafts don't keep files: the files only exist in the browser. */
export async function saveDraft(
  values: RequestFormValues,
  draftId?: string,
): Promise<RequestSummary> {
  const existing = draftId ? getResumable(draftId) : null;
  const now = new Date().toISOString();
  const request: StoredRequest = {
    id: existing?.id ?? (await nextRequestId()),
    status: "draft",
    values: { ...values, documents: EMPTY_REQUEST.documents },
    folder: existing?.folder ?? null,
    locale: existing?.locale ?? null,
    expected: [],
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    submittedAt: null,
  };
  db.items.set(request.id, request);
  return toSummary(request);
}

/** Reserves the request ID for a new submission (or the draft's own ID). */
export async function reserveId(draftId?: string) {
  const existing = draftId ? getResumable(draftId) : null;
  return existing
    ? { id: existing.id, existing }
    : { id: await nextRequestId() };
}

/** Records that the browser is uploading this request's documents. */
export function beginUpload(input: {
  id: string;
  values: RequestFormValues;
  folder: string;
  locale: AppLocale;
  expected: ExpectedBlob[];
}) {
  const now = new Date().toISOString();
  const existing = db.items.get(input.id);
  const request: StoredRequest = {
    ...input,
    values: input.values,
    status: "uploading",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    submittedAt: null,
  };
  db.items.set(request.id, request);
  return request;
}

/** request.json is written: the request is submitted. */
export function markSubmitted(id: string, submittedAt: Date) {
  const r = db.items.get(id);
  if (!r) throw new Error(`Unknown request ${id}`);
  r.status = "submitted";
  r.submittedAt = submittedAt.toISOString();
  r.updatedAt = r.submittedAt;
  return toSummary(r);
}

function toSummary(r: StoredRequest): RequestSummary {
  return {
    id: r.id,
    status: r.status,
    requestTitle: r.values.requestTitle,
    providerName: r.values.providerName,
    requestDescription: r.values.requestDescription,
    documentNames: Object.values(r.values.documents)
      .filter((f) => f !== null)
      .map((f) => f.name),
    submittedAt: r.submittedAt,
  };
}
