// A draft for the officer to review. Nothing is saved.

import { requestRecommendations } from "@backend/compliance-agent/graph";

export async function POST(request: Request) {
  try {
    const { requestId, analysisId } = await request.json();
    const draft = await requestRecommendations(String(requestId), String(analysisId));
    return Response.json({ recommendations: draft.recommendations });
  } catch (error) {
    console.error(`[compliance] recommendations failed: ${error instanceof Error ? error.name : "unknown"}`);
    return new Response(null, { status: 502 });
  }
}
