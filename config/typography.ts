import type { CSSProperties } from "react";

import type {
  HeadingMark,
  KashidaSpec,
} from "@/components/typography/arabic-display";

/**
 * Turmeric highlighter behind a phrase. Navy text on it for contrast
 * (navy on turmeric ~7:1; white on turmeric would be ~2:1).
 */
const HIGHLIGHT: CSSProperties = {
  backgroundColor: "var(--tb-turmeric, #e8a317)",
  color: "var(--tb-navy, #0f2a47)",
  borderRadius: "0.15em",
  paddingInline: "0.12em",
  // Extend below the baseline so the dots under ي are inside the highlight.
  paddingBlockEnd: "0.28em",
  boxDecorationBreak: "clone",
  WebkitBoxDecorationBreak: "clone",
};

/** Red line under a phrase; Arabic descenders (ح ي ة) cross it unbroken. */
const RED_UNDERLINE: CSSProperties = {
  textDecorationLine: "underline",
  textDecorationColor: "var(--tb-noncompliant, #e05d5d)",
  textDecorationThickness: "0.08em",
  textUnderlineOffset: "0.3em",
  textDecorationSkipInk: "none",
};

/** Compare sentences ignoring punctuation (، . ؛ ...) and extra spaces. */
export const normalizeSentence = (text: string) =>
  text
    .replace(/[،.؛:!؟,]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Marks that apply ONLY when a heading's whole text is exactly this
 * sentence (not to the same words inside other sentences). Used today by the
 * landing hero and the auth panel headline.
 */
export const sentenceMarks: { sentence: string; marks: HeadingMark[] }[] = [
  {
    sentence: "الذكاء الاصطناعي يفحص الطلب، والقرار لصاحب الصلاحية.",
    marks: [
      // Turmeric highlight on الذكاء الاصطناعي
      {
        phrase: "الذكاء الاصطناعي",
        className: "tb-mark-highlight",
        style: HIGHLIGHT,
      },
      // Red line under الصلاحية
      {
        phrase: "الصلاحية",
        className: "tb-mark-underline",
        style: RED_UNDERLINE,
      },
    ],
  },
];

export function marksForSentence(text: string): HeadingMark[] | undefined {
  const key = normalizeSentence(text);
  return sentenceMarks.find((s) => normalizeSentence(s.sentence) === key)
    ?.marks;
}

/**
 * Arabic display decoration (presentation only; the text stays in
 * messages/ar.json, clean, without tatweel).
 * ONE decorated word per headline; only hero, auth panel and section titles.
 */
export const arabicDisplay: Record<
  "heroTitle" | "authHeadline",
  { kashida?: KashidaSpec & { word: string }; swash?: boolean }
> = {
  // "الذكاء الاصطناعي يفحص الطلب، والقرار لصاحب الصلاحية."
  // Kashida on يفحص after ح (letter 3), length 2.
  heroTitle: { kashida: { word: "يفحص", at: 3, length: 2 }, swash: true },
  authHeadline: { kashida: { word: "يفحص", at: 3, length: 2 }, swash: true },
};
