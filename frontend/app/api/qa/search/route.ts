import { searchRegulations } from "@backend/qa/search";
import type { NextRequest } from "next/server";

/**
 * Test the regulation search on its own:
 * GET /api/qa/search?q=...&k=6
 * Returns chunks in final_rank order, with reranker scores and PDF boxes.
 */
export async function GET(request: NextRequest) {
  // A developer tool: not served in production.
  if (process.env.NODE_ENV === "production") {
    return new Response(null, { status: 404 });
  }
  const params = request.nextUrl.searchParams;
  const question = params.get("q")?.trim() ?? "";
  if (!question || question.length > 2000) {
    return Response.json({ error: "Add ?q=your question" }, { status: 400 });
  }

  const topK = clamp(Number(params.get("k") ?? 6), 1, 20);
  try {
    const hits = await searchRegulations(question, {
      topK,
      signal: request.signal,
    });
    return Response.json({ question, count: hits.length, hits });
  } catch (error) {
    // The message only: it never holds the tokens.
    const message = error instanceof Error ? error.message : "unknown";
    console.error("[qa] search failed:", message);
    return Response.json({ error: message }, { status: 502 });
  }
}

function clamp(value: number, low: number, high: number) {
  return Number.isFinite(value) ? Math.min(Math.max(value, low), high) : low;
}
