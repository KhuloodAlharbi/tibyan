import { NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";

import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);

/**
 * Locale routing. "/" goes to the saved choice (NEXT_LOCALE cookie) or English.
 * The browser's Accept-Language is ignored on purpose: English is the default
 * until the user picks Arabic with the switcher.
 */
export default function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("accept-language");
  return intl(new NextRequest(request, { headers }));
}

export const config = {
  // Everything except Next internals, API routes and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
