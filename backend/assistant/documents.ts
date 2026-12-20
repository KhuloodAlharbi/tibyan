// The text of the documents a question is about: the ones picked from the
// request, and the file attached by hand. The pipeline's text is used when it
// has processed the file. Otherwise only PDFs that contain text can be read: a
// scan or a picture has none.

import "server-only";

import { readBlob, storageError } from "@backend/azure/storage";
import { documentBlob } from "@backend/requests/store";

import { type Block, type ExtractedPage, extractedPages } from "./extracted";
import { pageText } from "./page-text";

export interface DocumentText {
  /** "REQ-035/contract", or null for the attached file */
  ref: string | null;
  /** Null: the file has no text, or couldn't be opened */
  problem: "no-text" | "failed" | null;
  /** Only the pages with text that fit; `page` starts at 1 */
  pages: { page: number; text: string; blocks?: Block[] }[];
  /** Some of the text was left out because it is too long */
  cut: boolean;
}

/** Letters sent to the model for one question, shared by the documents */
const MAX_LETTERS = 240_000;

export async function readDocuments(
  refs: string[],
  file: File | null,
): Promise<DocumentText[]> {
  const count = refs.length + (file ? 1 : 0);
  if (count === 0) return [];
  const limit = Math.floor(MAX_LETTERS / count);

  return Promise.all([
    ...refs.map((ref) =>
      read(ref, limit, async () => {
        const [id, slot] = ref.split("/");
        const doc = await documentBlob(id, slot);
        if (!doc) throw new Error("not found");
        const bytes = await readBlob(doc.path);
        const extracted = await extractedPages(id, bytes).catch((error) => {
          console.error(
            `[assistant] can't use the extracted text of ${ref}:`,
            storageError(error),
          );
          return null;
        });
        return extracted?.some(({ text }) => text)
          ? extracted
          : doc.kind === "pdf"
            ? bytes
            : null;
      }),
    ),
    ...(file
      ? [
          read(null, limit, async () =>
            file.type === "application/pdf" ? file.arrayBuffer() : null,
          ),
        ]
      : []),
  ]);
}

async function read(
  ref: string | null,
  limit: number,
  /** The pipeline's pages, the PDF's bytes, or null for a picture */
  open: () => Promise<ExtractedPage[] | Buffer | ArrayBuffer | null>,
): Promise<DocumentText> {
  try {
    const source = await open();
    const { pages, cut } = !source
      ? { pages: [], cut: false }
      : await fit(
          Array.isArray(source) ? source : pdfPages(new Uint8Array(source)),
          limit,
        );
    return { ref, problem: pages.length ? null : "no-text", pages, cut };
  } catch (error) {
    // Codes only: messages can hold a link or the document's words.
    console.error(
      `[assistant] can't read ${ref ?? "file"}:`,
      storageError(error),
    );
    return { ref, problem: "failed", pages: [], cut: false };
  }
}

/** The pages with text, up to `limit` letters. */
async function fit(
  source: Iterable<ExtractedPage> | AsyncIterable<ExtractedPage>,
  limit: number,
) {
  const pages: DocumentText["pages"] = [];
  let left = limit;
  for await (const page of source) {
    if (!page.text) continue;
    if (left <= 0) return { pages, cut: true };
    pages.push({ ...page, text: page.text.slice(0, left) });
    left -= page.text.length;
  }
  return { pages, cut: left < 0 };
}

async function* pdfPages(data: Uint8Array): AsyncGenerator<ExtractedPage> {
  // pdf.js looks for its worker here first. Loading it ourselves means the
  // build includes it.
  const g = globalThis as { pdfjsWorker?: unknown };
  // @ts-expect-error: this file has no types.
  g.pdfjsWorker ??= await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data, verbosity: 0 });
  try {
    const pdf = await task.promise;
    for (let page = 1; page <= pdf.numPages; page++) {
      const { items } = await (await pdf.getPage(page)).getTextContent();
      yield { page, text: pageText(items), blocks: [] };
    }
  } finally {
    await task.destroy();
  }
}
