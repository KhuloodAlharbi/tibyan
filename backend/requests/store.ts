// Requests in PostgreSQL: unfinished ones in request_drafts, submitted ones
// in requests. There are no accounts, so requests have no owner. The
// documents stay in Azure Storage.

import "server-only";

import {
  highestRequestNumber,
  listFolderWithSizes,
  requestFolder,
} from "@backend/azure/storage";
import { requestConfig } from "@backend/config/requests";
import { query, transaction } from "@backend/db";

import type { ComplianceSubmission } from "../compliance-agent/response";
import { decisionSchema, type Decision, type DecisionInput } from "./decision";
import type { RequestRecord } from "./record";
import { EMPTY_REQUEST, type RequestFormValues } from "./schema";
import type {
  AppLocale,
  DocumentKind,
  ExpectedBlob,
  RequestStage,
  RequestSummary,
  StoredRequest,
  SubmittedRequest,
} from "./types";

/** Decision -> request_status in the database. */
const DB_STATUS: Record<Decision, string> = {
  "needs-review": "Needs Adjustment",
  compliant: "Approved",
  "non-compliant": "Rejected",
};

/** request_status -> the status the pages show. */
export function toStage(requestStatus: string): RequestStage {
  const found = Object.entries(DB_STATUS).find(([, s]) => s === requestStatus);
  return found ? (found[0] as Decision) : "submitted";
}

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
    request_status: string;
    form_values: RequestFormValues | null;
    submitted_at: Date | null;
    updated_at: Date;
  }>(
    `SELECT request_id, request_title, third_party_name, request_description,
            request_status, form_values, submitted_at, updated_at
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
        toStage(r.request_status),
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

/** How many requests have no decision yet. */
export async function countWaiting() {
  const [row] = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM requests
     WHERE request_status::text <> ALL($1::text[])`,
    [Object.values(DB_STATUS)],
  );
  return row.count;
}

// Document slots in the order the form shows them.
const SLOT_ORDER: string[] = requestConfig.requiredDocuments.map(
  (d) => requestConfig.storage.blobNames[d],
);

/** One submitted request with its documents, or null. */
export async function getSubmitted(
  id: string,
): Promise<SubmittedRequest | null> {
  const [r] = await query<{
    request_id: string;
    request_title: string;
    third_party_name: string;
    request_description: string;
    request_status: string;
    request_date: string;
    submitted_at: Date | null;
    note: string | null;
    decided_at: Date | null;
  }>(
    `SELECT request_id, request_title, third_party_name, request_description,
            request_status, request_date::text AS request_date, submitted_at,
            d.note, d.decided_at
     FROM requests r
     LEFT JOIN LATERAL (
       SELECT note, decided_at FROM request_decisions
       WHERE request_id = r.request_id ORDER BY decided_at DESC LIMIT 1
     ) d ON true
     WHERE request_id = $1`,
    [id],
  );
  if (!r) return null;

  const docs = await storedDocuments(id);

  return {
    id: r.request_id,
    requestTitle: r.request_title,
    providerName: r.third_party_name,
    requestDescription: r.request_description,
    status: toStage(r.request_status),
    decision: r.decided_at && {
      note: r.note ?? "",
      decidedAt: r.decided_at.toISOString(),
    },
    requestDate: r.request_date,
    submittedAt: r.submitted_at?.toISOString() ?? null,
    // No storage paths for the page.
    documents: docs.map(({ slot, kind, sizeBytes }) => ({
      slot,
      kind,
      sizeBytes,
    })),
  };
}

/**
 * Saves a decision and the new status together. An approved or rejected
 * request is closed. The row is locked, so of two officers deciding at once
 * the second one sees the first decision.
 */
export async function recordDecision(input: DecisionInput, compliance?: ComplianceSubmission) {
  const { requestId, decision, note } = decisionSchema.parse(input);
  const service = compliance ? await import("../compliance-agent/response") : null;
  const submission = service?.submissionSchema.parse(compliance);
  return transaction(async (run) => {
    const [row] = await run<{ request_status: string }>(
      `SELECT request_status FROM requests WHERE request_id = $1 FOR UPDATE`,
      [requestId],
    );
    if (!row) return "not-found";
    if (submission && service) {
      const [existing] = await run(
        "SELECT * FROM compliance_response WHERE response_id = $1", [submission.responseId],
      );
      if (existing) {
        if (existing.request_id !== requestId || existing.analysis_id !== submission.analysisId ||
            existing.decision !== DB_STATUS[decision] || existing.response_summary !== note ||
            !await service.matchesSubmittedFiles(submission, existing.comments_path, existing.recommendations_path))
          throw new Error("RESPONSE_COMMAND_CONFLICT");
        return "saved";
      }
    }
    const stage = toStage(row.request_status);
    if (stage === "compliant" || stage === "non-compliant") return "closed";

    const [saved] = await run<{ id: string; decided_at: Date }>(
      `INSERT INTO request_decisions (id, request_id, decision, note)
       VALUES (COALESCE($4::uuid, gen_random_uuid()), $1, $2, $3) RETURNING id, decided_at`,
      [requestId, DB_STATUS[decision], note, submission?.responseId ?? null],
    );
    const files = submission && service ? await service.prepareResponseFiles(run, requestId, submission) : null;
    if (files && submission) {
      await run(
        `INSERT INTO compliance_response (response_id, request_id, analysis_id, decision, response_summary,
          reviewed_at, comments_path, recommendations_path) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [saved.id, requestId, submission.analysisId, DB_STATUS[decision], note, saved.decided_at,
          files.commentsPath, files.recommendationsPath],
      );
    }
    await run(
      `UPDATE requests SET request_status = $2, updated_at = now()
       WHERE request_id = $1`,
      [requestId, DB_STATUS[decision]],
    );
    await files?.upload();
    return "saved";
  });
}

/** The request's documents, without their storage paths. */
export async function listDocuments(id: string) {
  return (await storedDocuments(id)).map(({ slot, sizeBytes }) => ({
    slot,
    sizeBytes,
  }));
}

/** What the request says about itself, or null. */
export async function requestFacts(id: string) {
  const [row] = await query<{
    title: string;
    provider: string;
    description: string;
  }>(
    `SELECT request_title AS title, third_party_name AS provider,
            request_description AS description
     FROM requests WHERE request_id = $1`,
    [id],
  );
  return row ?? null;
}

/** Where one submitted document is stored, or null. Server use only. */
export async function documentBlob(id: string, slot: string) {
  const doc = (await storedDocuments(id)).find((d) => d.slot === slot);
  return doc ? { path: doc.path, kind: doc.kind } : null;
}

/**
 * The request's documents, read from its folder in raw storage
 * (raw/requests/submitted_documents/{id}/), in form order. Only the four
 * known names with a known extension count, e.g. contract.pdf.
 */
async function storedDocuments(id: string) {
  const files = await listFolderWithSizes(requestFolder(id));
  const docs = [];

  for (const file of files) {
    const match = file.path
      .split("/")
      .pop()
      ?.match(/^([a-z_]+)\.(pdf|png|jpg)$/);
    if (!match || !SLOT_ORDER.includes(match[1])) continue;
    docs.push({
      slot: match[1],
      kind: match[2] as DocumentKind,
      sizeBytes: file.size,
      path: file.path,
    });
  }

  return docs.sort(
    (a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot),
  );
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

function toSummary(
  id: string,
  status: RequestStage,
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
