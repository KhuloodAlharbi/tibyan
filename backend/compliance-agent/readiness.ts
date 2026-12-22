// Is a submitted request ready to assess? The pipeline's readiness file says
// so; this checks that it still describes the files submitted now.

import "server-only";

import { createHash } from "node:crypto";

import { z } from "zod";

import { isExtractedPagesPath, readBlob, readReadinessFile } from "../azure/storage";
import { documentBlob } from "../requests/store";
import { type DocumentType,DocumentTypeSchema } from "./schemas";

const MarkerSchema = z.object({
  request_id: z.string(),
  status: z.enum(["ready", "not_ready"]),
  passed_documents: z.number().int().nonnegative(),
  documents: z.array(z.object({
    slot: DocumentTypeSchema,
    source_blob_path: z.string(),
    file_sha256: z.string().regex(/^[0-9a-f]{64}$/),
    output_path: z.string(),
  })),
  reasons: z.array(z.string()),
});

export type Readiness =
  // The pipeline has not reported on this request yet
  | { state: "processing" }
  | { state: "not_ready"; passed: number; reasons: string[] }
  // The report is about files that are no longer the submitted ones
  | { state: "stale" }
  | { state: "ready"; identity: string; paths: Record<DocumentType, string> };

export const workerEnabled = () => process.env.COMPLIANCE_WORKER_ENABLED === "true";

/**
 * Temporary: keeps the test requests made before this time away from the
 * worker. A fixed setting such as 2026-12-22T09:00:00+03:00, never "now", so a
 * restart does not move it. Null (missing or unreadable) means assess nothing.
 */
export function activatedAt(): Date | null {
  const value = z.iso.datetime({ offset: true }).safeParse(process.env.COMPLIANCE_WORKER_ACTIVATED_AT?.trim());
  return value.success ? new Date(value.data) : null;
}

/** verify=false skips reading the files: enough to show a status. */
export async function checkReadiness(requestId: string, verify = true): Promise<Readiness> {
  const text = await readReadinessFile(requestId);
  if (!text) return { state: "processing" };
  const marker = MarkerSchema.parse(JSON.parse(text));
  if (marker.request_id !== requestId) throw new Error("READINESS_REQUEST_MISMATCH");

  if (marker.status !== "ready") {
    return { state: "not_ready", passed: marker.passed_documents, reasons: marker.reasons };
  }
  const slots = DocumentTypeSchema.options;
  const bySlot = new Map(marker.documents.map((document) => [document.slot, document]));
  if (marker.documents.length !== slots.length || !slots.every((slot) => bySlot.has(slot))) {
    throw new Error("READINESS_INCOMPLETE");
  }
  const paths = Object.fromEntries(
    slots.map((slot) => [slot, bySlot.get(slot)!.output_path]),
  ) as Record<DocumentType, string>;
  if (!slots.every((slot) => isExtractedPagesPath(requestId, paths[slot]))) {
    throw new Error("READINESS_BAD_PATH");
  }

  if (verify) {
    for (const slot of slots) {
      const expected = bySlot.get(slot)!;
      const current = await documentBlob(requestId, slot);
      if (!current || current.path !== expected.source_blob_path) return { state: "stale" };
      const hash = createHash("sha256").update(await readBlob(current.path)).digest("hex");
      if (hash !== expected.file_sha256) return { state: "stale" };
    }
  }
  // Only the files: validating the same ones again is not a new submission.
  const identity = createHash("sha256")
    .update(slots.map((slot) => `${slot}:${bySlot.get(slot)!.file_sha256}`).join("\n"))
    .digest("hex");
  return { state: "ready", identity, paths };
}
