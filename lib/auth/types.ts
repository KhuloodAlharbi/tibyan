import type { Role } from "@/config/auth";

export type { Role };

/** What the UI needs to know about the signed-in user. */
export interface SessionUser {
  firstName: string;
  role: Role;
}

export type SignInResult =
  | { ok: true; user: SessionUser; redirectTo: string }
  // Wrong email and wrong password share one reason on purpose.
  | { ok: false; reason: "invalid-credentials" | "pending-approval" };

/** Body of an access request (registration). The role is a request, not a grant. */
export interface AccessRequest {
  role: Role;
  fullName: string;
  email: string;
  /** Department id from config/auth.ts, e.g. "retail" */
  department: string;
  employeeId: string;
  password: string;
}

export interface AccessRequestResult {
  /** Employees verify their email; officers wait for an admin. */
  next: "verify-email" | "pending-approval";
}

/** Shown on /register/submitted. Never includes the password. */
export type SubmittedRequest = Pick<AccessRequest, "email" | "role">;
