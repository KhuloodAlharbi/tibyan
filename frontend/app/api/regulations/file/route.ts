import {
  isRegulationPath,
  openRegulationFile,
} from "@backend/qa/regulation-files";
import type { NextRequest } from "next/server";

/**
 * One regulation PDF, for the viewer:
 * GET /api/regulations/file?path=raw/regulations/sama/<file>.pdf
 * (the `file` of a Q&A source). Read only; nothing outside raw/regulations/.
 */
export async function GET(request: NextRequest) {
  const file = request.nextUrl.searchParams.get("path") ?? "";
  if (!isRegulationPath(file)) return new Response(null, { status: 400 });

  try {
    const found = await openRegulationFile(
      file,
      parseRange(request.headers.get("range")),
    );
    if (!found) return new Response(null, { status: 404 });
    const [first, last] = found.range ?? [0, found.size - 1];
    return new Response(found.body, {
      status: found.range ? 206 : 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline",
        "Content-Length": String(last - first + 1),
        "Accept-Ranges": "bytes",
        ...(found.range && {
          "Content-Range": `bytes ${first}-${last}/${found.size}`,
        }),
        // Regulation files don't change under the same name (it ends with a
        // hash of the content).
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    // Name and message: they never hold the token.
    console.error(
      "[regulations] can't read file:",
      error instanceof Error ? `${error.name}: ${error.message}` : "unknown",
    );
    return new Response(null, { status: 502 });
  }
}

/** "bytes=100-199" or "bytes=100-". Other forms: the whole file. */
function parseRange(header: string | null) {
  const match = header?.match(/^bytes=(\d+)-(\d*)$/);
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : null;
  return end !== null && end < start ? null : { start, end };
}
