import { isRegulationPath } from "@backend/qa/regulation-files";
import type { DeleteProblem } from "@backend/regulations/config";
import { removeRegulation } from "@backend/regulations/store";
import type { NextRequest } from "next/server";

/**
 * Deletes one uploaded regulation PDF and what the assistant searches from it:
 * DELETE /api/regulations/remove?path=raw/regulations/sama/<file>.pdf
 * 204 when deleted, otherwise { problem }. The original regulations stay.
 */
export async function DELETE(request: NextRequest) {
  // Only from this site's own pages.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") {
    return new Response(null, { status: 403 });
  }
  const path = request.nextUrl.searchParams.get("path") ?? "";
  if (!isRegulationPath(path)) return refuse("missing");

  const problem = await removeRegulation(path);
  return problem ? refuse(problem) : new Response(null, { status: 204 });
}

function refuse(problem: DeleteProblem) {
  const status = { missing: 404, protected: 403, storage: 502 }[problem];
  return Response.json({ problem }, { status });
}
