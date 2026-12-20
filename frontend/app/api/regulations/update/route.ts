import { isRegulationPath } from "@backend/qa/regulation-files";
import {
  regulationConfig,
  type UpdateProblem,
} from "@backend/regulations/config";
import { updateRegulation } from "@backend/regulations/store";
import type { NextRequest } from "next/server";

/**
 * Saves a new version of one uploaded regulation, at the same path:
 * PUT /api/regulations/update?path=raw/regulations/sama/<file>.pdf, with the
 * PDF as the body. 204 when saved, otherwise { problem }. The original
 * regulations stay as they are.
 */
export async function PUT(request: NextRequest) {
  // Only from this site's own pages.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") {
    return new Response(null, { status: 403 });
  }
  const path = request.nextUrl.searchParams.get("path") ?? "";
  if (!isRegulationPath(path)) return refuse("missing");
  if (request.headers.get("content-type") !== "application/pdf") {
    return refuse("type");
  }
  // Checked before reading, so a huge file is never held in memory.
  const length = Number(request.headers.get("content-length"));
  if (!(length > 0 && length <= regulationConfig.maxBytes)) {
    return refuse("size");
  }

  const body = Buffer.from(await request.arrayBuffer());
  const problem = await updateRegulation(path, body);
  return problem ? refuse(problem) : new Response(null, { status: 204 });
}

function refuse(problem: UpdateProblem) {
  const status = {
    type: 400,
    size: 400,
    duplicate: 409,
    missing: 404,
    protected: 403,
    storage: 502,
  }[problem];
  return Response.json({ problem }, { status });
}
