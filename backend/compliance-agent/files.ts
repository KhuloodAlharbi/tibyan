// The files an officer or employee may open. Paths are looked up here from
// IDs: a page never names a storage path.

import "server-only";

import { z } from "zod";

import { readComplianceFile } from "../azure/storage";
import { query } from "../db";
import { isPartial } from "./coverage";
import { renderIncompleteDraft } from "./nodes/saved-report";
import { completedAnalysis, getAnalysis, hasReportPdf } from "./repository";

const TYPES = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg" };

async function fileResponse(path: string, name: string, download: boolean) {
  const extension = path.split(".").pop() as keyof typeof TYPES;
  return new Response(new Uint8Array(await readComplianceFile(path)), {
    headers: {
      "Content-Type": TYPES[extension],
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}.${extension}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function reportFile(requestId: string, analysisId: string, download: boolean) {
  const id = z.uuid().parse(analysisId);
  if (isPartial(await getAnalysis(requestId, id))) {
    const { analysis, pdf } = await renderIncompleteDraft(requestId, id);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": TYPES.pdf,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${analysis.request_id}-v${analysis.analysis_version}-DRAFT-INCOMPLETE.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  const row = await completedAnalysis(requestId, id);
  if (!(await hasReportPdf(row))) return new Response(null, { status: 404 });
  return fileResponse(row.analysis_report_path!, `${row.request_id}-v${row.analysis_version}-report`, download);
}

interface ResponseRow {
  comments_path: string | null;
  recommendations_path: string | null;
}

/** The files sent with the request's latest decision, if it has any. */
async function latestResponse(requestId: string) {
  const [row] = await query<ResponseRow>(
    `SELECT comments_path, recommendations_path FROM compliance_response
     WHERE request_id = $1 AND response_id =
       (SELECT id FROM request_decisions WHERE request_id = $1 ORDER BY decided_at DESC LIMIT 1)`,
    [requestId],
  );
  return row;
}

export type ResponseFileKind = "recommendations" | "comments";

export async function responseFileKinds(requestId: string) {
  const row = await latestResponse(requestId);
  const kinds: ResponseFileKind[] = [];
  if (row?.recommendations_path) kinds.push("recommendations");
  if (row?.comments_path) kinds.push("comments");
  return kinds;
}

export async function responseFile(requestId: string, kind: ResponseFileKind, download: boolean) {
  const path = (await latestResponse(requestId))?.[`${kind}_path`];
  if (!path) return new Response(null, { status: 404 });
  return fileResponse(path, `${requestId}-${kind}`, download);
}
