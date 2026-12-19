// Reads the regulation PDFs (raw/regulations/{regulator}/<file>.pdf) for the
// viewer. Read only, and nothing outside raw/regulations/.
//
// - Azure Storage: same account and container as the rest of the app
//   (AZURE_STORAGE_ACCOUNT, AZURE_STORAGE_CONTAINER), signed in with
//   DefaultAzureCredential (`az login` locally, Managed Identity in Azure).
// - Or a local copy of the files, for development: set REGULATIONS_LOCAL_DIR
//   to a folder that holds raw/regulations/... .

import "server-only";

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

import { DefaultAzureCredential } from "@azure/identity";
import { BlobServiceClient, type ContainerClient } from "@azure/storage-blob";

const ROOT = "raw/regulations/";

/** True for raw/regulations/<folder>/<name>.pdf with no "." or ".." parts */
export function isRegulationPath(value: string) {
  const parts = value.split("/");
  return (
    value.startsWith(ROOT) &&
    /\.pdf$/i.test(value) &&
    !value.includes("\\") &&
    parts.every((part) => part !== "" && part !== "." && part !== "..")
  );
}

export interface RegulationFile {
  body: ReadableStream<Uint8Array>;
  /** Size of the whole file */
  size: number;
  /** The bytes sent, when a range was asked for: [first, last] */
  range: [number, number] | null;
}

/**
 * The PDF's bytes, or null if there's no such file. With `range`, only those
 * bytes: the viewer loads big PDFs a piece at a time.
 */
export async function openRegulationFile(
  file: string,
  range: { start: number; end: number | null } | null = null,
): Promise<RegulationFile | null> {
  if (!isRegulationPath(file)) throw new Error("Invalid regulation path");

  const size = await fileSize(file);
  if (size === null) return null;
  const span: [number, number] | null =
    range && range.start < size
      ? [range.start, Math.min(range.end ?? size - 1, size - 1)]
      : null;

  const full = localPath(file);
  if (full) {
    const stream = createReadStream(
      full,
      span ? { start: span[0], end: span[1] } : {},
    );
    return { body: toWeb(stream), size, range: span };
  }

  const download = await container()
    .getBlobClient(file)
    .download(span?.[0] ?? 0, span ? span[1] - span[0] + 1 : undefined);
  if (!download.readableStreamBody) return null;
  return {
    body: toWeb(download.readableStreamBody as Readable),
    size,
    range: span,
  };
}

async function fileSize(file: string): Promise<number | null> {
  const local = localPath(file);
  if (local) {
    const info = await stat(local).catch(() => null);
    return info?.isFile() ? info.size : null;
  }
  try {
    const props = await container().getBlobClient(file).getProperties();
    return props.contentLength ?? null;
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode === 404) return null;
    throw error;
  }
}

/** The file in REGULATIONS_LOCAL_DIR, or null when that isn't set */
function localPath(file: string) {
  const localDir = process.env.REGULATIONS_LOCAL_DIR;
  if (!localDir) return null;
  const base = path.resolve(localDir);
  const full = path.resolve(base, ...file.split("/"));
  if (!full.startsWith(base + path.sep)) {
    throw new Error("Invalid regulation path");
  }
  return full;
}

function toWeb(stream: Readable) {
  return Readable.toWeb(stream) as ReadableStream<Uint8Array>;
}

// One client per server process (kept across dev reloads).
const g = globalThis as typeof globalThis & {
  tibyanRegulations?: ContainerClient;
};

function container() {
  if (!g.tibyanRegulations) {
    const account = process.env.AZURE_STORAGE_ACCOUNT;
    const name = process.env.AZURE_STORAGE_CONTAINER;
    if (!account || !name) {
      throw new Error(
        "Set AZURE_STORAGE_ACCOUNT and AZURE_STORAGE_CONTAINER, or REGULATIONS_LOCAL_DIR (see .env.example).",
      );
    }
    g.tibyanRegulations = new BlobServiceClient(
      `https://${account}.blob.core.windows.net`,
      new DefaultAzureCredential(),
    ).getContainerClient(name);
  }
  return g.tibyanRegulations;
}
