import type { CSSProperties } from "react";

import type {
  HeadingMark,
  KashidaSpec,
} from "@/components/typography/arabic-display";

// Turmeric highlight. Text turns navy on it: white on yellow is hard to read.
const HIGHLIGHT: CSSProperties = {
  backgroundColor: "var(--tb-turmeric, #e8a317)",
  color: "var(--tb-navy, #0f2a47)",
  borderRadius: "0.15em",
  paddingInline: "0.12em",
  // Reaches below the line so the dots under ي are covered.
  paddingBlockEnd: "0.28em",
  boxDecorationBreak: "clone",
  WebkitBoxDecorationBreak: "clone",
};

// Red underline that runs straight under ح ي ة instead of breaking around them.
const RED_UNDERLINE: CSSProperties = {
  textDecorationLine: "underline",
  textDecorationColor: "var(--tb-noncompliant, #e05d5d)",
  textDecorationThickness: "0.08em",
  textUnderlineOffset: "0.3em",
  textDecorationSkipInk: "none",
};

/** Ignores punctuation and extra spaces when comparing sentences. */
export const normalizeSentence = (text: string) =>
  text
    .replace(/[،.؛:!؟,]/g, "")
    .replace(/\s+/g, " ")
    .trim();

// Marks apply only when a heading is this exact sentence, never to the same
// words elsewhere. Today: the landing hero and the auth panel headline.
export const sentenceMarks: { sentence: string; marks: HeadingMark[] }[] = [
  {
    sentence: "الذكاء الاصطناعي يفحص الطلب، والقرار لصاحب الصلاحية.",
    marks: [
      {
        phrase: "الذكاء الاصطناعي",
        style: HIGHLIGHT,
      },
      {
        phrase: "الصلاحية",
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

// One decorated word per headline. The text itself lives in messages/ar.json.
export const arabicDisplay: Record<
  "heroTitle" | "authHeadline",
  { kashida?: KashidaSpec & { word: string }; swash?: boolean }
> = {
  // Kashida after ح in يفحص.
  heroTitle: { kashida: { word: "يفحص", at: 3, length: 2 }, swash: true },
  authHeadline: { kashida: { word: "يفحص", at: 3, length: 2 }, swash: true },
};
