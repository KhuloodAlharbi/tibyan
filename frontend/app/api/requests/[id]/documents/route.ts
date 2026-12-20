// Which documents a submitted request has. Used by Ask TIBYAN.

import { storageError } from "@backend/azure/storage";
import { listDocuments } from "@backend/requests/store";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^REQ-\d{1,9}$/.test(id)) return new Response(null, { status: 404 });

  try {
    return Response.json(await listDocuments(id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(`List ${id} failed: ${storageError(error)}`);
    return new Response(null, { status: 502 });
  }
}
