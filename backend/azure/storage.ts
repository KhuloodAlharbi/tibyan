// Azure Storage access for submitted requests and regulation uploads. Server only.
//
// - Signs in with DefaultAzureCredential (`az login` locally, Managed Identity
//   in Azure). Never account keys or connection strings.
// - Request JSON files are stored under raw/requests/{requestId}.json.
// - Supporting documents are stored under
//   raw/requests/submitted_documents/{requestId}/.
// - New regulation PDFs are added under raw/regulations/{group}/, and
//   uploaded ones can be replaced by a new version or deleted (not the
//   original regulations).
// - Never log SAS URLs or tokens. Log error codes only (see `storageError`).

import "server-only";

import { DefaultAzureCredential } from "@azure/identity";
import {
  BlobSASPermissions,
  BlobServiceClient,
  type ContainerClient,
  generateBlobSASQueryParameters,
  SASProtocol,
  type UserDelegationKey,
} from "@azure/storage-blob";
import { requestConfig } from "@backend/config/requests";
import { regulationConfig } from "@backend/regulations/config";

const ROOT = requestConfig.storage.root;
const DOCUMENTS_ROOT = `${ROOT}submitted_documents/`;
/** Written by the Databricks pipeline. The app only reads it. */
const EXTRACTED_ROOT = "processed/requests/submitted_documents/";

function settings() {
  const account = process.env.AZURE_STORAGE_ACCOUNT;
  const container = process.env.AZURE_STORAGE_CONTAINER;

  if (!account || !container) {
    throw new Error(
      "Set AZURE_STORAGE_ACCOUNT and AZURE_STORAGE_CONTAINER (see .env.example).",
    );
  }

  return { account, container };
}

// One client per server process (kept on globalThis across dev reloads).
const g = globalThis as typeof globalThis & {
  tibyanStorage?: {
    service: BlobServiceClient;
    container: ContainerClient;
    account: string;
    delegationKey?: {
      key: UserDelegationKey;
      expiresAt: number;
    };
  };
};

function client() {
  if (!g.tibyanStorage) {
    const { account, container } = settings();

    const service = new BlobServiceClient(
      `https\://${account}.blob.core.windows.net`,
      new DefaultAzureCredential(),
    );

    g.tibyanStorage = {
      service,
      container: service.getContainerClient(container),
      account,
    };
  }

  return g.tibyanStorage;
}

/** Throws unless the path is inside the app's storage area. */
function assertInsideRoot(path: string) {
  if (
    !path.startsWith(ROOT) ||
    path.length === ROOT.length ||
    path.split("/").some((part) => part === ".." || part === ".")
  ) {
    throw new Error(`Refusing storage path outside ${ROOT}`);
  }
}

/** Restricts document operations to the submitted documents area. */
function assertInsideDocumentsRoot(path: string) {
  assertInsideRoot(path);

  if (
    !path.startsWith(DOCUMENTS_ROOT) ||
    path.length === DOCUMENTS_ROOT.length
  ) {
    throw new Error(`Refusing storage path outside ${DOCUMENTS_ROOT}`);
  }
}

/** Validates the request identifier. */
function assertRequestId(requestId: string) {
  if (!/^REQ-\d+$/.test(requestId)) {
    throw new Error("Invalid request ID.");
  }
}

/** A blob client for a path inside the app's area. */
function blob(path: string) {
  assertInsideRoot(path);
  return client().container.getBlockBlobClient(path);
}

/** Blob names under a folder inside the app's area. */
async function listUnder(prefix: string) {
  assertInsideRoot(prefix);

  const names: string[] = [];

  for await (const item of client().container.listBlobsFlat({
    prefix,
  })) {
    names.push(item.name);
  }

  return names;
}

// ---------------------------------------------------------------------------

/**
 * Folder for one request's supporting documents:
 * raw/requests/submitted_documents/{requestId}/
 */
export function requestFolder(requestId: string) {
  assertRequestId(requestId);
  return `${DOCUMENTS_ROOT}${requestId}/`;
}

/**
 * JSON file for one request:
 * raw/requests/{requestId}.json
 */
export function requestJsonPath(requestId: string) {
  assertRequestId(requestId);
  return `${ROOT}${requestId}.json`;
}

/**
 * Highest REQ number already used, or 0.
 * Supports both the previous and new storage structures.
 */
