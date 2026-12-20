// The regulation PDFs in storage, and whether the assistant can search them.
// The app adds PDFs, and replaces or deletes uploaded ones. The Databricks pipeline reads
// them and fills rag.regulation_chunks; the app only deletes a file's rows
// there, when the file is deleted.

import "server-only";

import { createHash } from "node:crypto";

import {
  deleteRegulationBlob,
  listRegulationBlobs,
  replaceRegulation,
  storageError,
  writeNewRegulation,
} from "@backend/azure/storage";
import { query, transaction } from "@backend/db";

import {
  type DeleteProblem,
  isGroup,
  pdfProblem,
  regulationConfig,
  type RegulationFile,
  type RegulationGroup,
  storedName,
  type UpdateProblem,
  type UploadProblem,
} from "./config";

/** The same key for a stored file and the path the pipeline recorded for it. */
function fileKey(path: string) {
  const folder = path.slice(0, path.lastIndexOf("/") + 1);
  // The pipeline ends names with a hash: <name>_92cc8c22.pdf
  const name = path.slice(folder.length).replace(/_[0-9a-f]{8}(\.pdf)$/i, "$1");
  return (folder + (storedName(name) ?? name)).toLowerCase();
}

const PROTECTED = new Set(
  regulationConfig.protectedFiles.map((file) =>
    fileKey(regulationConfig.root + file),
  ),
);

/** False for the original regulations, which stay. */
function isDeletable(path: string) {
  return !PROTECTED.has(fileKey(path));
}

type Blob = Awaited<ReturnType<typeof listRegulationBlobs>>[number];
type Processed = Awaited<ReturnType<typeof processedFiles>>[number];

/** Whether the pipeline's rows came from this stored file (any version). */
function sameFile(blob: Blob, processed: Processed) {
  return (
    (blob.sha256 !== null && processed.sha256 === blob.sha256) ||
    fileKey(processed.path) === fileKey(blob.path)
  );
}

/**
 * The pipeline's rows for the version stored now. After a new version is
 * uploaded, none until the pipeline processes it.
 */
function currentVersion(blob: Blob, processed: Processed[]) {
  const versions = processed.filter((p) => sameFile(blob, p));
  if (blob.sha256 === null) {
    return versions.sort((a, b) => b.regulations - a.regulations)[0];
  }
  return (
    versions.find((p) => p.sha256 === blob.sha256) ??
    // Rows that don't record a hash can't tell versions apart.
    versions.find((p) => p.sha256 === null)
  );
}

/** Files the pipeline has processed, and their regulations ready to search. */
function processedFiles() {
  return query<{ path: string; sha256: string | null; regulations: number }>(
    `SELECT metadata ->> 'source_blob_path' AS path,
            metadata ->> 'file_sha256' AS sha256,
            (count(DISTINCT regulation_id) FILTER (
               WHERE version_status = 'current'
                 AND metadata ->> 'indexable' = 'true'))::int AS regulations
     FROM rag.regulation_chunks
     WHERE metadata ->> 'source_blob_path' IS NOT NULL
     GROUP BY 1, 2`,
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
      const match = currentVersion(blob, processed);
      return [
        {
          path: blob.path,
          group,
          name,
          size: blob.size,
          uploadedAt: blob.modifiedAt.toISOString(),
          regulations: match?.regulations ?? 0,
          deletable: isDeletable(blob.path),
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

/**
 * Saves a new version of an uploaded regulation at the same path. The
 * pipeline marks the old version superseded once it processes the new one.
 * The same bytes as any stored or processed file are refused.
 */
export async function updateRegulation(
  path: string,
  body: Buffer,
): Promise<UpdateProblem | null> {
  if (!isDeletable(path)) return "protected";
  if (body.length === 0 || body.length > regulationConfig.maxBytes) {
    return "size";
  }
  if (body.subarray(0, 5).toString("latin1") !== "%PDF-") return "type";

  const sha256 = createHash("sha256").update(body).digest("hex");
  try {
    const [blobs, processed] = await Promise.all([
      listRegulationBlobs(),
      processedFiles(),
    ]);
    if (!blobs.some((b) => b.path === path)) return "missing";
    if ([...blobs, ...processed].some((file) => file.sha256 === sha256)) {
      return "duplicate";
    }
    return (await replaceRegulation(path, body, sha256)) ? null : "missing";
  } catch (error) {
    console.error("[regulations] can't update file:", storageError(error));
    return "storage";
  }
}

/**
 * Deletes an uploaded regulation: its rows in rag.regulation_chunks, so the
 * assistant stops citing it, then the PDF. If the PDF can't be deleted, the
 * rows stay too. The original regulations can't be deleted.
 */
export async function removeRegulation(
  path: string,
): Promise<DeleteProblem | null> {
  if (!isDeletable(path)) return "protected";
  try {
    const [blobs, processed] = await Promise.all([
      listRegulationBlobs(),
      processedFiles(),
    ]);
    const blob = blobs.find((b) => b.path === path);
    if (!blob) return "missing";
    const recorded = processed
      .filter((p) => sameFile(blob, p))
      .map((p) => p.path);

    await transaction(async (run) => {
      await run(
        `DELETE FROM rag.regulation_chunks
         WHERE metadata ->> 'source_blob_path' = ANY($1::text[])
            OR ($2::text IS NOT NULL AND metadata ->> 'file_sha256' = $2)`,
        [recorded, blob.sha256],
      );
      await deleteRegulationBlob(path);
    });
    return null;
  } catch (error) {
    console.error("[regulations] can't delete file:", storageError(error));
    return "storage";
  }
}
