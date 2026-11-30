import { useLocale } from "next-intl";
import type { CSSProperties, ElementType, ReactNode } from "react";

import { marksForSentence } from "@/config/typography";
import { cn } from "@/lib/utils";

/*
 * Arabic display typography for Thmanyah (Sans and Serif Text both support it).
 *
 * Kashida: U+0640 (tatweel) after a letter renders a slanted kashida stroke.
 * Thmanyah's guide: at most ONE kashida per word, never the maximum length.
 * Here: length is clamped to 1 or 2, and only one word per heading is ever
 * decorated.
 *
 * The tatweel is inserted only in the rendered output. Strings in
 * messages/ar.json stay clean, so search, copy-paste and translation are
 * unaffected. Screen readers get the clean text; the decorated copy is
 * aria-hidden and not selectable, so copying the heading copies clean text.
 *
 * Use sparingly: hero headline, auth panel headline, section titles only.
 * Never in body text, forms, tables, buttons, or anything under 32px.
 * English (or any non-Arabic locale): no effect.
 */

const TATWEEL = "ـ";
/** Arabic letters that do not join to the following letter. */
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
/** Harakat, shadda, sukun, superscript alef: they belong to the letter before. */
const isMark = (ch: string) => /[ً-ٰٟ]/.test(ch);

export interface KashidaSpec {
  /** 1-based letter position in the word; the kashida goes after this letter. */
  at: number;
  /** 1 or 2 tatweel characters (clamped). */
  length?: number;
}

/**
 * Returns `word` with a kashida after letter `at`, or the word unchanged if
 * the rules do not allow it there (with a warning in development).
 * Rules: the letter must join forward (not ا د ذ ر ز و ة ى ...), must not be
 * the last letter of the word, and the word gets at most one kashida.
 */
export function applyKashida(word: string, { at, length = 1 }: KashidaSpec) {
  const clean = word.replaceAll(TATWEEL, "");
  const n = Math.min(2, Math.max(1, Math.round(length)));

  // Index of each base letter (marks are skipped when counting).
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

  // Insert after the letter and any marks attached to it.
  let insertAt = index + 1;
  while (insertAt < clean.length && isMark(clean[insertAt])) insertAt++;
  return clean.slice(0, insertAt) + TATWEEL.repeat(n) + clean.slice(insertAt);
}

/** Screen readers and copy get `clean`; sighted users see `decorated`. */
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

/**
 * Where decoration is allowed. Below the breakpoint the heading is under
 * 32px, so it renders plain.
 *  - "always": heading is 32px+ at every size
 *  - "sm" / "lg": heading reaches 32px+ from that breakpoint
 */
export type DecorateFrom = "always" | "sm" | "lg";

const SHOW = {
  always: { decorated: "", plain: "hidden" },
  sm: { decorated: "hidden sm:inline", plain: "sm:hidden" },
  lg: { decorated: "hidden lg:inline", plain: "lg:hidden" },
} as const;

/** Swash forms (ss01) for the one decorated word only. */
const SWASH = "[font-feature-settings:'ss01'_1]";

/** Emphasis on a phrase inside a heading (highlight, underline...). */
export interface HeadingMark {
  /** Exact phrase as it appears in the clean text. */
  phrase: string;
  className?: string;
  /** Inline style, so the mark never depends on a stylesheet being fresh. */
  style?: CSSProperties;
}

/**
 * Wraps the FIRST occurrence of each mark's phrase in a span (later
 * repeats stay plain); unmatched phrases are ignored.
 */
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
  /** Clean text from messages (no tatweel). */
  text: string;
  /**
   * The ONE decorated word: where its kashida goes. Swash (if on) is applied
   * to this same word only, never to the rest of the heading.
   */
  kashida?: KashidaSpec & { word: string };
  /** Swash letter forms (ss01) on the decorated word. Arabic only. */
  swash?: boolean;
  /**
   * Phrase emphasis (e.g. highlight, underline). Must not overlap the kashida
   * word. Defaults to the marks registered for this exact sentence in
   * config/typography.ts (sentenceMarks), so the same words inside other
   * sentences are never marked.
   */
  marks?: HeadingMark[];
  /** Breakpoint from which the heading is 32px or larger. */
  decorateFrom?: DecorateFrom;
  className?: string;
  style?: CSSProperties;
  id?: string;
}

/**
 * Display heading: Serif Text Bold in Arabic (via .tb-headline), with at most
 * one decorated word (kashida and/or swash) and optional phrase marks.
 * Kashida/swash are Arabic only; marks apply to whatever text is passed.
 */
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
