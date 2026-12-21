// The text the Databricks pipeline (OCR) already took from a submitted
// document. Read only: the pipeline owns these files.

import "server-only";

import { createHash } from "node:crypto";

import {
  readExtractedPagesAt,
  readExtractedPagesWithPath,
} from "@backend/azure/storage";
import { toPlainText } from "@backend/qa/plain-text";
import { z } from "zod";

import { clean, findWords } from "./page-text";

/** [left, top, right, bottom], each from 0 to 1 of the page */
export type Box = [number, number, number, number];

/** One paragraph, heading or table, and where it is on the page */
export interface Block {
  text: string;
  box: Box;
}

export interface ExtractedPage {
  page: number;
  text: string;
  blocks: Block[];
  /** The pipeline flagged this document for a person to check */
  needsReview?: boolean;
}

const rowSchema = z.object({
  page_number: z.number().int().min(1),
  body_text: z.string(),
  // needs_review is read, and reported as a limitation. Quarantined is not.
  quality_status: z.enum(["passed", "needs_review"]),
  dimensions: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
  }),
  blocks: z.array(
    z.object({
      content: z.string(),
      top_left_x: z.number(),
      top_left_y: z.number(),
      bottom_right_x: z.number(),
      bottom_right_y: z.number(),
    }),
  ),
  body_block_indices: z.array(z.number().int().min(0)),
});

/** Null if the pipeline hasn't processed exactly this file. */
export async function extractedPagesWithPath(
  requestId: string,
  file: Buffer,
): Promise<{
  path: string;
  pages: ExtractedPage[];
} | null> {
  const sha256 = createHash("sha256")
    .update(file)
    .digest("hex");

  const result = await readExtractedPagesWithPath(
    requestId,
    sha256,
  );

  if (!result) return null;

  return {
    path: result.path,
    pages: parsePages(result.jsonl),
  };
}

/** The pages at exactly this path, not whichever run is newest. */
export async function extractedPagesAt(requestId: string, path: string) {
  return { path, pages: parsePages(await readExtractedPagesAt(requestId, path)) };
}

export async function extractedPages(
  requestId: string,
  file: Buffer,
): Promise<ExtractedPage[] | null> {
  const result = await extractedPagesWithPath(
    requestId,
    file,
  );

  return result?.pages ?? null;
}

/** Throws if a page is malformed or didn't pass the pipeline's checks. */
function parsePages(jsonl: string): ExtractedPage[] {
  return jsonl
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const row = rowSchema.parse(JSON.parse(line));
      const { width, height } = row.dimensions;
      const share = (value: number, of: number) =>
        Math.min(1, Math.max(0, value / of));
      return {
        page: row.page_number,
        ...(row.quality_status === "needs_review" && { needsReview: true }),
        text: toPlainText(row.body_text),
        blocks: row.body_block_indices.flatMap((index): Block[] => {
          const block = row.blocks[index];
          if (!block) return [];
          return [
            {
              text: toPlainText(block.content),
              box: [
                share(block.top_left_x, width),
                share(block.top_left_y, height),
                share(block.bottom_right_x, width),
                share(block.bottom_right_y, height),
              ],
            },
          ];
        }),
      };
    })
    .sort((a, b) => a.page - b.page);
}

/** The paragraphs these words are in. */
export function boxesOf(words: string, blocks: Block[]): Box[] {
  const needle = clean(words);
  const texts = blocks.map(({ text }) => clean(text));
  const start = findWords(texts.join(""), needle);
  if (!needle || start < 0) return [];
  let from = 0;
  return blocks.flatMap(({ box }, i) => {
    const to = from + texts[i].length;
    const inside = from < start + needle.length && to > start;
    from = to;
    return inside ? [box] : [];
  });
}
