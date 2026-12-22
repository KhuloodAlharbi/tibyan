// Finds a statement in a page despite differences that do not change its
// meaning: diacritics, tatweel, hamza and alef forms, ى/ي, ة/ه, Arabic-Indic
// digits, punctuation and spacing. Used only to locate the span: the span
// returned is always the page's own text, so citations stay exact quotes.

const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/u;

function foldChar(char: string): string | null {
  if (DIACRITICS.test(char)) return null;
  if (/[\u0623\u0625\u0622\u0671]/u.test(char)) return "\u0627";
  if (char === "\u0649") return "\u064A";
  if (char === "\u0629") return "\u0647";
  const code = char.charCodeAt(0);
  if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
  if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
  if (/[\s\p{P}\p{S}]/u.test(char)) return " ";
  return char.toLowerCase();
}

/** The folded text and, for each of its characters, where it came from. */
export function foldArabic(text: string): { text: string; index: number[] } {
  const chars: string[] = [];
  const index: number[] = [];
  let space = true;
  for (let i = 0; i < text.length; i++) {
    for (const part of text[i].normalize("NFKC")) {
      const folded = foldChar(part);
      if (folded === null) continue;
      if (folded === " ") {
        if (space) continue;
        space = true;
      } else {
        space = false;
      }
      chars.push(folded);
      index.push(i);
    }
  }
  if (chars.at(-1) === " ") {
    chars.pop();
    index.pop();
  }
  return { text: chars.join(""), index };
}

/**
 * The exact text of the page that says `quote`, or null. Matches whole words
 * only, so a short quote is not found inside a longer word.
 */
export function findSpan(page: string, quote: string): string | null {
  const needle = foldArabic(quote).text;
  if (!needle) return null;
  const haystack = foldArabic(page);
  let from = 0;
  while (from <= haystack.text.length) {
    const start = haystack.text.indexOf(needle, from);
    if (start < 0) return null;
    const end = start + needle.length;
    // و and ف attach to the next word: "ويجوز" still says "يجوز".
    const before = start === 0 || haystack.text[start - 1] === " "
      || (/[وف]/u.test(haystack.text[start - 1]) && (start === 1 || haystack.text[start - 2] === " "));
    const after = end === haystack.text.length || haystack.text[end] === " ";
    if (before && after) return page.slice(haystack.index[start], haystack.index[end - 1] + 1);
    from = start + 1;
  }
  return null;
}
