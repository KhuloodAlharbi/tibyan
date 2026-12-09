// Requests in PostgreSQL: unfinished ones in request_drafts, submitted ones
// in requests. There are no accounts, so requests have no owner. The
// documents stay in Azure Storage.

import "server-only";

import { highestRequestNumber } from "@backend/azure/storage";
import { requestConfig } from "@backend/config/requests";
import { query, transaction } from "@backend/db";

import type { RequestRecord } from "./record";
import { EMPTY_REQUEST, type RequestFormValues } from "./schema";
import type {
  AppLocale,
  ExpectedBlob,
  RequestState,
  RequestSummary,
  StoredRequest,
} from "./types";

interface DraftRow {
  request_id: string;
  state: "draft" | "uploading";
  form_values: RequestFormValues;
  folder: string | null;
  locale: AppLocale | null;
  expected: ExpectedBlob[];
  created_at: Date;
  updated_at: Date;
}

function fromDraftRow(r: DraftRow): StoredRequest {
  return {
    id: r.request_id,
    status: r.state,
    values: r.form_values,
    folder: r.folder,
    locale: r.locale,
    expected: r.expected,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    submittedAt: null,
  };
}

// Checked once per server: the sequence must pass any REQ in storage.
const g = globalThis as typeof globalThis & { tibyanSeqChecked?: boolean };

async function nextRequestId() {
  if (!g.tibyanSeqChecked) {
    const highest = Math.max(
      await highestRequestNumber(),
      requestConfig.firstRequestNumber - 1,
    );
    await query(
      `SELECT setval('request_number_seq', $1::bigint, true)
       WHERE $1::bigint > (SELECT CASE WHEN is_called THEN last_value ELSE last_value - 1 END
                           FROM request_number_seq)`,
      [highest],
    );
    g.tibyanSeqChecked = true;
  }
  const [row] = await query<{ id: string }>(
    `SELECT 'REQ-' || lpad(nextval('request_number_seq')::text, 3, '0') AS id`,
  );
  return row.id;
}

/** All requests, newest first. */
export async function listRequests(): Promise<RequestSummary[]> {
  const drafts = await query<DraftRow>(`SELECT * FROM request_drafts`);
  const submitted = await query<{
    request_id: string;
    request_title: string;
    third_party_name: string;
    request_description: string;
    form_values: RequestFormValues | null;
    submitted_at: Date | null;
    updated_at: Date;
  }>(
    `SELECT request_id, request_title, third_party_name, request_description,
            form_values, submitted_at, updated_at
     FROM requests`,
  );

  const items = [
    ...drafts.map((r) => ({
      summary: toSummary(r.request_id, r.state, r.form_values, null),
      updatedAt: r.updated_at.getTime(),
    })),
    ...submitted.map((r) => ({
      summary: toSummary(
        r.request_id,
        "submitted",
        // Requests from before this form have other fields in form_values.
        {
          ...EMPTY_REQUEST,
          requestTitle: r.request_title,
          providerName: r.third_party_name,
          requestDescription: r.request_description,
          documents: r.form_values?.documents ?? EMPTY_REQUEST.documents,
        },
        r.submitted_at?.toISOString() ?? null,
      ),
      updatedAt: r.updated_at.getTime(),
    })),
  ];

  return items.sort((a, b) => b.updatedAt - a.updatedAt).map((i) => i.summary);
}

/** A draft or unfinished submission that can be continued, or null. */
export async function getResumable(id: string) {
  const [row] = await query<DraftRow>(
    `SELECT * FROM request_drafts WHERE request_id = $1`,
    [id],
  );
  return row ? fromDraftRow(row) : null;
}

export async function getUploading(id: string) {
  const r = await getResumable(id);
  return r?.status === "uploading" ? r : null;
}

