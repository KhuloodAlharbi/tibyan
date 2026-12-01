import type { RequestFormValues } from "./schema";

/**
 * "submitted" = waiting for the AI review. Later statuses (AI review
 * running, needs revision, with officer...) come with the backend.
 */
export type RequestState = "draft" | "submitted";

export interface StoredRequest {
  /** e.g. "REQ-2042" */
  id: string;
  ownerId: string;
  status: RequestState;
  values: RequestFormValues;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
}

/** What the pages show. Never the whole stored record. */
export interface RequestSummary {
  id: string;
  status: RequestState;
  providerName: string;
  serviceType: RequestFormValues["serviceType"];
  criticality: RequestFormValues["criticality"];
  hostingLocation: RequestFormValues["hostingLocation"];
  hostingCountry: string;
  processesPersonalData: RequestFormValues["processesPersonalData"];
  subcontractors: string[];
  documentNames: string[];
  /** ISO date, or null for drafts */
  submittedAt: string | null;
}

export type SaveResult =
  | { ok: true; request: RequestSummary }
  | { ok: false; reason: "invalid" | "signed-out" };
