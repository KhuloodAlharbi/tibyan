import type { RequirementResult } from "./coverage";
import type { DocumentType } from "./schemas";

export const followUpLabels = {
  ar: {
    title: "إجراءات استكمال التقييم",
    evidence: "راجع المستند للتحقق من استيفاء المتطلب، واطلب نسخة أو أدلة إضافية إذا لم يتضح استيفاؤه.",
    manual: "تحقّق يدويًا من انطباق المتطلب ومن المستندات المحددة فيه، واطلب ما ينقص منها.",
    grounding: "لم يتأكد الأساس التنظيمي لهذا المتطلب: قارنه بالنص التنظيمي المصدر قبل طلب أي إجراء.",
  },
  en: {
    title: "Assessment follow-up",
    evidence: "Check the document against the requirement and request a copy or additional evidence if needed.",
    manual: "Manually check applicability and the documents specified in the requirement. Request any missing documents.",
    grounding: "The regulatory basis of this requirement was not confirmed: compare it with the source text before asking for anything.",
  },
};

type ReviewableRequirement = Pick<RequirementResult, "requirementId" | "requirement" | "manualReview"> & {
  assessments: Pick<RequirementResult["assessments"][number], "outcome" | "document">[];
};

/** Use the same saved requirement and document coverage in the draft and its PDF. */
export function planFollowUp(requirements: ReviewableRequirement[]) {
  return requirements.flatMap(({ requirementId, requirement, assessments, manualReview }) => {
    const evidenceDocuments = new Set<DocumentType>();
    for (const { outcome, document } of assessments) {
      // An unconfirmed requirement is not a reason to ask the provider for more.
      if (document && !["gap", "compliant", "not_applicable", "unsupported_document", "grounding_unconfirmed"].includes(outcome)) {
        evidenceDocuments.add(document);
      }
    }
    const confirmSource = assessments.some((item) => item.outcome === "grounding_unconfirmed");
    return manualReview || confirmSource || evidenceDocuments.size
      ? [{ requirementId, requirement, manualReview, confirmSource, evidenceDocuments: [...evidenceDocuments] }]
      : [];
  });
}
