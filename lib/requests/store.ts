// Mock request store: kept in server memory, so it resets when the server
// restarts. Files are not stored, only their name, size and type.
// TODO(backend): replace these functions with calls to the real requests API
// (see docs/backend.md). Keep the signatures and the pages won't change.

import "server-only";

import { requestConfig } from "@/config/requests";

import type { RequestFormValues } from "./schema";
import type { RequestSummary, StoredRequest } from "./types";

// On globalThis so dev hot reloads keep the data.
const g = globalThis as typeof globalThis & {
  tibyanRequests?: { next: number; items: Map<string, StoredRequest> };
};
const db = (g.tibyanRequests ??= {
  next: requestConfig.firstRequestNumber,
  items: new Map(),
});

/** The owner's requests, newest first. */
export function listRequests(ownerId: string): RequestSummary[] {
  return [...db.items.values()]
    .filter((r) => r.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(toSummary);
}

/** A draft the owner can continue, or null. */
export function getDraft(id: string, ownerId: string) {
  const r = db.items.get(id);
  return r && r.ownerId === ownerId && r.status === "draft" ? r : null;
}

export function saveDraft(
  ownerId: string,
  values: RequestFormValues,
  draftId?: string,
): RequestSummary {
  return toSummary(save(ownerId, values, "draft", draftId));
}

/** Submits a new request, or a draft the owner already saved. */
export function submitRequest(
  ownerId: string,
  values: RequestFormValues,
  draftId?: string,
): RequestSummary {
  // TODO(backend): this is where the AI review would be queued.
  return toSummary(save(ownerId, values, "submitted", draftId));
}

function save(
  ownerId: string,
  values: RequestFormValues,
  status: StoredRequest["status"],
  draftId?: string,
) {
  const now = new Date().toISOString();
  const existing = draftId ? getDraft(draftId, ownerId) : null;
  const request: StoredRequest = {
    id: existing?.id ?? `REQ-${db.next++}`,
    ownerId,
    status,
    values: tidy(values),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    submittedAt: status === "submitted" ? now : null,
  };
  db.items.set(request.id, request);
  return request;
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

function toSummary(r: StoredRequest): RequestSummary {
  const d = r.values.documents;
  return {
    id: r.id,
    status: r.status,
    providerName: r.values.providerName,
    serviceType: r.values.serviceType,
    criticality: r.values.criticality,
    hostingLocation: r.values.hostingLocation,
    hostingCountry: r.values.hostingCountry,
    processesPersonalData: r.values.processesPersonalData,
    subcontractors: r.values.subcontractors,
    documentNames: [
      d.riskAssessment,
      d.sla,
      d.complianceStatement,
      ...d.additional,
    ]
      .filter((f) => f !== null)
      .map((f) => f.name),
    submittedAt: r.submittedAt,
  };
}
