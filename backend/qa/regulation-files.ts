// Reads the regulation PDFs (raw/regulations/{regulator}/<file>.pdf) for the
// viewer. Read only, and nothing outside raw/regulations/. From the first
// source that is set:
//
// 1. Databricks (REGULATIONS_VOLUME_ROOT): the Unity Catalog volume the
//    pipeline reads from, through the Files API, with DATABRICKS_HOST and
//    DATABRICKS_TOKEN. Any regulation the pipeline ingests can be shown,
//    with nothing to copy.
// 2. A local folder (REGULATIONS_LOCAL_DIR) holding raw/regulations/...,
//    for development.
// 3. Azure Storage: same account and container as the rest of the app
//    (AZURE_STORAGE_ACCOUNT, AZURE_STORAGE_CONTAINER), signed in with
//    DefaultAzureCredential (`az login` locally, Managed Identity in Azure).

import "server-only";

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

import { DefaultAzureCredential } from "@azure/identity";
import { BlobServiceClient, type ContainerClient } from "@azure/storage-blob";

import { databricksSettings } from "./config";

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

  if (volumeRoot()) return readFromVolume(file, size, span);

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
  if (volumeRoot()) {
    const response = await volumeFetch(file, { method: "HEAD" });
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`Databricks Files API returned HTTP ${response.status}`);
    }
    return Number(response.headers.get("content-length") ?? NaN) || null;
  }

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

/** /Volumes/<catalog>/<schema>/<volume>[/...], or null when not set */
function volumeRoot() {
  const root = process.env.REGULATIONS_VOLUME_ROOT?.trim().replace(/\/+$/, "");
  if (!root) return null;
  if (
    !/^\/Volumes\/[^/]+\/[^/]+\/[^/]+/.test(root) ||
    root.split("/").some((part) => part === "." || part === "..")
  ) {
    throw new Error(
      "REGULATIONS_VOLUME_ROOT must look like /Volumes/catalog/schema/volume",
    );
  }
  return root;
}

/** One call to the Files API for a file under the volume root */
function volumeFetch(file: string, init: RequestInit) {
  const { host, token } = databricksSettings();
  // Each part encoded on its own: file names are Arabic.
  const encoded = `${volumeRoot()}/${file}`
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return fetch(`https://${host}/api/2.0/fs/files${encoded}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
}

async function readFromVolume(
  file: string,
  size: number,
  span: [number, number] | null,
): Promise<RegulationFile | null> {
  const response = await volumeFetch(file, {
    method: "GET",
    headers: span ? { Range: `bytes=${span[0]}-${span[1]}` } : {},
  });
  if (response.status === 404) return null;
  if (!response.ok || !response.body) {
    throw new Error(`Databricks Files API returned HTTP ${response.status}`);
  }
  // If the range was ignored, the whole file came: say so.
  return {
    body: response.body,
    size,
    range: response.status === 206 ? span : null,
  };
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
