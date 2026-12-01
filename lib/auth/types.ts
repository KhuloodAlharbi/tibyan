import type { Role } from "@/config/auth";

export type { Role };

/** What the UI needs to know about the signed-in user. */
export interface SessionUser {
  /** The employee_id for employees, e.g. "EMP-TEST-001" */
  id: string;
  firstName: string;
  fullName: string;
  role: Role;
}

export interface SignInInput {
  /** The role picked on the sign-in page. Must match the account's role. */
  role: Role;
  email: string;
  password: string;
  keepSignedIn: boolean;
  /** Page to return to, from /signin?next=... Ignored unless it's safe. */
  next?: string;
}

export type SignInResult =
  | { ok: true; firstName: string; redirectTo: string }
  | {
      ok: false;
      // Wrong email and wrong password share one reason on purpose.
      reason: "invalid-credentials" | "pending-approval" | "role-mismatch";
    };

/** Body of an access request (registration). The role is a request, not a grant. */
export interface AccessRequest {
  role: Role;
  fullName: string;
  email: string;
  /** Department id from config/auth.ts, e.g. "RISK" */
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
