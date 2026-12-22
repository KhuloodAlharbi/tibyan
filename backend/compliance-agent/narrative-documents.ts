// The document section names of the written assessment. Shared by the writer
// (server) and the page (browser), which folds each document section by its
// name: the names are trusted labels, never text from the model.

export const NARRATIVE_DOCUMENTS = {
  contract: { ar: "العقد", en: "contract" },
  risk_assessment: { ar: "تقييم المخاطر", en: "risk assessment" },
  commercial_registration: { ar: "السجل التجاري", en: "commercial registration" },
  practice_license: { ar: "رخصة مزاولة النشاط", en: "practice licence" },
} as const;

/** Every document section heading, including the name older versions used. */
export const DOCUMENT_HEADINGS: string[] = [
  ...Object.values(NARRATIVE_DOCUMENTS).flatMap((names) => [names.ar, names.en]),
  "ترخيص النشاط",
];
