import type { RequirementResult } from "./coverage";
import type { DocumentType } from "./schemas";

export const followUpLabels = {
  ar: {
    title: "إجراءات استكمال التقييم",
    evidence: "راجع المستند للتحقق من استيفاء المتطلب، واطلب نسخة أو أدلة إضافية إذا لم يتضح استيفاؤه.",
    manual: "تحقّق يدويًا من انطباق المتطلب ومن المستندات المحددة فيه، واطلب ما ينقص منها.",
    grounding: "لم يتأكد الأساس التنظيمي لهذا المتطلب: قارنه بالنص التنظيمي المصدر قبل طلب أي إجراء.",
    decision: "ملاحظة محتملة غير مؤكدة: قرّر، بالرجوع إلى النص التنظيمي والمقتطفات المستشهد بها، ما إذا كانت فجوة امتثال، وحدّد درجة خطورتها إن ثبتت. لا تُقترح لها حلول تصحيحية قبل ذلك.",
    confirmation: "تحقّق من سريان المستند ونطاقه من الجهة المُصدِرة أو من مصدر رسمي آخر، وسجّل النتيجة قبل اعتماد التقييم.",
  },
  en: {
    title: "Assessment follow-up",
    evidence: "Check the document against the requirement and request a copy or additional evidence if needed.",
    manual: "Manually check applicability and the documents specified in the requirement. Request any missing documents.",
    grounding: "The regulatory basis of this requirement was not confirmed: compare it with the source text before asking for anything.",
    decision: "Unconfirmed potential concern: using the cited regulatory text and document excerpts, decide whether it is a compliance gap and set its severity if it is. No remediation is proposed before then.",
    confirmation: "Confirm the document's validity and scope with the issuing authority or another official source, and record the result before relying on the assessment.",
  },
};

type ReviewableRequirement = Pick<RequirementResult, "requirementId" | "requirement" | "manualReview"> & {
  assessments: (Pick<RequirementResult["assessments"][number], "outcome" | "document">
    & { reasonCode?: string | null })[];
};

/** Use the same saved requirement and document coverage in the draft and its PDF. */
export function planFollowUp(requirements: ReviewableRequirement[]) {
  return requirements.flatMap(({ requirementId, requirement, assessments, manualReview }) => {
    const evidenceDocuments = new Set<DocumentType>();
    // Officer review needs a decision or an official confirmation, not more documents.
    const decisionDocuments = new Set<DocumentType>();
    const confirmationDocuments = new Set<DocumentType>();
    for (const { outcome, document, reasonCode } of assessments) {
      if (!document) continue;
      if (outcome === "officer_review") {
        (reasonCode === "OFFICIAL_CONFIRMATION_REQUIRED" ? confirmationDocuments : decisionDocuments).add(document);
      // An unconfirmed requirement is not a reason to ask the provider for more.
      } else if (!["gap", "compliant", "not_applicable", "unsupported_document", "grounding_unconfirmed"].includes(outcome)) {
        evidenceDocuments.add(document);
      }
    }
    const confirmSource = assessments.some((item) => item.outcome === "grounding_unconfirmed");
    return manualReview || confirmSource || evidenceDocuments.size || decisionDocuments.size || confirmationDocuments.size
      ? [{
          requirementId, requirement, manualReview, confirmSource, evidenceDocuments: [...evidenceDocuments],
          decisionDocuments: [...decisionDocuments], confirmationDocuments: [...confirmationDocuments],
        }]
      : [];
  });
}
