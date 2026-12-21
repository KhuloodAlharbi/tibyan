// The draft solutions as a PDF for the officer to review. Nothing is saved.

import { draftPlanPdf } from "@backend/compliance-agent/response";

export async function POST(request: Request) {
  try {
    const { requestId, analysisId, plan } = await request.json();
    const pdf = await draftPlanPdf(String(requestId), String(analysisId), plan);
    return new Response(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error(`[compliance] draft PDF failed: ${error instanceof Error ? error.name : "unknown"}`);
    return new Response(null, { status: 502 });
  }
}
