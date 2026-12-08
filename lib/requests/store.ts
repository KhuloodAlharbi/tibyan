// Requests in PostgreSQL: unfinished ones in request_drafts, submitted ones
// in requests. The documents stay in Azure Storage.

import "server-only";

import { requestConfig } from "@/config/requests";
import { highestRequestNumber } from "@/lib/azure/storage";
import { query, transaction } from "@/lib/db";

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
  employee_id: string;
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
    ownerId: r.employee_id,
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

export async function listRequests(ownerId: string): Promise<RequestSummary[]> {
  const drafts = await query<DraftRow>(
    `SELECT * FROM request_drafts WHERE employee_id = $1`,
    [ownerId],
  );
  const submitted = await query<{
    request_id: string;
    form_values: RequestFormValues | null;
    submitted_at: Date | null;
    updated_at: Date;
  }>(
    `SELECT request_id, form_values, submitted_at, updated_at
     FROM requests WHERE employee_id = $1`,
    [ownerId],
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
        r.form_values ?? EMPTY_REQUEST,
        r.submitted_at?.toISOString() ?? null,
      ),
      updatedAt: r.updated_at.getTime(),
    })),
  ];

  return items.sort((a, b) => b.updatedAt - a.updatedAt).map((i) => i.summary);
}

export async function getResumable(id: string, ownerId: string) {
  const [row] = await query<DraftRow>(
    `SELECT * FROM request_drafts WHERE request_id = $1 AND employee_id = $2`,
    [id, ownerId],
  );
  return row ? fromDraftRow(row) : null;
}

export async function getUploading(id: string, ownerId: string) {
  const r = await getResumable(id, ownerId);
  return r?.status === "uploading" ? r : null;
}

/** Drafts don't keep files. */
export async function saveDraft(
  ownerId: string,
  values: RequestFormValues,
  draftId?: string,
): Promise<RequestSummary> {
  const existing = draftId ? await getResumable(draftId, ownerId) : null;
  const id = existing?.id ?? (await nextRequestId());
  const tidied = tidy({ ...values, documents: EMPTY_REQUEST.documents });

  await query(
    `INSERT INTO request_drafts (request_id, employee_id, state, form_values, folder, locale)
     VALUES ($1, $2, 'draft', $3, $4, $5)
     ON CONFLICT (request_id) DO UPDATE
       SET state = 'draft', form_values = EXCLUDED.form_values, expected = '[]'`,
    [
      id,
      ownerId,
      JSON.stringify(tidied),
      existing?.folder ?? null,
      existing?.locale ?? null,
    ],
  );
  return toSummary(id, "draft", tidied, null);
}

export async function reserveId(ownerId: string, draftId?: string) {
  const existing = draftId ? await getResumable(draftId, ownerId) : null;
  return existing
    ? { id: existing.id, existing }
    : { id: await nextRequestId() };
}

export async function beginUpload(input: {
  id: string;
  ownerId: string;
  values: RequestFormValues;
  folder: string;
  locale: AppLocale;
  expected: ExpectedBlob[];
}) {
  await query(
    `INSERT INTO request_drafts
       (request_id, employee_id, state, form_values, folder, locale, expected)
     VALUES ($1, $2, 'uploading', $3, $4, $5, $6)
     ON CONFLICT (request_id) DO UPDATE
       SET state = 'uploading', form_values = EXCLUDED.form_values,
           folder = EXCLUDED.folder, locale = EXCLUDED.locale,
           expected = EXCLUDED.expected`,
    [
      input.id,
      input.ownerId,
      JSON.stringify(tidy(input.values)),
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
  writeRecord: () => Promise<void>,
): Promise<RequestSummary> {
  await transaction(async (run) => {
    await run(
      `INSERT INTO requests (
         request_id, employee_id, request_title, request_description,
         third_party_name, request_date, request_status, submitted_document_path,
         request_json_path, schema_version, source, language, service_type,
         criticality, criticality_justification, hosting_location, hosting_country,
         processes_personal_data, subcontractors, no_subcontractors_declared,
         submitted_at, form_values)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
               $15, $16, $17, $18, $19, $20, $21, $22)`,
      [
        record.request_id,
        record.employee_id,
        record.request_title,
        record.request_description,
        record.third_party_name,
        record.request_date,
        record.request_status,
        record.submitted_document_path,
        jsonPath,
        record.schema_version,
        record.source,
        record.language,
        record.service_type,
        record.criticality,
        record.criticality_justification,
        record.hosting_location,
        record.hosting_country,
        record.processes_personal_data,
        record.subcontractors,
        record.no_subcontractors_declared,
        record.submitted_at,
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
      `INSERT INTO request_status_history (request_id, from_status, to_status, changed_by)
       VALUES ($1, NULL, $2, $3)`,
      [request.id, record.request_status, request.ownerId],
    );

    await run(`DELETE FROM request_drafts WHERE request_id = $1`, [request.id]);

    await writeRecord();
  });

  return toSummary(
    request.id,
    "submitted",
    request.values,
    record.submitted_at,
  );
}

function slotOf(path: string) {
  const name = path.split("/").pop() ?? "";
  return name.replace(/\.[^.]+$/, "");
}

/** Drop answers to questions that no longer apply. */
function tidy(v: RequestFormValues): RequestFormValues {
  return {
    ...v,
    criticalityJustification:
      v.criticality === "high" ? v.criticalityJustification : "",
    hostingCountry: v.hostingLocation === "outside-ksa" ? v.hostingCountry : "",
    subcontractors: v.noSubcontractors ? [] : v.subcontractors,
  };
}

function toSummary(
  id: string,
  status: RequestState,
  v: RequestFormValues,
  submittedAt: string | null,
): RequestSummary {
  const d = v.documents;
  return {
    id,
    status,
    requestTitle: v.requestTitle,
    providerName: v.providerName,
    serviceType: v.serviceType,
    criticality: v.criticality,
    hostingLocation: v.hostingLocation,
    hostingCountry: v.hostingCountry,
    processesPersonalData: v.processesPersonalData,
    subcontractors: v.subcontractors,
    documentNames: [
      d.riskAssessment,
      d.sla,
      d.complianceStatement,
      ...d.additional,
    ]
      .filter((f) => f !== null)
      .map((f) => f.name),
    submittedAt,
  };
}
