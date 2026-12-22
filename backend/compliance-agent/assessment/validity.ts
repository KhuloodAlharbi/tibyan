// Code, not the model, reads a licence's or registration's stated expiry date
// and compares it with the submission date. Only an unambiguous Gregorian
// date is compared; a Hijri date or an unclear one is never guessed.
// The span returned is the page's own text, so it can be cited exactly.

/** Document types whose expiry is checked: they certify a status for a period. */
export const VALIDITY_DOCUMENT_TYPES = new Set(["practice_license", "commercial_registration"]);

const LABEL = new RegExp(
  [
    "تاريخ\\s*(?:ال)?انتهاء(?:\\s*(?:ال)?صلاحي[ةه])?",
    "انتهاء\\s*(?:ال)?صلاحي[ةه]",
    "صالح[ةه]?\\s*(?:حتى|إلى|الى|لغاية)",
    "[يت]نتهي\\s*(?:في|بتاريخ)",
    "expiry\\s+date", "expiration\\s+date", "expires(?:\\s+on)?", "valid\\s+(?:until|to|through)",
  ].join("|"),
  "giu",
);

const MONTHS: Record<string, number> = {
  يناير: 1, فبراير: 2, مارس: 3, ابريل: 4, أبريل: 4, إبريل: 4, مايو: 5, يونيو: 6, يوليو: 7,
  اغسطس: 8, أغسطس: 8, سبتمبر: 9, اكتوبر: 10, أكتوبر: 10, نوفمبر: 11, ديسمبر: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8,
  september: 9, october: 10, november: 11, december: 12,
};
const MONTH_NAMES = Object.keys(MONTHS).join("|");

// How far after a label its date is looked for.
const WINDOW = 60;

const asciiDigits = (text: string) => text
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));

const iso = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
    ? date.toISOString().slice(0, 10) : null;
};

/** Hijri years are 13xx–15xx; Gregorian ones here are 19xx–21xx. */
const gregorianYear = (year: number) => year >= 1900 && year <= 2199;

type Parsed = { dates: string[]; end: number } | { hijri: true; end: number } | null;

/** The date at the start of `text`: one ISO date, two readings of d/m/y, Hijri, or none. */
function parseDate(text: string): Parsed {
  const ascii = asciiDigits(text);
  let match = /^\s*[:：\-–]?\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(ascii);
  if (match) {
    const year = Number(match[1]);
    const after = ascii.slice(match[0].length, match[0].length + 4);
    if (!gregorianYear(year) || /هـ/u.test(after)) return { hijri: true, end: match[0].length };
    const date = iso(year, Number(match[2]), Number(match[3]));
    return date ? { dates: [date], end: match[0].length } : null;
  }
  match = /^\s*[:：\-–]?\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(ascii);
  if (match) {
    const year = Number(match[3]);
    const after = ascii.slice(match[0].length, match[0].length + 4);
    if (!gregorianYear(year) || /هـ/u.test(after)) return { hijri: true, end: match[0].length };
    const [a, b] = [Number(match[1]), Number(match[2])];
    // Day first, as usual in the Kingdom; the other reading is kept only when valid.
    const dates = [iso(year, b, a), iso(year, a, b)].filter((value): value is string => value !== null);
    return dates.length ? { dates: [...new Set(dates)], end: match[0].length } : null;
  }
  match = new RegExp(`^\\s*[:：\\-–]?\\s*(\\d{1,2})\\s+(${MONTH_NAMES})\\s*[,،]?\\s*(\\d{4})`, "iu").exec(ascii);
  if (match) {
    const year = Number(match[3]);
    if (!gregorianYear(year)) return { hijri: true, end: match[0].length };
    const date = iso(year, MONTHS[match[2].toLowerCase()], Number(match[1]));
    return date ? { dates: [date], end: match[0].length } : null;
  }
  return null;
}

const DIGIT = /[0-9\u0660-\u0669\u06F0-\u06F9]/u;

/**
 * The date a label refers to, and the page's own text from the label to the
 * date (either order). In a table row the date is in another cell of the same
 * row, before or after the label (right-to-left tables put it first); the row is
 * never left, so another row's date is never taken. Elsewhere the date follows
 * the label after a short gap.
 */
function dateOfLabel(text: string, at: number, length: number): { parsed: NonNullable<Parsed>; text: string } | null {
  const lineStart = text.lastIndexOf("\n", at - 1) + 1;
  const newline = text.indexOf("\n", at);
  const lineEnd = newline < 0 ? text.length : newline;
  const line = text.slice(lineStart, lineEnd);
  if (line.trimStart().startsWith("|")) {
    // Cells of the row, by position on the page; the label's own cell is skipped.
    let cellStart = lineStart;
    for (const cell of line.split("|")) {
      const start = cellStart;
      cellStart += cell.length + 1;
      const end = start + cell.length;
      if (at >= start && at < end) continue;
      const digit = cell.search(DIGIT);
      if (digit < 0) continue;
      const parsed = parseDate(cell.slice(digit));
      if (!parsed) continue;
      const dateStart = start + digit;
      const dateEnd = dateStart + parsed.end;
      return { parsed, text: text.slice(Math.min(at, dateStart), Math.max(at + length, dateEnd)) };
    }
    return null;
  }
  const from = at + length;
  const tail = text.slice(from, from + WINDOW);
  // The date may follow after a short gap (a colon, a line break).
  const start = tail.search(DIGIT);
  if (start < 0) return null;
  const parsed = parseDate(tail.slice(start));
  return parsed ? { parsed, text: text.slice(at, from + start + parsed.end) } : null;
}

export type DocumentValidity = {
  page: number;
  /** The page's own text, from the label to the end of the date */
  text: string;
  /** Latest stated expiry, ISO; null when only a Hijri or unclear date was found */
  expiry: string | null;
  reference_date: string;
  /** True only when every reading of every stated expiry is before the reference date */
  expired_before_reference: boolean;
  hijri_only: boolean;
};

/**
 * The document's stated expiry, compared with the submission date (or the
 * assessment date when the submission date is unknown). Null when no expiry is
 * stated. Several expiry dates: the latest counts, since a renewal states a
 * later one.
 */
export function documentValidity(
  pages: { page: number; text: string }[],
  referenceDate: string,
): DocumentValidity | null {
  let best: { page: number; text: string; latest: string } | null = null;
  let hijri: { page: number; text: string } | null = null;
  for (const page of pages) {
    for (const label of page.text.matchAll(LABEL)) {
      const found = dateOfLabel(page.text, label.index ?? 0, label[0].length);
      if (!found) continue;
      const { parsed, text } = found;
      if ("hijri" in parsed) {
        hijri ??= { page: page.page, text };
        continue;
      }
      const latest = [...parsed.dates].sort().at(-1)!;
      if (!best || latest > best.latest) best = { page: page.page, text, latest };
    }
  }
  if (best) {
    return {
      page: best.page, text: best.text, expiry: best.latest, reference_date: referenceDate,
      // Both readings of an ambiguous date must be before the reference date.
      expired_before_reference: best.latest < referenceDate,
      hijri_only: false,
    };
  }
  return hijri ? {
    page: hijri.page, text: hijri.text, expiry: null, reference_date: referenceDate,
    expired_before_reference: false, hijri_only: true,
  } : null;
}
