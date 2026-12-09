import type { CSSProperties } from "react";

import type {
  HeadingMark,
  KashidaSpec,
} from "@/components/typography/arabic-display";

// Marker stroke in brand teal (the sign-in button's turquoise): a slim band
// across the lower part of the letters, with round ends.
const TEAL = "var(--tb-teal, #2ec4b6)";
const BAND = "0.45em"; // band thickness
const LIFT = "0.2em"; // gap between the span's bottom edge and the band
// A circle the height of the band, used as each rounded end.
const CAP = `radial-gradient(closest-side, ${TEAL} 94%, transparent)`;

const HIGHLIGHT: CSSProperties = {
  // Layers: start cap, end cap, flat strip between them.
  backgroundImage: `${CAP}, ${CAP}, linear-gradient(${TEAL}, ${TEAL})`,
  backgroundSize: `${BAND} ${BAND}, ${BAND} ${BAND}, calc(100% - ${BAND}) ${BAND}`,
  backgroundPosition: `left bottom ${LIFT}, right bottom ${LIFT}, center bottom ${LIFT}`,
  backgroundRepeat: "no-repeat",
  // Room for the rounded ends past the first and last letter.
  paddingInline: "0.2em",
  // Each wrapped line gets its own stroke with rounded ends.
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
const normalizeSentence = (text: string) =>
  text
    .replace(/[،.؛:!؟,]/g, "")
    .replace(/\s+/g, " ")
    .trim();

// Marks apply only when a heading is this exact sentence, never to the same
// words elsewhere. Today: the landing hero and the auth panel headline.
const sentenceMarks: { sentence: string; marks: HeadingMark[] }[] = [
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