export async function highestRequestNumber() {
  let highest = 0;

  for await (const item of client().container.listBlobsFlat({
    prefix: ROOT,
  })) {
    const relativePath = item.name.slice(ROOT.length);

    const match =
      relativePath.match(/^REQ-(\d+)\.json$/) ||
      relativePath.match(/^submitted_documents\/REQ-(\d+)(\/|$)/) ||
      relativePath.match(/^submitted_documents\/[^/]+\/REQ-(\d+)(\/|$)/);

    if (match) {
      highest = Math.max(highest, Number(match[1]));
    }
  }

  return highest;
}

/**
 * A user delegation SAS URL for one supporting document:
 * create + write only, HTTPS only.
 * Valid for uploadLinkMinutes. Never log the result.
 */
export async function uploadUrl(path: string) {
  assertInsideDocumentsRoot(path);

  const target = blob(path);
  const { account } = client();
  const now = Date.now();

  const expiresOn = new Date(
    now + requestConfig.storage.uploadLinkMinutes * 60_000,
  );

  const sas = generateBlobSASQueryParameters(
    {
      containerName: target.containerName,
      blobName: target.name,
      permissions: BlobSASPermissions.parse("cw"),
      protocol: SASProtocol.Https,
      startsOn: new Date(now - 2 * 60_000),
      expiresOn,
    },
    await delegationKey(expiresOn),
    account,
  ).toString();

  return {
    url: `${target.url}?${sas}`,
    expiresAt: expiresOn.toISOString(),
  };
}

/**
 * A user delegation SAS URL to view one supporting document:
 * read only, HTTPS only, shown in the browser (not downloaded).
 * Valid for viewLinkMinutes. Never log the result.
 */
export async function viewUrl(path: string, contentType: string) {
  assertInsideDocumentsRoot(path);

  const target = blob(path);
  const { account } = client();
  const now = Date.now();

  const expiresOn = new Date(
    now + requestConfig.storage.viewLinkMinutes * 60_000,
  );

  const sas = generateBlobSASQueryParameters(
    {
      containerName: target.containerName,
      blobName: target.name,
      permissions: BlobSASPermissions.parse("r"),
      protocol: SASProtocol.Https,
      startsOn: new Date(now - 2 * 60_000),
      expiresOn,
      // Azure sends these headers with the file, so the browser shows it.
      contentType,
      contentDisposition: "inline",
    },
    await delegationKey(expiresOn),
    account,
  ).toString();

  return `${target.url}?${sas}`;
}

/** The user delegation key, reused while it outlives the link being signed. */
async function delegationKey(mustOutlive: Date) {
  const state = client();
  const cached = state.delegationKey;

  if (cached && cached.expiresAt > mustOutlive.getTime() + 60_000) {
    return cached.key;
  }

  const startsOn = new Date(Date.now() - 2 * 60_000);
  const expiresOn = new Date(Date.now() + 60 * 60_000);

  const key = await state.service.getUserDelegationKey(startsOn, expiresOn);

  state.delegationKey = {
    key,
    expiresAt: expiresOn.getTime(),
  };

  return key;
}

/** Size of a supporting document, or null if it doesn't exist. */
export async function blobSize(path: string) {
  assertInsideDocumentsRoot(path);

  try {
    const props = await blob(path).getProperties();
    return props.contentLength ?? 0;
  } catch (error) {
    if (statusOf(error) === 404) return null;
    throw error;
  }
}

/** The first bytes of a supporting document (range download). */
export async function blobHead(path: string, bytes: number) {
  assertInsideDocumentsRoot(path);
  return blob(path).downloadToBuffer(0, bytes);
}

export async function readBlob(path: string) {
  assertInsideDocumentsRoot(path);
  return blob(path).downloadToBuffer();
}

/**
 * The pages.jsonl the pipeline made from a file with this hash, or null:
 * {requestId}/validated/{document}/{sha256}/{run}/pages.jsonl, newest run.
 */
export async function findExtractedPagesPath(
  requestId: string,
  sha256: string,
): Promise<string | null> {
  assertRequestId(requestId);
  let newest: { name: string; at: number } | null = null;

  for await (const item of client().container.listBlobsFlat({
    prefix: `${EXTRACTED_ROOT}${requestId}/validated/`,
  })) {
    const [, hash, , file] = item.name.split("/").slice(5);
    const at = item.properties.lastModified.getTime();
    if (hash !== sha256 || file !== "pages.jsonl") continue;
    if (!newest || at > newest.at) newest = { name: item.name, at };
  }

  return newest?.name ?? null;
}

