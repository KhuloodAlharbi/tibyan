import { useLocale } from "next-intl";
import type { CSSProperties, ElementType, ReactNode } from "react";

import { marksForSentence } from "@/config/typography";
import { cn } from "@/lib/utils";

// Arabic display headings: kashida, swash and phrase marks.
//
// Kashida follows Thmanyah's guide: one per word, length 1 or 2. Tatweel is
// added only when rendering, so messages/ar.json stays clean. Screen readers
// and copy-paste get the clean text.
//
// Use only for big headlines (32px+): hero, auth panel, section titles.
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

/** Screen readers get `clean`; everyone else sees `decorated`. */
function Decorated({ clean, decorated }: { clean: string; decorated: string }) {
  if (clean === decorated) return <>{clean}</>;
  return (
    <>
      <span className="sr-only">{clean}</span>
      <span aria-hidden className="select-none">
        {decorated}
      </span>
    </>
  );
}

/** One decorated word. `<Kashida text="ثمانية" at={5} length={2} />` */
export function Kashida({
  text,
  at,
  length = 1,
}: { text: string } & KashidaSpec) {
  const locale = useLocale();
  if (locale !== "ar") return <>{text}</>;
  return (
    <Decorated clean={text} decorated={applyKashida(text, { at, length })} />
  );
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

export interface DisplayHeadingProps {
  as?: ElementType;
  /** Text from messages, without tatweel. */
  text: string;
  /** The one decorated word and where its kashida goes. */
  kashida?: KashidaSpec & { word: string };
  /** Swash on the decorated word only. */
  swash?: boolean;
  /** Defaults to the marks set for this exact sentence in config/typography.ts. */
  marks?: HeadingMark[];
  /** Screen size from which kashida and swash show. */
  decorateFrom?: DecorateFrom;
  className?: string;
  style?: CSSProperties;
  id?: string;
}

/** Headline in Serif Text Bold (Arabic), with optional kashida, swash and marks. */
export function DisplayHeading({
  as: Tag = "h2",
  text,
  kashida,
  swash = false,
  marks,
  decorateFrom = "always",
  className,
  style,
  id,
}: DisplayHeadingProps) {
  const locale = useLocale();
  marks ??= marksForSentence(text);
  let content: ReactNode = withMarks(text, marks);

  if (locale === "ar" && kashida) {
    const words = text.split(/(\s+)/); // keep spaces
    const target = words.findIndex(
      (w) => w.replace(/[،.؛:!؟]+$/, "") === kashida.word,
    );
    if (target === -1) {
      if (process.env.NODE_ENV !== "production") {
        console.warn(
          `[DisplayHeading] word "${kashida.word}" not found in "${text}".`,
        );
      }
    } else {
      const punct = words[target].slice(kashida.word.length);
      const word = applyKashida(kashida.word, kashida);
      if (word !== kashida.word || swash) {
        const show = SHOW[decorateFrom];
        content = (
          <>
            <span className="sr-only">{text}</span>
            <span aria-hidden className={cn("select-none", show.decorated)}>
              {withMarks(words.slice(0, target).join(""), marks)}
              <span className={cn(swash && SWASH)}>{word}</span>
              {withMarks(punct + words.slice(target + 1).join(""), marks)}
            </span>
            {show.plain && (
              <span aria-hidden className={show.plain}>
                {withMarks(text, marks)}
              </span>
            )}
          </>
        );
      }
    }
  }

  return (
    <Tag id={id} style={style} className={cn("tb-headline", className)}>
      {content}
    </Tag>
  );
}
