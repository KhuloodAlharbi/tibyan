import { useLocale } from "next-intl";
import type { CSSProperties, ElementType, ReactNode } from "react";

import { KASHIDA, marksForSentence, SWASH_WORD } from "@/config/typography";
import { cn } from "@/lib/utils";

// Arabic display headings: kashida, swash and phrase marks.
//
// Kashida follows Thmanyah's guide: one per word, length 1 or 2. Tatweel is
// added only when rendering, so messages/ar.json stays clean. Screen readers
// and copy-paste get the clean text.
//
// Which words get one is set in config/typography.ts (KASHIDA), for every
// headline at once. Use only for big headlines: hero, section and page titles.
// No effect in English.

const TATWEEL = "ـ";
/** Letters that never join the next letter, so no kashida after them. */
const NON_JOINING = new Set([
  "ا",
  "أ",
  "إ",
  "آ",
  "ٱ",
  "د",
  "ذ",
  "ر",
  "ز",
  "و",
  "ؤ",
  "ة",
  "ى",
  "ء",
]);
const isArabicLetter = (ch: string) => /[ؠ-يٱ-ۓ]/.test(ch);
/** Harakat and similar marks belong to the letter before them. */
const isMark = (ch: string) => /[ً-ٰٟ]/.test(ch);

export interface KashidaSpec {
  /** Kashida goes after this letter (1 = first letter). */
  at: number;
  /** 1 or 2 (clamped). */
  length?: number;
}

/**
 * Adds one kashida after letter `at`. Returns the word unchanged (and warns
 * in development) if the spot breaks the rules: last letter, or a letter
 * that doesn't join forward (ا د ذ ر ز و ة ى ...).
 */
export function applyKashida(word: string, { at, length = 1 }: KashidaSpec) {
  const clean = word.replaceAll(TATWEEL, "");
  const n = Math.min(2, Math.max(1, Math.round(length)));

  // Positions of the letters, skipping marks.
  const letters: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    if (!isMark(clean[i])) letters.push(i);
  }

  const reject = (reason: string) => {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        `[Kashida] "${clean}" at ${at}: ${reason}. Rendered without kashida.`,
      );
    }
    return clean;
  };

  if (/\s/.test(clean)) return reject("text must be a single word");
  if (at < 1 || at > letters.length) return reject("position outside the word");
  if (at === letters.length) return reject("never at the end of a word");

  const index = letters[at - 1];
  const letter = clean[index];
  const next = clean[letters[at]];
  if (!isArabicLetter(letter) || !isArabicLetter(next)) {
    return reject("only between two Arabic letters");
  }
  if (NON_JOINING.has(letter)) {
    return reject(`"${letter}" does not join the next letter`);
  }

  // Insert after the letter and its marks.
  let insertAt = index + 1;
  while (insertAt < clean.length && isMark(clean[insertAt])) insertAt++;
  return clean.slice(0, insertAt) + TATWEEL.repeat(n) + clean.slice(insertAt);
}

/** Adds the kashida set in KASHIDA to each word that has one. */
function decorate(text: string) {
  return text.replace(/[\u0621-\u0652]+/g, (word) => {
    const spec = Object.hasOwn(KASHIDA, word) ? KASHIDA[word] : undefined;
    return spec ? applyKashida(word, spec) : word;
  });
}

/** Screen size from which the heading is 32px+. Smaller sizes render plain. */
export type DecorateFrom = "always" | "sm" | "lg";

const SHOW = {
  always: { decorated: "", plain: "hidden" },
  sm: { decorated: "hidden sm:inline", plain: "sm:hidden" },
  lg: { decorated: "hidden lg:inline", plain: "lg:hidden" },
} as const;

/** Swash letter forms (ss01). */
const SWASH = "[font-feature-settings:'ss01'_1]";

/** Highlight or underline on a phrase inside a heading. */
export interface HeadingMark {
  /** Exact phrase from the text. */
  phrase: string;
  className?: string;
  /** Inline so the mark shows even with a cached stylesheet. */
  style?: CSSProperties;
}

/** Wraps the first occurrence of each phrase. */
function withMarks(text: string, marks: HeadingMark[] | undefined): ReactNode {
  if (!marks?.length) return text;
  const parts: ReactNode[] = [];
  const pending = [...marks];
  let rest = text;
  let key = 0;
  while (rest) {
    let best: { index: number; mark: HeadingMark } | null = null;
    for (const mark of pending) {
      const index = rest.indexOf(mark.phrase);
      if (index !== -1 && (!best || index < best.index)) best = { index, mark };
    }
    if (!best) {
      parts.push(rest);
      break;
    }
    if (best.index > 0) parts.push(rest.slice(0, best.index));
    parts.push(
      <span key={key++} className={best.mark.className} style={best.mark.style}>
        {best.mark.phrase}
      </span>,
    );
    rest = rest.slice(best.index + best.mark.phrase.length);
    pending.splice(pending.indexOf(best.mark), 1);
  }
  return parts;
}

/**
 * A headline's words, for use inside any heading: kashida in Arabic, plus
 * the marks set for this exact sentence. The text comes in without tatweel.
 */
export function DisplayText({
  text,
  decorateFrom = "always",
}: {
  text: string;
  /** Screen size from which kashida and swash show */
  decorateFrom?: DecorateFrom;
}) {
  const locale = useLocale();
  const marks = marksForSentence(text);
  const plain = withMarks(text, marks);
  const decorated = locale === "ar" ? decorate(text) : text;
  if (decorated === text) return <>{plain}</>;

  const show = SHOW[decorateFrom];
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden className={cn("select-none", show.decorated)}>
        {withMarks(decorated, [
          ...(marks ?? []).map((mark) => ({
            ...mark,
            phrase: decorate(mark.phrase),
          })),
          { phrase: decorate(SWASH_WORD), className: SWASH },
        ])}
      </span>
      {show.plain && (
        <span aria-hidden className={show.plain}>
          {plain}
        </span>
      )}
    </>
  );
}

/** Headline in Serif Text Bold (Arabic), with its kashida and marks. */
export function DisplayHeading({
  as: Tag = "h2",
  text,
  decorateFrom,
  className,
}: {
  as?: ElementType;
  text: string;
  decorateFrom?: DecorateFrom;
  className?: string;
}) {
  return (
    <Tag className={cn("tb-headline", className)}>
      <DisplayText text={text} decorateFrom={decorateFrom} />
    </Tag>
  );
}
