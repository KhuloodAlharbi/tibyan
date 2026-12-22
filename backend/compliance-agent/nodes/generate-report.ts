import { generateSummary } from "../assessment/summarizer";
import { ASSESSED_OUTCOMES, coverageSummary, type RequirementResult, requirementResults } from "../coverage";
import { renderReportPdf } from "../pdf";
import {
  type AssessmentContext,
  ComplianceReportSchema,
  type Finding,
  groundingUnconfirmed,
  type MadeBy,
  type RequestInfo,
} from "../schemas";
import type { ComplianceAgentState } from "../state";

/** Counts per status, written by code. */
function statisticsSummary(findings: Finding[], language: "ar" | "en"): string {
  const counts = { compliant: 0, partially_compliant: 0, non_compliant: 0, insufficient_evidence: 0, not_applicable: 0 };
  for (const finding of findings) counts[finding.status]++;
  return language === "ar"
    ? `عدد التقييمات ${findings.length}. امتثال كامل (${counts.compliant})، امتثال جزئي (${counts.partially_compliant})، عدم امتثال (${counts.non_compliant})، أدلة غير كافية (${counts.insufficient_evidence})، ومتطلبات غير منطبقة (${counts.not_applicable}).`
    : `${findings.length} assessments. Compliant (${counts.compliant}), partially compliant (${counts.partially_compliant}), non-compliant (${counts.non_compliant}), insufficient evidence (${counts.insufficient_evidence}), and not applicable (${counts.not_applicable}).`;
}

/** Added by code, so what was not concluded is always acknowledged. */
function completenessNote(results: RequirementResult[], rejected: number, language: "ar" | "en"): string {
  const { concluded, applicable, manualReview, severityReview } = coverageSummary(results);
  const incomplete = results.some((result) => !result.complete) || rejected > 0;
  const unconfirmed = results.filter((result) =>
    result.assessments.some((item) => item.outcome === "grounding_unconfirmed")).length;
  const lines = language === "ar"
    ? [
        incomplete && `متطلبات منطبقة توصل التقييم الآلي إلى نتيجة بشأنها: ${concluded} من ${applicable}.`,
        manualReview && `متطلبات تتطلب مراجعة يدوية: ${manualReview}.`,
        rejected && `متطلبات مستخرجة استُبعدت لتعذر التحقق منها: ${rejected}.`,
        unconfirmed && `متطلبات لم يتأكد أساسها التنظيمي وتتطلب مراجعة يدوية: ${unconfirmed}.`,
        severityReview && `فجوات تتطلب مراجعة المسؤول لتحديد أولويتها: ${severityReview}.`,
        incomplete && "ما لم يُحسم لا يُعد مخالفة مثبتة ولا مستوفى. هذا التحليل غير مكتمل ولا يُعد تأكيدًا على الامتثال التنظيمي الكامل.",
      ]
    : [
        incomplete && `Applicable requirements with an automated conclusion: ${concluded} of ${applicable}.`,
        manualReview && `Requirements requiring manual review: ${manualReview}.`,
        rejected && `Extracted requirements discarded as unverifiable: ${rejected}.`,
        unconfirmed && `Requirements whose regulatory basis was not confirmed, for manual review: ${unconfirmed}.`,
        severityReview && `Gaps whose severity requires officer review: ${severityReview}.`,
        incomplete && "What is unresolved is neither a confirmed violation nor met. This analysis is incomplete and does not confirm full regulatory compliance.",
      ];
  return lines.filter(Boolean).join(" ");
}

/** Display details only: a missing value must not invalidate the report. */
export function requestInfo(request: ComplianceAgentState["request"]): RequestInfo | null {
  return request ? {
    title: request.requestTitle ?? "",
    provider_name: request.providerName ?? "",
    request_date: request.requestDate ?? "",
    submitted_at: request.submittedAt ?? null,
  } : null;
}

export async function prepareReport(
  state: ComplianceAgentState,
  {
    coverage,
    /** A draft of a partial assessment: no model summary */
    incomplete = false,
    madeBy,
  }: { coverage?: AssessmentContext["coverage"]; incomplete?: boolean; madeBy?: MadeBy } = {},
) {
  if (state.status !== "generating_report" || !state.findings.length || state.errors.length) {
    return { status: "failed" as const, report: null, errors: ["REPORT_NOT_READY"] };
  }
  const { language, request_id } = state.input;
  const limitations = [...new Set(state.limitations)];
  const results = requirementResults(state.findings, coverage, limitations);
  // Placeholders for what could not be assessed are not assessment results.
  const assessed = results.flatMap((result) => result.assessments)
    .filter((item) => item.finding && ASSESSED_OUTCOMES.includes(item.outcome))
    .map((item) => item.finding!);
  const statistics = statisticsSummary(assessed, language);
  const summary = incomplete
    ? { text: null, error: "INCOMPLETE_ASSESSMENT" }
    // Left out so the model cannot call them a lack of evidence: the note counts them.
    : await generateSummary(state.findings.filter((finding) => !groundingUnconfirmed(finding)), language, limitations.length > 0);
  if (!summary.text && !incomplete) limitations.push("REPORT_SUMMARY_FALLBACK");
  const note = completenessNote(results, coverage?.rejected_requirements.length ?? 0, language);

  const result = ComplianceReportSchema.safeParse({
    schema_version: "1.0", report_id: state.run_id, request_id,
    generated_at: new Date().toISOString(), language, review_status: "pending_review",
    request: state.request_info ?? requestInfo(state.request),
    statistics_summary: statistics,
    executive_summary: [summary.text ?? statistics, note].filter(Boolean).join("\n"),
    summary_source: summary.text ? "llm" : "deterministic",
    summary_error: summary.error,
    documents: state.documents, findings: state.findings,
    recommendations: [], limitations, coverage, incomplete, made_by: madeBy,
  });
  if (!result.success) return { status: "failed" as const, report: null, errors: ["INVALID_REPORT"] };
  return { report: result.data };
}

/** Report and PDF in one step, without storage (used by the integration script). */
export async function generateReport(state: ComplianceAgentState) {
  const prepared = await prepareReport(state);
  if (!prepared.report) return { ...prepared, report_pdf: null };
  try {
    const pdf = await renderReportPdf(prepared.report);
    return { status: "completed" as const, report: prepared.report, report_pdf: pdf };
  } catch {
    return { status: "failed" as const, report: prepared.report, report_pdf: null, errors: ["PDF_RENDER_FAILED"] };
  }
}
