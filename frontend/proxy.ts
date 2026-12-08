import { authConfig } from "@backend/config/auth";
import { NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";

import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);

// /en/employee/..., /ar/officer, ...
const PROTECTED = new RegExp(
  `^/(${routing.locales.join("|")})(/(?:employee|officer)(?:/.*)?)$`,
);

export default function proxy(request: NextRequest) {
  // Quick check only: no session cookie → sign in, then come back.
  // The pages check the session and role for real (backend/auth/session.ts).
  const { pathname, search } = request.nextUrl;
  const match = pathname.match(PROTECTED);
  if (match && !request.cookies.has(authConfig.sessionCookie)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${match[1]}/signin`;
    url.search = "";
    url.searchParams.set("next", match[2] + search);
    return NextResponse.redirect(url);
  }

  // Language routing. "/" opens the saved language, or English by default.
  // The browser's language is ignored on purpose.
  const headers = new Headers(request.headers);
  headers.delete("accept-language");
  return intl(new NextRequest(request, { headers }));
}

export const config = {
  // Every page except Next internals, API routes and static files.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
