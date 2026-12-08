import type { Role } from "@backend/config/auth";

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