/** Drafts don't keep files. */
export async function saveDraft(
  values: RequestFormValues,
  draftId?: string,
): Promise<RequestSummary> {
  const existing = draftId ? await getResumable(draftId) : null;
  const id = existing?.id ?? (await nextRequestId());
  const draft = { ...values, documents: EMPTY_REQUEST.documents };

  await query(
    `INSERT INTO request_drafts (request_id, state, form_values, folder, locale)
     VALUES ($1, 'draft', $2, $3, $4)
     ON CONFLICT (request_id) DO UPDATE
       SET state = 'draft', form_values = EXCLUDED.form_values, expected = '[]'`,
    [
      id,
      JSON.stringify(draft),
      existing?.folder ?? null,
      existing?.locale ?? null,
    ],
  );
  return toSummary(id, "draft", draft, null);
}

export async function reserveId(draftId?: string) {
  const existing = draftId ? await getResumable(draftId) : null;
  return existing
    ? { id: existing.id, existing }
    : { id: await nextRequestId() };
}

export async function beginUpload(input: {
  id: string;
  values: RequestFormValues;
  folder: string;
  locale: AppLocale;
  expected: ExpectedBlob[];
}) {
  await query(
    `INSERT INTO request_drafts
       (request_id, state, form_values, folder, locale, expected)
     VALUES ($1, 'uploading', $2, $3, $4, $5)
     ON CONFLICT (request_id) DO UPDATE
       SET state = 'uploading', form_values = EXCLUDED.form_values,
           folder = EXCLUDED.folder, locale = EXCLUDED.locale,
           expected = EXCLUDED.expected`,
    [
      input.id,
      JSON.stringify(input.values),
      input.folder,
      input.locale,
      JSON.stringify(input.expected),
    ],
  );
}

/** `writeRecord` runs last in the transaction: if it fails, nothing is saved. */
export async function markSubmitted(
  request: StoredRequest,
  record: RequestRecord,
  jsonPath: string,
  submittedAt: Date,
  writeRecord: () => Promise<void>,
): Promise<RequestSummary> {
  await transaction(async (run) => {
    await run(
      `INSERT INTO requests (
         request_id, request_title, request_description, third_party_name,
         request_date, request_status, submitted_document_path,
         request_json_path, submitted_at, form_values)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        record.request_id,
        record.request_title,
        record.request_description,
        record.third_party_name,
        record.request_date,
        record.request_status,
        record.submitted_document_path,
        jsonPath,
        submittedAt,
        JSON.stringify(request.values),
      ],
    );

    for (const blob of request.expected) {
      await run(
        `INSERT INTO request_documents (request_id, slot, blob_path, file_type, size_bytes)
         VALUES ($1, $2, $3, $4, $5)`,
        [request.id, slotOf(blob.path), blob.path, blob.kind, blob.size],
      );
    }

    await run(
      `INSERT INTO request_status_history (request_id, from_status, to_status)
       VALUES ($1, NULL, $2)`,
      [request.id, record.request_status],
    );

    await run(`DELETE FROM request_drafts WHERE request_id = $1`, [request.id]);

    await writeRecord();
  });

  return toSummary(
    request.id,
    "submitted",
    request.values,
    submittedAt.toISOString(),
  );
}

function slotOf(path: string) {
  const name = path.split("/").pop() ?? "";
  return name.replace(/\.[^.]+$/, "");
}

function toSummary(
  id: string,
  status: RequestState,
  v: RequestFormValues,
  submittedAt: string | null,
): RequestSummary {
  return {
    id,
    status,
    requestTitle: v.requestTitle,
    providerName: v.providerName,
    requestDescription: v.requestDescription,
    documentNames: documentNames(v.documents),
    submittedAt,
  };
}

/** File names, also from requests saved with the earlier form's documents. */
function documentNames(documents: RequestFormValues["documents"]) {
  return Object.values(documents as Record<string, unknown>)
    .flat()
    .filter(
      (f): f is { name: string } =>
        typeof f === "object" &&
        f !== null &&
        typeof (f as { name?: unknown }).name === "string",
    )
    .map((f) => f.name);
}
