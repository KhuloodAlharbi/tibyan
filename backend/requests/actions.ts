"use server";

// Server actions for the request form. Each one checks the session and
// validates again: never trust what the browser sends.
//
// Submitting is two steps, so files never pass through this server:
// 1. startSubmission: assigns the request ID and folder, returns one
//    short-lived upload link per document. The browser uploads to them.
// 2. completeSubmission: checks every document really arrived and is what
//    it claims to be, then writes request.json LAST. The data pipeline
//    starts on request.json, so it never sees a half-finished request.

import { getSessionUser } from "@backend/auth/session";
import {
  blobExists,
  blobHead,
  blobSize,
  deleteBlob,
  listFolder,
  requestFolder,
  storageError,
  uploadUrl,
  writeNewJson,
} from "@backend/azure/storage";
import { requestConfig } from "@backend/config/requests";
import { getLocale } from "next-intl/server";

import {
  contentTypeOf,
  expectedBlobs,
  matchesSignature,
  SIGNATURE_BYTES,
} from "./blobs";
import { assertValidRecord, serializeRecord, toRequestJson } from "./record";
import { draftSchema, submitSchema } from "./schema";
import {
  beginUpload,
  getUploading,
  markSubmitted,
  reserveId,
  saveDraft,
} from "./store";
import type {
  AppLocale,
  CompleteResult,
  FileRejection,
  SaveResult,
  StartResult,
} from "./types";

const EMPLOYEE_ID = /^EMP-[A-Z0-9-]+$/;
const REQUEST_ID = /^REQ-[0-9]{3,}$/;

/** The signed-in employee's employee_id, or null. */
async function employeeId() {
  const user = await getSessionUser();
  return user?.role === "employee" && EMPLOYEE_ID.test(user.id)
    ? user.id
    : null;
}

// Requests being completed right now, so a double click can't run it twice.
const g = globalThis as typeof globalThis & { tibyanCompleting?: Set<string> };
const completing = (g.tibyanCompleting ??= new Set());

export async function startSubmission(
  values: unknown,
  draftId?: string,
): Promise<StartResult> {
  const ownerId = await employeeId();
  if (!ownerId) return { ok: false, reason: "signed-out" };
  const parsed = submitSchema().safeParse(values);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  if (draftId !== undefined && !REQUEST_ID.test(draftId)) {
    return { ok: false, reason: "invalid" };
  }
  const locale = (await getLocale()) === "ar" ? "ar" : ("en" as AppLocale);

  try {
    const { id } = await reserveId(ownerId, draftId);
    const folder = requestFolder(ownerId, id);
    if (await blobExists(`${folder}${requestConfig.storage.recordName}`)) {
      // Already submitted: never touch that folder again.
      console.error(`[requests] ${id} already has a request.json`);
      return { ok: false, reason: "invalid" };
    }
    const expected = expectedBlobs(folder, parsed.data.documents);

    // Continuing an unfinished submission: remove files that are no longer
    // part of it (for example an additional file the employee removed).
    const keep = new Set(expected.map((b) => b.path));
    for (const path of await listFolder(folder)) {
      if (!keep.has(path)) await deleteBlob(path);
    }

    const uploads = await Promise.all(
      expected.map(async (b) => ({
        key: b.key,
        blobPath: b.path,
        contentType: contentTypeOf(b.kind),
        ...(await uploadUrl(b.path)),
      })),
    );
    beginUpload({ id, ownerId, values: parsed.data, folder, locale, expected });
    return { ok: true, requestId: id, uploads };
  } catch (error) {
    console.error(`[requests] start failed: ${storageError(error)}`);
    return { ok: false, reason: "storage" };
  }
}

export async function completeSubmission(
  requestId: unknown,
): Promise<CompleteResult> {
  const ownerId = await employeeId();
  if (!ownerId) return { ok: false, reason: "signed-out" };
  if (typeof requestId !== "string" || !REQUEST_ID.test(requestId)) {
    return { ok: false, reason: "invalid" };
  }
  // Only the employee who started it, and only while it's uploading.
  const request = getUploading(requestId, ownerId);
  if (!request) return { ok: false, reason: "not-found" };
  if (completing.has(requestId)) return { ok: false, reason: "invalid" };
  completing.add(requestId);

  try {
    const rejected: { key: string; problem: FileRejection }[] = [];
    for (const blob of request.expected) {
      const problem = await checkBlob(blob);
      if (problem) {
        // Never leave a bad file where the pipeline could read it.
        if (problem !== "missing") await deleteBlob(blob.path);
        rejected.push({ key: blob.key, problem });
      }
    }
    if (rejected.length) return { ok: false, reason: "files", rejected };

    const submittedAt = new Date();
    const record = toRequestJson(request, submittedAt);
    assertValidRecord(record); // throws: an invalid record is never written
    await writeNewJson(
      `${request.folder}${requestConfig.storage.recordName}`,
      serializeRecord(record),
    );
    return { ok: true, request: markSubmitted(requestId, submittedAt) };
  } catch (error) {
    console.error(
      `[requests] complete ${requestId} failed: ${
        error instanceof Error && error.message.startsWith("request.json")
          ? error.message
          : storageError(error)
      }`,
    );
    return { ok: false, reason: "storage" };
  } finally {
    completing.delete(requestId);
  }
}

/** Checks one uploaded document. Null if it's fine. */
async function checkBlob(blob: {
  path: string;
  size: number;
  kind: "pdf" | "png" | "jpg";
}): Promise<FileRejection | null> {
  const size = await blobSize(blob.path);
  if (size === null) return "missing";
  if (size > requestConfig.files.maxBytes || size !== blob.size) return "size";
  if (size < SIGNATURE_BYTES) return "type"; // too small to be a real document
  const head = await blobHead(blob.path, SIGNATURE_BYTES);
  return matchesSignature(blob.kind, head) ? null : "type";
}

export async function saveDraftAction(
  values: unknown,
  draftId?: string,
): Promise<SaveResult> {
  const ownerId = await employeeId();
  if (!ownerId) return { ok: false, reason: "signed-out" };
  const parsed = draftSchema.safeParse(values);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  try {
    return {
      ok: true,
      request: await saveDraft(ownerId, parsed.data, draftId),
    };
  } catch (error) {
    console.error(`[requests] save draft failed: ${storageError(error)}`);
    return { ok: false, reason: "storage" };
  }
}
