// The request record (request.json) the data pipeline reads.
// Contract: docs/request-json.md and docs/schemas/request.v1.schema.json.
// Server only.

import "server-only";

import { Ajv2020 } from "ajv/dist/2020.js";

import schema from "@/docs/schemas/request.v1.schema.json";

import type { StoredRequest } from "./types";

/** Field names and types exactly as in the schema. */
export interface RequestRecord {
  request_id: string;
  employee_id: string;
  request_title: string;
  request_description: string;
  third_party_name: string;
  request_date: string;
  request_status: "Pending";
  submitted_document_path: string;
  schema_version: "1.0";
  source: "TIBYAN_APP";
  submitted_at: string;
  language: "en" | "ar";
  service_type: string;
  criticality: string;
  criticality_justification: string | null;
  hosting_location: string;
  hosting_country: string | null;
  processes_personal_data: boolean;
  subcontractors: string[];
  no_subcontractors_declared: boolean;
}

/** "cloud-hosting" → "CLOUD_HOSTING" */
const code = (value: string) => value.replaceAll("-", "_").toUpperCase();

/** "" → null */
const orNull = (value: string) => (value.trim() === "" ? null : value.trim());

/** Riyadh is UTC+3 all year (no daylight saving). */
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

/** "2026-12-01T14:06:40+03:00" and "2026-12-01", both in Riyadh time. */
function riyadhTime(at: Date) {
  const local = new Date(at.getTime() + RIYADH_OFFSET_MS)
    .toISOString()
    .slice(0, 19);
  return { date: local.slice(0, 10), timestamp: `${local}+03:00` };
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
  if (!request.folder || !request.locale) {
    throw new Error("Request has no folder or language");
  }
  if (!v.serviceType || !v.criticality || !v.hostingLocation) {
    throw new Error("Request is missing required answers");
  }
  const { date, timestamp } = riyadhTime(submittedAt);
  return {
    request_id: request.id,
    employee_id: request.ownerId,
    request_title: v.requestTitle.trim(),
    request_description: v.serviceDescription.trim(),
    third_party_name: v.providerName.trim(),
    request_date: date,
    request_status: "Pending",
    submitted_document_path: request.folder,
    schema_version: "1.0",
    source: "TIBYAN_APP",
    submitted_at: timestamp,
    language: request.locale,
    service_type: code(v.serviceType),
    criticality: code(v.criticality),
    criticality_justification:
      v.criticality === "high" ? orNull(v.criticalityJustification) : null,
    hosting_location: code(v.hostingLocation),
    hosting_country:
      v.hostingLocation === "outside-ksa" ? orNull(v.hostingCountry) : null,
    processes_personal_data: v.processesPersonalData === "yes",
    subcontractors: v.noSubcontractors
      ? []
      : v.subcontractors.map((s) => s.trim()),
    no_subcontractors_declared: v.noSubcontractors,
  };
}

const ajv = new Ajv2020({
  allErrors: true,
  allowUnionTypes: true,
  // The schema's allOf branches use maxItems/minItems without "type": "array".
  // Valid JSON Schema, but ajv's strictTypes would warn on every start.
  strictTypes: false,
});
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
