// Azure Storage access for submitted requests. Server only.
//
// - Signs in with DefaultAzureCredential (`az login` locally, Managed Identity
//   in Azure). Never account keys or connection strings.
// - Every operation goes through `blob()` / `listUnder()`, which refuse any
//   path outside raw/requests/submitted_documents/.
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

const ROOT = requestConfig.storage.root;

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
    delegationKey?: { key: UserDelegationKey; expiresAt: number };
  };
};

function client() {
  if (!g.tibyanStorage) {
    const { account, container } = settings();
    const service = new BlobServiceClient(
      `https://${account}.blob.core.windows.net`,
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

/** Throws unless the path is a file inside the app's area. */
function assertInsideRoot(path: string) {
  if (
    !path.startsWith(ROOT) ||
    path.length === ROOT.length ||
    path.split("/").some((part) => part === ".." || part === ".")
  ) {
    throw new Error(`Refusing storage path outside ${ROOT}`);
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
  for await (const item of client().container.listBlobsFlat({ prefix })) {
    names.push(item.name);
  }
  return names;
}

// ---------------------------------------------------------------------------

/** Folder for one request: raw/requests/submitted_documents/{request}/ */
export function requestFolder(requestId: string) {
  return `${ROOT}${requestId}/`;
}

/** Highest REQ number already used under the app's area, or 0. */
export async function highestRequestNumber() {
  let highest = 0;
  // The root itself: list everything under it (files and folders).
  for await (const item of client().container.listBlobsFlat({
    prefix: ROOT,
  })) {
    // {request}/... today, {employee}/{request}/... in older folders: both
    // count, so a request number is never reused.
    const match = item.name
      .slice(ROOT.length)
      .match(/^(?:[^/]+\/)?REQ-(\d+)(\/|$)/);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest;
}

/**
 * A user delegation SAS URL for one blob: create + write only, HTTPS only,
 * valid for `uploadLinkMinutes`. Never log the result.
 */
export async function uploadUrl(path: string) {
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
      // A little earlier, in case the browser's clock is behind.
      startsOn: new Date(now - 2 * 60_000),
      expiresOn,
    },
    await delegationKey(expiresOn),
    account,
  ).toString();
  return { url: `${target.url}?${sas}`, expiresAt: expiresOn.toISOString() };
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
  state.delegationKey = { key, expiresAt: expiresOn.getTime() };
  return key;
}

/** Size of a blob, or null if it doesn't exist. */
export async function blobSize(path: string) {
  try {
    const props = await blob(path).getProperties();
    return props.contentLength ?? 0;
  } catch (error) {
    if (statusOf(error) === 404) return null;
    throw error;
  }
}

/** The first bytes of a blob (range download). */
export async function blobHead(path: string, bytes: number) {
  return blob(path).downloadToBuffer(0, bytes);
}

export async function deleteBlob(path: string) {
  await blob(path).deleteIfExists();
}

export async function blobExists(path: string) {
  return blob(path).exists();
}

/** Files in a request folder (full paths). */
export function listFolder(folder: string) {
  if (!folder.endsWith("/")) throw new Error("Folder must end with /");
  return listUnder(folder);
}

/**
 * Writes a JSON file. Fails if it already exists, so a request record is
 * never overwritten.
 */
export async function writeNewJson(path: string, text: string) {
  const body = Buffer.from(text, "utf8");
  await blob(path).upload(body, body.length, {
    blobHTTPHeaders: { blobContentType: "application/json" },
    conditions: { ifNoneMatch: "*" },
  });
}

/** Safe to log: status and error code only, never URLs or tokens. */
export function storageError(error: unknown) {
  const e = error as { statusCode?: number; code?: string; name?: string };
  return `${e?.name ?? "Error"} status=${e?.statusCode ?? "-"} code=${e?.code ?? "-"}`;
}

function statusOf(error: unknown) {
  return (error as { statusCode?: number })?.statusCode;
}
