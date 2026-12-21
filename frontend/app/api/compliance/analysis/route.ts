// Writes the gap analysis of one saved version again. Paid: only on request.

import { requestAnalysisText } from "@backend/compliance-agent/graph";

export async function POST(request: Request) {
  try {
    const { requestId, analysisId } = await request.json();
    return Response.json({ status: await requestAnalysisText(String(requestId), String(analysisId)) });
  } catch (error) {
    console.error(`[compliance] analysis text failed: ${error instanceof Error ? error.name : "unknown"}`);
    return new Response(null, { status: 502 });
  }
}
