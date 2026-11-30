// Passes the email and role from /register to /register/submitted,
// for this tab only. Never the password.

import type { SubmittedRequest } from "./types";

const KEY = "tibyan.accessRequest";

export function rememberSubmittedRequest(value: SubmittedRequest) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Storage blocked: the status page shows a generic message instead.
  }
}

export function readSubmittedRequest(): SubmittedRequest | null {
  try {
    const parsed = JSON.parse(
      sessionStorage.getItem(KEY) ?? "null",
    ) as Partial<SubmittedRequest> | null;
    if (
      typeof parsed?.email === "string" &&
      (parsed.role === "employee" || parsed.role === "officer")
    ) {
      return { email: parsed.email, role: parsed.role };
    }
  } catch {
    // Ignore bad or missing data.
  }
  return null;
}
