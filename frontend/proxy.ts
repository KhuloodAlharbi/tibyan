import { NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";

import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);

export default function proxy(request: NextRequest) {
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
