// The request record (request.json) the data pipeline reads.
// Contract: docs/request-json.md and docs/schemas/request.v1.schema.json.
// Server only.

import "server-only";

import { requestConfig } from "@backend/config/requests";
import schema from "@docs/schemas/request.v1.schema.json";
import { Ajv2020 } from "ajv/dist/2020.js";

import type { StoredRequest } from "./types";

/** request_status values, in the order a request can move through them. */
export type RecordStatus = (typeof requestConfig.statuses)[number];

/** Field names and types exactly as in the schema. Nothing else goes in. */
export interface RequestRecord {
  request_id: string;
  request_title: string;
  request_description: string;
  third_party_name: string;
  request_date: string;
  request_status: RecordStatus;
  submitted_document_path: string;
}

/** Riyadh is UTC+3 all year (no daylight saving). */
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

/** "2026-12-01", the date in Riyadh. */
function riyadhDate(at: Date) {
  return new Date(at.getTime() + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Form values → contract. The ONLY place that builds the record.
 * The values were validated with submitSchema() when the submission started.
 */
export function toRequestJson(
  request: StoredRequest,
  submittedAt: Date,
): RequestRecord {
  const v = request.values;
  if (!request.folder) throw new Error("Request has no folder");
  return {
    request_id: request.id,
    request_title: v.requestTitle.trim(),
    request_description: v.requestDescription.trim(),
    third_party_name: v.providerName.trim(),
    request_date: riyadhDate(submittedAt),
    request_status: "Pending Review",
    submitted_document_path: request.folder,
  };
}

const ajv = new Ajv2020({ allErrors: true });
const validate = ajv.compile<RequestRecord>(schema);

/** Throws (loudly) if the record breaks the schema. Never write it then. */
export function assertValidRecord(record: RequestRecord): void {
  const valid: boolean = validate(record);
  if (!valid) {
    const details = (validate.errors ?? [])
      .map((e) => `${e.instancePath || "/"} ${e.message}`)
      .join("; ");
    console.error(
      `[requests] request.json for ${record.request_id} fails the schema: ${details}`,
    );
    throw new Error(`request.json fails the schema: ${details}`);
  }
}

/** One JSON object on one line, then a newline. Arabic stays as is. */
export function serializeRecord(record: RequestRecord) {
  return `${JSON.stringify(record)}\n`;
}
