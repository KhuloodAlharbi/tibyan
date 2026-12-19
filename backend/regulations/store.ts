// The regulation PDFs in storage, and whether the assistant can search them.
// The app only adds PDFs. The Databricks pipeline reads them and fills
// rag.regulation_chunks; the app never writes there.

import "server-only";

import { createHash } from "node:crypto";

import {
  listRegulationBlobs,
  storageError,
  writeNewRegulation,
} from "@backend/azure/storage";
import { query } from "@backend/db";

import {
  isGroup,
  pdfProblem,
  regulationConfig,
  type RegulationFile,
  type RegulationGroup,
  storedName,
  type UploadProblem,
} from "./config";

/** The same key for a stored file and the path the pipeline recorded for it. */
function fileKey(path: string) {
  const folder = path.slice(0, path.lastIndexOf("/") + 1);
  // The pipeline ends names with a hash: <name>_92cc8c22.pdf
  const name = path.slice(folder.length).replace(/_[0-9a-f]{8}(\.pdf)$/i, "$1");
  return (folder + (storedName(name) ?? name)).toLowerCase();
}

/** Files the pipeline has processed, and their regulations ready to search. */
function processedFiles() {
  return query<{ path: string; sha256: string | null; regulations: number }>(
    `SELECT metadata ->> 'source_blob_path' AS path,
            max(metadata ->> 'file_sha256') AS sha256,
            (count(DISTINCT regulation_id) FILTER (
               WHERE version_status = 'current'
                 AND metadata ->> 'indexable' = 'true'))::int AS regulations
     FROM rag.regulation_chunks
     WHERE metadata ->> 'source_blob_path' IS NOT NULL
     GROUP BY 1`,
  );
}

/** Every regulation PDF, newest first. */
export async function listRegulationFiles(): Promise<RegulationFile[]> {
  const [blobs, processed] = await Promise.all([
    listRegulationBlobs(),
    processedFiles(),
  ]);
  return blobs
    .flatMap((blob) => {
      const [group, name, ...rest] = blob.path
        .slice(regulationConfig.root.length)
        .split("/");
      if (!isGroup(group) || !name || rest.length || !/\.pdf$/i.test(name)) {
        return [];
      }
      const match = processed.find(
        (p) =>
          (blob.sha256 && p.sha256 === blob.sha256) ||
          fileKey(p.path) === fileKey(blob.path),
      );
      return [
        {
          path: blob.path,
          group,
          name,
          size: blob.size,
          uploadedAt: blob.modifiedAt.toISOString(),
          regulations: match?.regulations ?? 0,
        },
      ];
    })
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

/**
 * Checks a PDF, then saves it where the pipeline reads. Nothing is written
 * until every check passes, and an existing file is never replaced.
 */
export async function addRegulation(
  group: RegulationGroup,
  fileName: string,
  body: Buffer,
): Promise<UploadProblem | null> {
  const problem = pdfProblem({ name: fileName, size: body.length });
  if (problem) return problem;
  const name = storedName(fileName);
  if (!name || body.subarray(0, 5).toString("latin1") !== "%PDF-") {
    return "type";
  }

  const path = `${regulationConfig.root}${group}/${name}`;
  const sha256 = createHash("sha256").update(body).digest("hex");
  try {
    const [blobs, processed] = await Promise.all([
      listRegulationBlobs(),
      processedFiles(),
    ]);
    if ([...blobs, ...processed].some((file) => file.sha256 === sha256)) {
      return "duplicate";
    }
    if (blobs.some((blob) => fileKey(blob.path) === fileKey(path))) {
      return "exists";
    }
    return (await writeNewRegulation(path, body, sha256)) ? null : "exists";
  } catch (error) {
    console.error("[regulations] can't save file:", storageError(error));
    return "storage";
  }
}
