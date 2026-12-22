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
// words elsewhere. Used by the landing hero and the auth panel headline, with
// the same two ideas marked in both languages.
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
  {
    sentence:
      "Artificial intelligence checks the request. The officer decides.",
    marks: [
      { phrase: "Artificial intelligence", style: HIGHLIGHT },
      { phrase: "The officer", style: RED_UNDERLINE },
    ],
  },
];

export function marksForSentence(text: string): HeadingMark[] | undefined {
  const key = normalizeSentence(text);
  return sentenceMarks.find((s) => normalizeSentence(s.sentence) === key)
    ?.marks;
}

// Where the kashida goes in each headline word: after letter `at`, one per
// word. Words not listed stay plain, which keeps a line readable. The text
// itself lives in messages/ar.json, without tatweel.
export const KASHIDA: Record<string, KashidaSpec> = {
  ستستخدم: { at: 5, length: 1 },
  تبيان: { at: 3, length: 2 },
  يفحص: { at: 3, length: 2 },
  الاصطناعي: { at: 6, length: 1 },
  والقرار: { at: 4, length: 1 },
  الصلاحية: { at: 6, length: 1 },
  مسار: { at: 2, length: 1 },
  الرفع: { at: 4, length: 1 },
  القرار: { at: 3, length: 2 },
  لمراجعة: { at: 5, length: 1 },
  الطلبات: { at: 5, length: 2 },
  المصرفية: { at: 6, length: 1 },
  الأسئلة: { at: 4, length: 1 },
  الشائعة: { at: 3, length: 2 },
  تواصل: { at: 4, length: 2 },
  معنا: { at: 3, length: 1 },
  المؤشرات: { at: 5, length: 2 },
  الأنظمة: { at: 5, length: 2 },
  إسناد: { at: 3, length: 2 },
  جديد: { at: 3, length: 1 },
  رفع: { at: 2, length: 1 },
  الطلب: { at: 4, length: 2 },
  طلباتي: { at: 3, length: 2 },
  التحقق: { at: 5, length: 2 },
  تريد: { at: 3, length: 1 },
};

/** The one word that also gets swash letter forms. */
export const SWASH_WORD = "يفحص";
