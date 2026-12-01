// Fake backend for the registration and password pages.
// Nothing is stored: no passwords or tokens in localStorage or cookies.
// Sign-in is in ./actions (server side), not here.

import type { AccessRequest, AccessRequestResult } from "./types";

const wait = (ms = 700) => new Promise((r) => setTimeout(r, ms));

export async function signInWithMicrosoft(): Promise<{
  ok: false;
  reason: "not-configured";
}> {
  await wait(300);
  return { ok: false, reason: "not-configured" };
}

export async function requestAccess(
  request: AccessRequest,
): Promise<AccessRequestResult> {
  await wait();
  return {
    next: request.role === "officer" ? "pending-approval" : "verify-email",
  };
}

export async function resendVerificationEmail(_email: string) {
  await wait(500);
  return { ok: true as const };
}

/** Same answer whether or not the email exists. */
export async function requestPasswordReset(_email: string) {
  await wait();
  return { ok: true as const };
}
