import {
  isGroup,
  regulationConfig,
  type UploadProblem,
} from "@backend/regulations/config";
import { addRegulation } from "@backend/regulations/store";
import type { NextRequest } from "next/server";

/**
 * Adds one regulation PDF:
 * POST /api/regulations/upload?group=sama&name=<file>.pdf, with the PDF as
 * the body. 201 when saved, otherwise { problem }.
 */
export async function POST(request: NextRequest) {
  // Only from this site's own pages.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") {
    return new Response(null, { status: 403 });
  }
  const params = request.nextUrl.searchParams;
  const group = params.get("group");
  if (!isGroup(group)) return refuse("group");
  if (request.headers.get("content-type") !== "application/pdf") {
    return refuse("type");
  }
  // Checked before reading, so a huge file is never held in memory.
  const length = Number(request.headers.get("content-length"));
  if (!(length > 0 && length <= regulationConfig.maxBytes)) {
    return refuse("size");
  }

  const body = Buffer.from(await request.arrayBuffer());
  const problem = await addRegulation(group, params.get("name") ?? "", body);
  return problem ? refuse(problem) : new Response(null, { status: 201 });
}

function refuse(problem: UploadProblem) {
  return Response.json(
    { problem },
    { status: problem === "storage" ? 502 : 400 },
  );
}