export async function readExtractedPagesWithPath(
  requestId: string,
  sha256: string,
): Promise<{ path: string; jsonl: string } | null> {
  const path = await findExtractedPagesPath(
    requestId,
    sha256,
  );

  if (!path) return null;

  const bytes = await client()
    .container.getBlobClient(path)
    .downloadToBuffer();

  return {
    path,
    jsonl: bytes.toString("utf8"),
  };
}

export async function readExtractedPages(
  requestId: string,
  sha256: string,
) {
  const result = await readExtractedPagesWithPath(
    requestId,
    sha256,
  );

  return result?.jsonl ?? null;
}

/** The newest readiness file the pipeline wrote for a request, or null. */
export async function readReadinessFile(requestId: string): Promise<string | null> {
  assertRequestId(requestId);
  let newest: { name: string; at: number } | null = null;

  for await (const item of client().container.listBlobsFlat({
    prefix: `${EXTRACTED_ROOT}${requestId}/readiness/`,
  })) {
    if (!item.name.endsWith("/request_readiness.json")) continue;
    const at = item.properties.lastModified.getTime();
    if (!newest || at > newest.at) newest = { name: item.name, at };
  }

  if (!newest) return null;
  const bytes = await client().container.getBlobClient(newest.name).downloadToBuffer();
  return bytes.toString("utf8");
}

/** Whether a path is one of this request's validated pages.jsonl files. */
export function isExtractedPagesPath(requestId: string, path: string) {
  return (
    path.startsWith(`${EXTRACTED_ROOT}${requestId}/validated/`) &&
    path.endsWith("/pages.jsonl") &&
    !path.split("/").includes("..")
  );
}

/** One exact pages.jsonl, as named by a readiness file. */
export async function readExtractedPagesAt(requestId: string, path: string) {
  assertRequestId(requestId);
  if (!isExtractedPagesPath(requestId, path)) throw new Error("Not an extracted pages path");
  const bytes = await client().container.getBlobClient(path).downloadToBuffer();
  return bytes.toString("utf8");
}

/** Deletes a supporting document, not a request JSON record. */
export async function deleteBlob(path: string) {
  assertInsideDocumentsRoot(path);
  await blob(path).deleteIfExists();
}

/** Checks whether a blob exists. */
export async function blobExists(path: string) {
  return blob(path).exists();
}

/** Supporting documents in a request folder (full paths). */
export function listFolder(folder: string) {
  assertInsideDocumentsRoot(folder);

  if (!folder.endsWith("/")) {
    throw new Error("Folder must end with /");
  }

  return listUnder(folder);
}

/** Supporting documents in a request folder: full path and size. */
export async function listFolderWithSizes(folder: string) {
  assertInsideDocumentsRoot(folder);

  if (!folder.endsWith("/")) {
    throw new Error("Folder must end with /");
  }

  const files: { path: string; size: number }[] = [];

  for await (const item of client().container.listBlobsFlat({
    prefix: folder,
  })) {
    files.push({ path: item.name, size: item.properties.contentLength ?? 0 });
  }

  return files;
}

/**
 * Writes a new request JSON file.
 * Fails if it already exists, so a request record is never overwritten.
 */
export async function writeNewJson(path: string, text: string) {
  assertInsideRoot(path);

  const relativePath = path.slice(ROOT.length);

  if (!/^REQ-\d+\.json$/.test(relativePath)) {
    throw new Error("Invalid request JSON path.");
  }

  const body = Buffer.from(text, "utf8");

  await blob(path).upload(body, body.length, {
    blobHTTPHeaders: {
      blobContentType: "application/json",
    },
    conditions: {
      ifNoneMatch: "*",
    },
  });
}

/** The regulation PDFs. `sha256` is known only for files added by the app. */
export async function listRegulationBlobs() {
  const files: {
    path: string;
    size: number;
    modifiedAt: Date;
    sha256: string | null;
  }[] = [];

  for await (const item of client().container.listBlobsFlat({
    prefix: regulationConfig.root,
    includeMetadata: true,
  })) {
    files.push({
      path: item.name,
      size: item.properties.contentLength ?? 0,
      modifiedAt: item.properties.lastModified,
      sha256: item.metadata?.sha256 ?? null,
    });
  }

  return files;
}

/**
 * Adds a regulation PDF. The file appears only once it's complete, and an
 * existing one is never replaced: false if the name is taken.
 */
