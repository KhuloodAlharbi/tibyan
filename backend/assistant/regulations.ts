import "server-only";

import { query } from "@backend/db";

import type { RegulationOption } from "./types";

/**
 * The regulations the assistant can search (current and indexable only, as
 * in the retrieval notebook). Empty if the table can't be read: the page
 * then offers "all regulations" only.
 */
export async function listRegulations(): Promise<RegulationOption[]> {
  try {
    return await query<{ id: string; title: string }>(
      `SELECT regulation_id AS id,
              coalesce(max(regulation_title_ar), regulation_id) AS title
       FROM rag.regulation_chunks
       WHERE version_status = 'current' AND metadata ->> 'indexable' = 'true'
       GROUP BY regulation_id
       ORDER BY title`,
    );
  } catch (error) {
    console.error(
      "[assistant] can't list regulations:",
      error instanceof Error ? error.name : "unknown",
    );
    return [];
  }
}
