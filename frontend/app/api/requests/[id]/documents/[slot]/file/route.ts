// The document's bytes, for the Ask TIBYAN viewer. The route above this one
// redirects to Azure instead, which a page's script may not read.

import { documentRefSchema } from "@backend/assistant/types";
import { readBlob, storageError } from "@backend/azure/storage";
import { documentBlob } from "@backend/requests/store";

const CONTENT_TYPES = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; slot: string }> },
) {
  const { id, slot } = await params;
  if (!documentRefSchema.safeParse(`${id}/${slot}`).success) {
    return new Response(null, { status: 404 });
  }

  try {
    const doc = await documentBlob(id, slot);
    if (!doc) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(await readBlob(doc.path)), {
      headers: {
        "Content-Type": CONTENT_TYPES[doc.kind],
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error(`Read ${id}/${slot} failed: ${storageError(error)}`);
    return new Response(null, { status: 502 });
  }
}