export async function writeNewRegulation(
  path: string,
  body: Buffer,
  sha256: string,
) {
  assertRegulationPath(path);

  try {
    await client()
      .container.getBlockBlobClient(path)
      .uploadData(body, {
        blobHTTPHeaders: { blobContentType: "application/pdf" },
        metadata: { sha256 },
        conditions: { ifNoneMatch: "*" },
      });
    return true;
  } catch (error) {
    if (statusOf(error) === 409 || statusOf(error) === 412) return false;
    throw error;
  }
}

/**
 * Deletes one regulation PDF (raw/regulations/{group}/<name>.pdf). Nothing
 * else: not a folder, not a file outside raw/regulations/.
 */
export async function deleteRegulationBlob(path: string) {
  assertRegulationPath(path);
  await client().container.getBlockBlobClient(path).deleteIfExists();
}

/**
 * Saves a new version of a regulation PDF at the same path, so the pipeline
 * treats it as the next version of that file. Only replaces a file that is
 * there: false if it's gone.
 */
export async function replaceRegulation(
  path: string,
  body: Buffer,
  sha256: string,
) {
  assertRegulationPath(path);

  try {
    await client()
      .container.getBlockBlobClient(path)
      .uploadData(body, {
        blobHTTPHeaders: { blobContentType: "application/pdf" },
        metadata: { sha256 },
        conditions: { ifMatch: "*" },
      });
    return true;
  } catch (error) {
    if (statusOf(error) === 404 || statusOf(error) === 412) return false;
    throw error;
  }
}

/** Throws unless the path is raw/regulations/{group}/<name>.pdf. */
function assertRegulationPath(path: string) {
  const [group, name, ...rest] = path
    .slice(regulationConfig.root.length)
    .split("/");

  if (
    !path.startsWith(regulationConfig.root) ||
    !regulationConfig.groups.some((g) => g === group) ||
    !/^[^\\]+\.pdf$/i.test(name ?? "") ||
    rest.length > 0
  ) {
    throw new Error("Invalid regulation path.");
  }
}

/** Safe to log: status and error code only, never URLs or tokens. */
export function storageError(error: unknown) {
  const e = error as {
    statusCode?: number;
    code?: string;
    name?: string;
  };

  return `${e?.name ?? "Error"} status=${e?.statusCode ?? "-"} code=${e?.code ?? "-"}`;
}

function statusOf(error: unknown) {
  return (error as { statusCode?: number })?.statusCode;
}
/** Server-owned, immutable output in the configured container. */
const compliancePath = /^reports\/compliance\/REQ-\d+\/v[1-9]\d*\/[0-9a-f-]{36}\/(?:report\.(?:pdf|json)|responses\/[0-9a-f-]{36}\/(?:recommendations\.pdf|comments\.(?:pdf|png|jpg)))$/i;

function complianceBlob(path: string) {
  if (!compliancePath.test(path)) throw new Error("INVALID_COMPLIANCE_PATH");
  return client().container.getBlockBlobClient(path);
}

export async function readComplianceFile(path: string) {
  return complianceBlob(path).downloadToBuffer();
}

export async function complianceFileExists(path: string) {
  return complianceBlob(path).exists();
}

/** identity identifies the immutable reviewed content even if freshly rendered PDF bytes differ. */
export async function writeComplianceFile(path: string, bytes: Buffer, contentType: string, identity: string) {
  const target = complianceBlob(path);
  try {
    const uploaded = await target.uploadData(bytes, {
      blobHTTPHeaders: { blobContentType: contentType },
      conditions: { ifNoneMatch: "*" },
      metadata: { identity },
    });
    return uploaded.etag;
  } catch (error) {
    if (statusOf(error) !== 409 && statusOf(error) !== 412) throw error;
    if ((await target.getProperties()).metadata?.identity !== identity)
      throw new Error("COMPLIANCE_FILE_CONFLICT");
  }
}
export async function matchesComplianceFile(path: string, identity: string) {
  return (await complianceBlob(path).getProperties()).metadata?.identity === identity;
}

/** Roll back only the exact file created by an interrupted submission. */
export async function discardResponseFile(path: string, etag: string) {
  if (!path.includes("/responses/")) throw new Error("INVALID_RESPONSE_PATH");
  await complianceBlob(path).deleteIfExists({ conditions: { ifMatch: etag } });
}
