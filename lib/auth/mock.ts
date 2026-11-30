// Fake backend so the auth pages work without a server.
// Nothing is stored: no passwords or tokens in localStorage or cookies.

import { authConfig } from "@/config/auth";

import type {
  AccessRequest,
  AccessRequestResult,
  Role,
  SignInResult,
} from "./types";

/** Test accounts. See docs/backend.md. */
export const MOCK_ACCOUNTS: readonly {
  email: string;
  password: string;
  firstName: string;
  role: Role;
  status: "active" | "pending-approval";
}[] = [
  {
    email: "employee@examplebank.sa",
    password: "Employee#2026",
    firstName: "Sara",
    role: "employee",
    status: "active",
  },
  {
    email: "officer@examplebank.sa",
    password: "Officer#2026",
    firstName: "Omar",
    role: "officer",
    status: "active",
  },
  {
    email: "pending.officer@examplebank.sa",
    password: "Pending#2026",
    firstName: "Lina",
    role: "officer",
    status: "pending-approval",
  },
];

const wait = (ms = 700) => new Promise((r) => setTimeout(r, ms));

export async function signIn(
  email: string,
  password: string,
  // Not used by the mock; the real API decides the session length.
  _keepSignedIn: boolean,
): Promise<SignInResult> {
  await wait();
  const account = MOCK_ACCOUNTS.find(
    (a) => a.email === email.trim().toLowerCase(),
  );
  if (!account || account.password !== password) {
    return { ok: false, reason: "invalid-credentials" };
  }
  // Only reveal "pending" after the password checks out.
  if (account.status === "pending-approval") {
    return { ok: false, reason: "pending-approval" };
  }
  return {
    ok: true,
    user: { firstName: account.firstName, role: account.role },
    redirectTo: authConfig.homeByRole[account.role],
  };
}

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
