// Which file goes where, and checking what actually arrived. Server only.

import "server-only";

import { requestConfig } from "@backend/config/requests";

import type { RequestFormValues } from "./schema";
import type { ExpectedBlob } from "./types";

const { storage } = requestConfig;

const CONTENT_TYPES = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
} as const;

/** The stored extension from an already validated file name (jpeg → jpg). */
function kindOf(fileName: string): ExpectedBlob["kind"] {
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "pdf" || ext === "png") return ext;
  if (ext === "jpg" || ext === "jpeg") return "jpg";
  throw new Error("Unexpected file type after validation");
}

/**
 * One entry per attached document, with its fixed stored name:
 * risk_assessment, sla, compliance_statement, additional_01..10.
 */
export function expectedBlobs(
  folder: string,
  documents: RequestFormValues["documents"],
): ExpectedBlob[] {
  const named = requestConfig.requiredDocuments.flatMap((slot) => {
    const file = documents[slot];
    return file ? [{ file, base: storage.blobNames[slot] }] : [];
  });
  const additional = documents.additional.map((file, i) => ({
    file,
    base: `${storage.additionalPrefix}${String(i + 1).padStart(2, "0")}`,
  }));
  return [...named, ...additional].map(({ file, base }) => {
    const kind = kindOf(file.name);
    return {
      key: file.key,
      path: `${folder}${base}.${kind}`,
      size: file.size,
      kind,
    };
  });
}

export function contentTypeOf(kind: ExpectedBlob["kind"]) {
  return CONTENT_TYPES[kind];
}

/** Bytes needed to recognise a file. */
export const SIGNATURE_BYTES = 8;

const SIGNATURES: Record<ExpectedBlob["kind"], number[]> = {
  pdf: [0x25, 0x50, 0x44, 0x46], // %PDF
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  jpg: [0xff, 0xd8, 0xff],
};

/** True if the first bytes are really this kind of file. */
export function matchesSignature(kind: ExpectedBlob["kind"], head: Buffer) {
  const sig = SIGNATURES[kind];
  return head.length >= sig.length && sig.every((b, i) => head[i] === b);
}
