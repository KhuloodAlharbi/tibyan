// POST makes (or finds) the report of one analysis version; GET serves it.

import { reportFile } from "@backend/compliance-agent/files";
import { requestComplianceReport } from "@backend/compliance-agent/graph";

export async function POST(request: Request) {
  try {
    const { requestId, analysisId } = await request.json();
    const result = await requestComplianceReport(String(requestId), String(analysisId));
    return Response.json({ status: result.status });
  } catch (error) {
    console.error(`[compliance] report failed: ${error instanceof Error ? error.name : "unknown"}`);
    return new Response(null, { status: 502 });
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    return await reportFile(params.get("request") ?? "", params.get("analysis") ?? "", params.has("download"));
  } catch (error) {
    console.error(`[compliance] report file failed: ${error instanceof Error ? error.name : "unknown"}`);
    return new Response(null, { status: 404 });
  }
}
