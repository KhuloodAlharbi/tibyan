import type { PDFPageProxy } from "pdfjs-dist";

/** [left, top, right, bottom], each from 0 to 1 of the page */
export type Box = [number, number, number, number];

/** Spaces, diacritics, tatweel and letter variants differ between sources. */
const clean = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\u0300-\u036f\u0640\u064b-\u065f\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ىی]/g, "ي")
    .replace(/ک/g, "ك")
    .replace(/[ھہ]/g, "ه");

type Content = Awaited<ReturnType<PDFPageProxy["getTextContent"]>>;

/**
 * Many PDFs store Arabic letter by letter from the left edge of the line.
 * This puts each line back in reading order, right to left, keeping numbers
 * and Latin words as they are.
 */
function rightToLeft(items: Content["items"]): number[] {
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
  return lines.flatMap((line) => {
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

/** Where each letter of the match came from, reading items in this order. */
function search(items: Content["items"], order: number[], needle: string) {
  // The page as one string, remembering where each letter came from.
  let haystack = "";
  const origin: { item: number; from: number; to: number }[] = [];
  for (const index of order) {
    const item = items[index];
    if (!("str" in item)) continue;
    const letters = [...item.str];
    letters.forEach((letter, i) => {
      for (const char of clean(letter)) {
        haystack += char;
        origin.push({
          item: index,
          from: i / letters.length,
          to: (i + 1) / letters.length,
        });
      }
    });
  }

  const start = haystack.indexOf(needle);
  return start < 0 ? null : origin.slice(start, start + needle.length);
}

/** Finds words on a PDF page. Empty if the page doesn't contain them. */
export async function findText(
  page: PDFPageProxy,
  wanted: string,
): Promise<Box[]> {
  const needle = clean(wanted);
  if (!needle) return [];
  const { items } = await page.getTextContent();
  const view = page.getViewport({ scale: 1 });
  const match =
    search(items, [...items.keys()], needle) ??
    search(items, rightToLeft(items), needle);
  if (!match) return [];

  // One box per run of text, covering only the matched part of it.
  const runs = new Map<number, { from: number; to: number }>();
  for (const { item, from, to } of match) {
    const run = runs.get(item);
    runs.set(item, {
      from: Math.min(run?.from ?? 1, from),
      to: Math.max(run?.to ?? 0, to),
    });
  }

  const boxes = [...runs].flatMap(([index, { from, to }]): Box[] => {
    const item = items[index];
    if (!("str" in item) || item.width === 0) return [];
    const [left, baseline] = [item.transform[4], item.transform[5]];
    const height = item.height || Math.abs(item.transform[3]);
    const [a, b] = item.dir === "rtl" ? [1 - to, 1 - from] : [from, to];
    const [x1, y1] = view.convertToViewportPoint(
      left + item.width * a,
      baseline - height * 0.25,
    );
    const [x2, y2] = view.convertToViewportPoint(
      left + item.width * b,
      baseline + height,
    );
    return [
      [
        Math.min(x1, x2) / view.width,
        Math.min(y1, y2) / view.height,
        Math.max(x1, x2) / view.width,
        Math.max(y1, y2) / view.height,
      ],
    ];
  });

  // Letters stored one by one become a single mark per line.
  return boxes.reduce<Box[]>((marks, box) => {
    const last = marks.at(-1);
    const height = box[3] - box[1];
    if (last && Math.abs(last[3] - box[3]) < height / 2) {
      marks[marks.length - 1] = [
        Math.min(last[0], box[0]),
        Math.min(last[1], box[1]),
        Math.max(last[2], box[2]),
        Math.max(last[3], box[3]),
      ];
    } else {
      marks.push(box);
    }
    return marks;
  }, []);
}
