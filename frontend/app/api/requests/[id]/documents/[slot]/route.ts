// Opens one submitted document: redirects to a short-lived, read-only
// Azure link (see viewUrl). A new link on every request, so a page left
// open never holds an expired one. Used by the request detail page.

import { storageError, viewUrl } from "@backend/azure/storage";
import { requestConfig } from "@backend/config/requests";
import { documentBlob } from "@backend/requests/store";
import type { DocumentKind } from "@backend/requests/types";
import { NextResponse } from "next/server";

const SLOTS: readonly string[] = Object.values(requestConfig.storage.blobNames);

const CONTENT_TYPES: Record<DocumentKind, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; slot: string }> },
) {
  const { id, slot } = await params;

  // Only known IDs and document names reach the database or storage.
  if (!/^REQ-\d+$/.test(id) || !SLOTS.includes(slot)) {
    return new NextResponse(null, { status: 404 });
  }

  try {
    const doc = await documentBlob(id, slot);
    if (!doc) return new NextResponse(null, { status: 404 });

    const response = NextResponse.redirect(
      await viewUrl(doc.path, CONTENT_TYPES[doc.kind]),
      302,
    );
    // The link expires: never let the browser reuse this redirect.
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    console.error(`View ${id}/${slot} failed: ${storageError(error)}`);
    return new NextResponse(null, { status: 502 });
  }
}
