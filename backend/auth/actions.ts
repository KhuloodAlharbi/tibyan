"use server";

// Sign in and sign out. They run on the server, so the session cookie
// can be httpOnly.

import { authConfig, roles } from "@backend/config/auth";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { redirect } from "@/i18n/navigation";

import { findAccount } from "./mock-accounts";
import { createSession, deleteSession } from "./session";
import type { Role, SignInInput, SignInResult } from "./types";

const signInSchema = z.object({
  role: z.enum(roles),
  email: z.string().max(320),
  password: z.string().max(200),
  keepSignedIn: z.boolean(),
  next: z.string().max(500).optional(),
});

export async function signIn(input: SignInInput): Promise<SignInResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid-credentials" };
  const { role, email, password, keepSignedIn, next } = parsed.data;

  // TODO(backend): call the real sign-in API here.
  await new Promise((r) => setTimeout(r, 500));
  const account = findAccount(email, password);
  if (!account) return { ok: false, reason: "invalid-credentials" };
  // Only reveal more after the password checks out.
  if (account.status === "pending-approval") {
    return { ok: false, reason: "pending-approval" };
  }
  if (account.role !== role) return { ok: false, reason: "role-mismatch" };

  const { id, firstName, fullName } = account;
  await createSession({ id, firstName, fullName, role }, keepSignedIn);
  return {
    ok: true,
    firstName,
    redirectTo: safeNext(next, role) ?? authConfig.homeByRole[role],
  };
}

export async function signOut() {
  await deleteSession();
  redirect({ href: "/signin", locale: await getLocale() });
}

/**
 * Only plain paths inside the role's own area, e.g. /employee/requests?draft=REQ-011.
 * Anything else (other sites, "..", odd characters) falls back to the role's home.
 */
function safeNext(next: string | undefined, role: Role) {
  if (!next) return null;
  const area = role === "employee" ? "employee" : "officer";
  const pattern = new RegExp(
    `^/${area}(/[A-Za-z0-9_-]+)*/?(\\?[A-Za-z0-9_=&-]*)?$`,
  );
  return pattern.test(next) ? next : null;
}
