// How an item that needs the compliance officer's review is presented: the
// potential concern, its unconfirmed severity, why it needs review, and what the
// officer has to do. Shared by the report, the plan and the chat page, so they
// say the same thing. Wording is fixed business language: no internal codes,
// check names or reviewer comments are shown. It is never a confirmed gap and
// never gets a remediation recommendation.

import type { z } from "zod";

import { isClauseReview } from "./clause-review";
import type { Outcome } from "./coverage";
import { type Finding, type SeveritySchema, withoutIds } from "./schemas";

type Severity = z.infer<typeof SeveritySchema>;

export type OfficerReviewKind = "decision" | "official_confirmation";

export interface OfficerReview {
  kind: OfficerReviewKind;
  /** The potential compliance concern */
  concern: string;
  /** What the document states, when it adds to the concern */
  context: string | null;
  /** Proposed, never confirmed */
  proposedSeverity: Severity | null;
  /** Why further review is required */
  reasons: string[];
  /** What the officer has to do */
  action: string;
}

type Language = "ar" | "en";

/** Why a conclusion could not be confirmed, by the kind of point left open. */
type Point = "applies" | "meets" | "evidence" | "materiality";

const POINT_OF: Partial<Record<string, Point>> = {
  applicability: "applies", requirement: "applies", article_governs_topic: "applies",
  status: "meets", gap: "meets", verdict_matches_article: "meets",
  evidence: "evidence", statement_in_document: "evidence",
  materiality: "materiality",
};
// The first open point decides the action.
const ORDER: Point[] = ["applies", "meets", "evidence", "materiality"];

const TEXT = {
  ar: {
    reason: {
      applies: "لم يتأكد انطباق النص التنظيمي المستشهد به على هذه المسألة.",
      meets: "لم يتأكد ما إذا كان المستند يستوفي النص التنظيمي المستشهد به.",
      evidence: "لم يتأكد أن النص المقتبس من المستند يدعم هذه النتيجة.",
      materiality: "لم يتأكد ما إذا كانت هذه المسألة متطلبًا تنظيميًا أم ملاحظة عادية.",
      official: "لا يمكن التحقق من سريان المستند أو نطاقه إلا من مصدر رسمي.",
    },
    action: {
      applies: "تحقّق من انطباق النص التنظيمي المستشهد به على هذه المسألة، فإن انطبق فقرّر ما إذا كان المستند يستوفيه وحدّد درجة الخطورة.",
      meets: "قارن النص المقتبس من المستند بالنص التنظيمي المستشهد به، وقرّر ما إذا كانت هناك فجوة امتثال، وحدّد درجة خطورتها إن ثبتت.",
      evidence: "طابق النص المقتبس مع المستند الأصلي، ثم قرّر ما إذا كانت هناك فجوة امتثال وحدّد درجة خطورتها إن ثبتت.",
      materiality: "قرّر ما إذا كانت هذه المسألة متطلبًا تنظيميًا، فإن كانت كذلك فسجّلها فجوةً وحدّد درجة خطورتها.",
      official: (question: string) => `تحقّق من الجهة المُصدِرة أو من مصدر رسمي آخر: ${question} وسجّل النتيجة قبل اعتماد التقييم.`,
    },
    notConfirmed: "لم يتأكد استيفاء هذا المتطلب.",
    statementNotConfirmed: "لم يتأكد توافق هذه العبارة مع النص التنظيمي المستشهد به.",
  },
  en: {
    reason: {
      applies: "It is not certain that the cited regulatory provision applies to this matter.",
      meets: "It is not certain whether the document meets the cited regulatory provision.",
      evidence: "It could not be confirmed that the quoted document text supports this conclusion.",
      materiality: "It is not certain whether this point is a regulatory requirement or an ordinary remark.",
      official: "The document's validity or scope can only be confirmed from an official source.",
    },
    action: {
      applies: "Confirm whether the cited regulatory provision applies to this matter. If it does, decide whether the document meets it and set the severity.",
      meets: "Compare the quoted document text with the cited regulatory provision, decide whether there is a compliance gap, and set its severity if there is.",
      evidence: "Check the quoted text against the original document, then decide whether there is a compliance gap and set its severity if there is.",
      materiality: "Decide whether this point is a regulatory requirement. If it is, record it as a gap and set its severity.",
      official: (question: string) => `Confirm with the issuing authority or another official source: ${question} Record the result before relying on the assessment.`,
    },
    notConfirmed: "It could not be confirmed that this requirement is met.",
    statementNotConfirmed: "It could not be confirmed that this statement is consistent with the cited regulatory provision.",
  },
};

/** Headings and labels, for the places that show a review. */
export const officerReviewLabels = {
  ar: {
    status: "تحتاج إلى مراجعة مسؤول الالتزام",
    concern: "ملاحظة امتثال محتملة",
    proposedSeverity: "درجة الخطورة المقترحة (غير مؤكدة)",
    why: "سبب الحاجة إلى المراجعة",
    action: "الإجراء المطلوب من مسؤول الالتزام",
    section: "ملاحظات محتملة تحتاج إلى مراجعة مسؤول الالتزام",
    note: "هذه الملاحظات غير مؤكدة: لا تُعد فجوات امتثال ولا تُقترح لها حلول تصحيحية قبل قرار مسؤول الالتزام.",
    severity: { high: "عالية", medium: "متوسطة", low: "منخفضة" } as Record<Severity, string>,
  },
  en: {
    status: "Needs officer review",
    concern: "Potential compliance concern",
    proposedSeverity: "Proposed severity (unconfirmed)",
    why: "Why review is required",
    action: "Action required from the compliance officer",
    section: "Potential concerns that need officer review",
    note: "These concerns are unconfirmed: they are not compliance gaps, and no remediation is proposed for them until the compliance officer decides.",
    severity: { high: "High", medium: "Medium", low: "Low" } as Record<Severity, string>,
  },
};

/** Ends a model-written sentence cleanly before code adds the next one. */
const sentence = (text: string) => (/[.!?؟。]$/u.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/** The review an item needs, or null when it does not need one. */
export function officerReviewOf(
  finding: Finding | null | undefined,
  outcome: Outcome,
  reasonCode: string | null,
  language: Language,
): OfficerReview | null {
  if (outcome !== "officer_review" || !finding) return null;
  const text = TEXT[language];
  const observation = withoutIds(finding.observation).trim();

  if (reasonCode === "OFFICIAL_CONFIRMATION_REQUIRED" && finding.confirmation_needed) {
    return {
      kind: "official_confirmation",
      concern: observation,
      context: null,
      proposedSeverity: null,
      reasons: [text.reason.official],
      action: text.action.official(sentence(withoutIds(finding.confirmation_needed))),
    };
  }

  const verification = finding.verification;
  const open = (verification?.checks ?? []).filter((item) => item.result === "failed" || item.result === "uncertain");
  const points = ORDER.filter((point) => open.some((item) => POINT_OF[item.check] === point));
  const first = points[0] ?? "meets";
  const proposedGap = verification?.proposed_gap ? withoutIds(verification.proposed_gap).trim() : "";
  const concern = proposedGap || (verification?.proposed_status === "compliant" || verification?.proposed_status === "not_applicable"
    ? (isClauseReview(finding.requirement_id) ? text.statementNotConfirmed : text.notConfirmed) : observation);
  return {
    kind: "decision",
    concern,
    context: observation && observation !== concern ? observation : null,
    proposedSeverity: verification?.proposed_severity ?? null,
    reasons: (points.length ? points : [first]).map((point) => text.reason[point]),
    action: text.action[first],
  };
}
