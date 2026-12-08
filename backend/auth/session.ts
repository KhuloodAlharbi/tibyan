// Sessions, server side. The browser only holds a random id in an httpOnly
// cookie; the user lives here.
// TODO(backend): replace the in-memory map with the real session store or
// token check. Keep getSessionUser and requireRole: pages rely on them.

import "server-only";

import { randomBytes } from "node:crypto";

import { authConfig } from "@backend/config/auth";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { cache } from "react";

import { redirect } from "@/i18n/navigation";

import type { Role, SessionUser } from "./types";

type Session = { user: SessionUser; expiresAt: number };

// Kept on globalThis so dev hot reloads don't sign everyone out.
const g = globalThis as typeof globalThis & {
  tibyanSessions?: Map<string, Session>;
};
const sessions = (g.tibyanSessions ??= new Map());

export async function createSession(user: SessionUser, keepSignedIn: boolean) {
  const seconds = keepSignedIn
    ? authConfig.sessionSeconds.long
    : authConfig.sessionSeconds.short;
  const id = randomBytes(32).toString("base64url");
  sessions.set(id, { user, expiresAt: Date.now() + seconds * 1000 });

  (await cookies()).set(authConfig.sessionCookie, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // Without "Keep me signed in" the cookie ends with the browser session.
    maxAge: keepSignedIn ? seconds : undefined,
  });
}

export async function deleteSession() {
  const store = await cookies();
  const id = store.get(authConfig.sessionCookie)?.value;
  if (id) sessions.delete(id);
  store.delete(authConfig.sessionCookie);
}

/** The signed-in user, or null. Cached for one render. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const id = (await cookies()).get(authConfig.sessionCookie)?.value;
  const session = id ? sessions.get(id) : undefined;
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    sessions.delete(id!);
    return null;
  }
  return session.user;
});

/**
 * Returns the user if they have this role. Otherwise redirects:
 * signed out → /signin, other role → that role's home.
 */
export async function requireRole(role: Role): Promise<SessionUser> {
  const user = await getSessionUser();
  const locale = await getLocale();
  if (!user) return redirect({ href: "/signin", locale });
  if (user.role !== role) {
    return redirect({ href: authConfig.homeByRole[user.role], locale });
  }
  return user;
}
