// Reads the regulation PDFs (raw/regulations/{regulator}/<file>.pdf) for the
// viewer. Read only, and nothing outside raw/regulations/.
//
// Where from (REGULATIONS_SOURCE):
// - "azure" (default, and production): the app's Azure Storage container
//   (AZURE_STORAGE_ACCOUNT, AZURE_STORAGE_CONTAINER). Signs in with a
//   read-only SAS if AZURE_REGULATIONS_SAS is set, otherwise with
//   DefaultAzureCredential (Managed Identity in Azure, `az login` locally).
//   Never an account key or connection string.
// - "databricks": the pipeline's Unity Catalog volume
//   (REGULATIONS_VOLUME_ROOT) through the Files API, with DATABRICKS_HOST and
//   DATABRICKS_TOKEN.
// - "local": a folder (REGULATIONS_LOCAL_DIR) that holds raw/regulations/...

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

  // The first name that exists (see otherNames).
  let size: number | null = null;
  for (const name of [file, ...otherNames(file)]) {
    size = await fileSize(name);
    if (size !== null) {
      file = name;
      break;
    }
  }
  if (size === null) return null;
  const span: [number, number] | null =
    range && range.start < size
      ? [range.start, Math.min(range.end ?? size - 1, size - 1)]
      : null;

  if (source() === "databricks") return readFromVolume(file, size, span);

  if (source() === "local") {
    const full = localPath(file);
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

/**
 * Names the same PDF may be stored under. Paths recorded by the pipeline
 * end with a hash (<name>_92cc8c22.pdf) and use "_" for spaces, but the
 * files keep their original names.
 */
export function otherNames(file: string): string[] {
  const folder = file.slice(0, file.lastIndexOf("/") + 1);
  const name = file.slice(folder.length);
  const unhashed = name.replace(/_[0-9a-f]{8}(\.pdf)$/i, "$1");
  const names = [
    unhashed,
    unhashed.replace(/_/g, " "),
    name.replace(/_/g, " "),
  ];
  return [...new Set(names.map((n) => folder + n))].filter((n) => n !== file);
}

function source() {
  const value = (process.env.REGULATIONS_SOURCE || "azure")
    .trim()
    .toLowerCase();
  if (value !== "azure" && value !== "databricks" && value !== "local") {
    throw new Error("REGULATIONS_SOURCE must be azure, databricks or local");
  }
  return value;
}

async function fileSize(file: string): Promise<number | null> {
  if (source() === "databricks") {
    const response = await volumeFetch(file, { method: "HEAD" });
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`Databricks Files API returned HTTP ${response.status}`);
    }
    return Number(response.headers.get("content-length") ?? NaN) || null;
  }

  if (source() === "local") {
    const local = localPath(file);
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

/** /Volumes/<catalog>/<schema>/<volume>[/...] */
function volumeRoot() {
  const root = process.env.REGULATIONS_VOLUME_ROOT?.trim().replace(/\/+$/, "");
  if (!root) throw new Error("Set REGULATIONS_VOLUME_ROOT (see .env.example).");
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

/** The file in REGULATIONS_LOCAL_DIR */
function localPath(file: string) {
  const localDir = process.env.REGULATIONS_LOCAL_DIR;
  if (!localDir)
    throw new Error("Set REGULATIONS_LOCAL_DIR (see .env.example).");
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
        "Set AZURE_STORAGE_ACCOUNT and AZURE_STORAGE_CONTAINER (see .env.example).",
      );
    }
    const url = `https://${account}.blob.core.windows.net`;
    // A read-only SAS ("?sv=...&sp=rl&..."), or the signed-in identity.
    const sas = process.env.AZURE_REGULATIONS_SAS?.trim().replace(/^\?/, "");
    const permissions = sas && new URLSearchParams(sas).get("sp");
    if (sas && (!permissions || /[^rl]/.test(permissions))) {
      throw new Error(
        "AZURE_REGULATIONS_SAS must be read only (sp=r or sp=rl).",
      );
    }
    g.tibyanRegulations = (
      sas
        ? new BlobServiceClient(`${url}?${sas}`)
        : new BlobServiceClient(url, new DefaultAzureCredential())
    ).getContainerClient(name);
  }
  return g.tibyanRegulations;
}
