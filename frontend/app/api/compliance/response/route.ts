// POST submits the officer's formal response; GET serves its files. A route
// rather than an action, because the attachment can exceed an action's limit.

import { responseFile } from "@backend/compliance-agent/files";
import { requestConfig } from "@backend/config/requests";
import { matchesSignature } from "@backend/requests/blobs";
import { decisionSchema } from "@backend/requests/decision";
import { recordDecision } from "@backend/requests/store";
import { revalidatePath } from "next/cache";

const fail = (reason: "invalid" | "not-found" | "closed" | "storage") =>
  Response.json({ ok: false, reason });

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const body = JSON.parse(String(form.get("response")));
    const decision = decisionSchema.safeParse(body);
    if (!decision.success) return fail("invalid");

    const file = form.get("attachment");
    let attachment;
    if (file instanceof File) {
      const extension = (["pdf", "png", "jpg"] as const).find(
        (kind) => file.name.toLowerCase().endsWith(`.${kind}`),
      );
      const bytes = Buffer.from(await file.arrayBuffer());
      if (!extension || bytes.length > requestConfig.files.maxBytes || !matchesSignature(extension, bytes)) {
        return fail("invalid");
      }
      attachment = { extension, bytes };
    }

    const outcome = await recordDecision(decision.data, {
      responseId: body.responseId,
      analysisId: body.analysisId,
      reviewedPlan: body.reviewedPlan,
      attachment,
    });
    revalidatePath("/", "layout");
    return outcome === "saved" ? Response.json({ ok: true }) : fail(outcome);
  } catch (error) {
    console.error(`[compliance] response failed: ${error instanceof Error ? error.name : "unknown"}`);
    return fail("storage");
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("request") ?? "";
  const kind = params.get("file");
  if (!/^REQ-\d+$/.test(id) || (kind !== "comments" && kind !== "recommendations")) {
    return new Response(null, { status: 404 });
  }
  try {
    return await responseFile(id, kind, params.has("download"));
  } catch (error) {
    console.error(`[compliance] response file failed: ${error instanceof Error ? error.name : "unknown"}`);
    return new Response(null, { status: 502 });
  }
}
