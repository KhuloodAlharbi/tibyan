/**
 * TIBYAN auth service (MOCK).
 *
 * Every function here simulates the backend so the auth pages can be built and
 * tested. Nothing is persisted: no passwords or tokens are written to
 * localStorage, sessionStorage or cookies.
 *
 * TODO(auth): replace each mock with a call to the real auth API
 * (or Microsoft Entra ID for SSO). Sessions must be set by the server as
 * httpOnly cookies, never stored by the browser code.
 */

import { authConfig, type Role } from "@/config/auth";

export type { Role };

export interface SessionUser {
  firstName: string;
  role: Role;
}

export type SignInResult =
  | { ok: true; user: SessionUser; redirectTo: string }
  | { ok: false; reason: "invalid-credentials" | "pending-approval" };

export interface AccessRequest {
  role: Role;
  fullName: string;
  email: string;
  department: string;
  employeeId: string;
  password: string;
}

export type AccessRequestResult = {
  /** employee -> verify email; officer -> waits for an admin */
  next: "verify-email" | "pending-approval";
};

/* ------------------------------------------------------------------ */
/* Mock data: use these to test the pages.                              */
/* ------------------------------------------------------------------ */
type MockAccount = {
  email: string;
  password: string;
  firstName: string;
  role: Role;
  status: "active" | "pending-approval";
};

export const MOCK_ACCOUNTS: readonly MockAccount[] = [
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

const LATENCY_MS = 700;
const wait = (ms = LATENCY_MS) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* API                                                                  */
/* ------------------------------------------------------------------ */

/**
 * The role always comes from the account, never from the sign-in form.
 * Wrong email and wrong password return the same reason on purpose.
 * "pending-approval" is only revealed after the password is verified.
 */
export async function signIn(
  email: string,
  password: string,
  // TODO(auth): send to the server to choose session length.
  _keepSignedIn: boolean,
): Promise<SignInResult> {
  await wait();
  const account = MOCK_ACCOUNTS.find(
    (a) => a.email === email.trim().toLowerCase(),
  );
  if (!account || account.password !== password) {
    return { ok: false, reason: "invalid-credentials" };
  }
  if (account.status === "pending-approval") {
    return { ok: false, reason: "pending-approval" };
  }
  return {
    ok: true,
    user: { firstName: account.firstName, role: account.role },
    redirectTo: authConfig.homeByRole[account.role],
  };
}

/** TODO(auth): start the Microsoft Entra ID (OIDC) redirect flow. */
export async function signInWithMicrosoft(): Promise<{
  ok: false;
  reason: "not-configured";
}> {
  await wait(300);
  return { ok: false, reason: "not-configured" };
}

/**
 * Creates an access REQUEST. The chosen role is a request, not a grant:
 * employees activate after email verification, officers wait for an admin.
 */
export async function requestAccess(
  // TODO(auth): POST to the server; the password must only ever travel over
  // HTTPS to the API and be hashed there.
  request: AccessRequest,
): Promise<AccessRequestResult> {
  await wait();
  return {
    next: request.role === "officer" ? "pending-approval" : "verify-email",
  };
}

/** TODO(auth): resend the verification email. */
export async function resendVerificationEmail(_email: string) {
  await wait(500);
  return { ok: true as const };
}

/**
 * Always resolves the same way whether or not the email exists, so the page
 * cannot be used to find out who has an account.
 * TODO(auth): call the reset endpoint.
 */
export async function requestPasswordReset(_email: string) {
  await wait();
  return { ok: true as const };
}

/* ------------------------------------------------------------------ */
/* Hand-off to /register/submitted                                      */
/* Only the email and role are kept, for this tab only, so the status   */
/* screen can show them. Never the password.                            */
/* ------------------------------------------------------------------ */
const SUBMITTED_KEY = "tibyan.accessRequest";

export type SubmittedRequest = Pick<AccessRequest, "email" | "role">;

export function rememberSubmittedRequest(value: SubmittedRequest) {
  try {
    sessionStorage.setItem(SUBMITTED_KEY, JSON.stringify(value));
  } catch {
    // Storage unavailable: the status page falls back to a generic message.
  }
}

export function readSubmittedRequest(): SubmittedRequest | null {
  try {
    const raw = sessionStorage.getItem(SUBMITTED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SubmittedRequest>;
    if (
      typeof parsed.email === "string" &&
      (parsed.role === "employee" || parsed.role === "officer")
    ) {
      return { email: parsed.email, role: parsed.role };
    }
  } catch {
    // ignore
  }
  return null;
}
