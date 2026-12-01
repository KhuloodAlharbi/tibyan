"use server";

// Server actions for the request form. Each one checks the session and
// validates again: never trust what the browser sends.

import { getSessionUser } from "@/lib/auth/session";

import { draftSchema, submitSchema } from "./schema";
import { saveDraft, submitRequest } from "./store";
import type { SaveResult } from "./types";

async function employeeId() {
  const user = await getSessionUser();
  return user?.role === "employee" ? user.id : null;
}

export async function submitRequestAction(
  values: unknown,
  draftId?: string,
): Promise<SaveResult> {
  const ownerId = await employeeId();
  if (!ownerId) return { ok: false, reason: "signed-out" };
  const parsed = submitSchema().safeParse(values);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  return { ok: true, request: submitRequest(ownerId, parsed.data, draftId) };
}

export async function saveDraftAction(
  values: unknown,
  draftId?: string,
): Promise<SaveResult> {
  const ownerId = await employeeId();
  if (!ownerId) return { ok: false, reason: "signed-out" };
  const parsed = draftSchema.safeParse(values);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  return { ok: true, request: saveDraft(ownerId, parsed.data, draftId) };
}
