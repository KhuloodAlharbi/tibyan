// Reads the words of a PDF page (pdf.js). Shared by the server, which sends
// them to the model, and the page, which finds the model's quotes again.
import type { PDFPageProxy } from "pdfjs-dist";

type Items = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>["items"];

/** Spaces, quote marks, dashes, diacritics and letter variants differ. */
export const clean = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(
      /[\s"'`‘’“”«»\-\u2010-\u2015\u0300-\u036f\u0640\u064b-\u065f\u0670]/g,
      "",
    )
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ىی]/g, "ي")
    .replace(/ک/g, "ك")
    .replace(/[ھہ]/g, "ه");

/**
 * Where cleaned words start in a cleaned page, or -1. Some PDFs give the
 * joined "لا" as "ال", so a second look treats both as the same.
 */
export function findWords(page: string, words: string) {
  const exact = page.indexOf(words);
  if (exact >= 0) return exact;
  const joined = (text: string) => text.replace(/ال/g, "لا");
  return joined(page).indexOf(joined(words));
}

/**
 * Many PDFs store Arabic letter by letter from the left edge of the line.
 * This puts each line back in reading order, right to left, keeping numbers
 * and Latin words as they are.
 */
export function rightToLeft(items: Items): number[][] {
  const lines: number[][] = [];
  let baseline = 0;
  items.forEach((item, index) => {
    if (!("str" in item) || !item.str) return;
    const y = item.transform[5];
    const height = item.height || Math.abs(item.transform[3]);
    if (lines.length === 0 || Math.abs(y - baseline) > height / 2) {
      lines.push([]);
      baseline = y;
    }
    lines[lines.length - 1].push(index);
  });

  const left = (index: number) => {
    const item = items[index];
    return "str" in item ? item.transform[4] : 0;
  };
  const isLatin = (index: number) => {
    const item = items[index];
    return "str" in item && item.dir !== "rtl" && item.str.trim() !== "";
  };
  return lines.map((line) => {
    const ordered: number[] = [];
    let latin: number[] = [];
    for (const index of line.sort((a, b) => left(b) - left(a))) {
      if (isLatin(index)) {
        latin.unshift(index);
      } else {
        ordered.push(...latin, index);
        latin = [];
      }
    }
    return [...ordered, ...latin];
  });
}

/** The page's words in reading order, or "" for a scan. */
export function pageText(items: Items): string {
  const words = items.filter(
    (item) => "str" in item && item.str.trim() !== "",
  ) as { str: string; dir: string }[];
  const arabic = words.filter((item) => item.dir === "rtl");
  const letterByLetter =
    arabic.length > words.length / 4 &&
    arabic.filter((item) => [...item.str.trim()].length <= 2).length >
      arabic.length * 0.8;

  const text = letterByLetter
    ? rightToLeft(items)
        .map((line) =>
          line
            .map((index) => {
              const item = items[index];
              return "str" in item ? item.str : "";
            })
            .join(""),
        )
        .join("\n")
    : items
        .map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : "") : "",
        )
        .join("");
  // NFKC turns Arabic presentation forms back into normal letters.
  return text
    .normalize("NFKC")
    .replace(/[ \t]+/g, " ")
    .trim();
}
