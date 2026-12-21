import { generateSummary } from "../assessment/summarizer";
import { renderReportPdf } from "../pdf";
import { ComplianceReportSchema, type Finding } from "../schemas";
import type { ComplianceAgentState, ComplianceAgentUpdate } from "../state";

/** Counts per status, written by code. */
function statisticsSummary(findings: Finding[], language: "ar" | "en"): string {
  const counts = { compliant: 0, partially_compliant: 0, non_compliant: 0, insufficient_evidence: 0, not_applicable: 0 };
  for (const finding of findings) counts[finding.status]++;
  return language === "ar"
    ? `عدد التقييمات ${findings.length}. امتثال كامل (${counts.compliant})، امتثال جزئي (${counts.partially_compliant})، عدم امتثال (${counts.non_compliant})، أدلة غير كافية (${counts.insufficient_evidence})، ومتطلبات غير منطبقة (${counts.not_applicable}).`
    : `${findings.length} assessments. Compliant (${counts.compliant}), partially compliant (${counts.partially_compliant}), non-compliant (${counts.non_compliant}), insufficient evidence (${counts.insufficient_evidence}), and not applicable (${counts.not_applicable}).`;
}

/** Added by code, so unresolved requirements are always acknowledged. */
function completenessNote(findings: Finding[], language: "ar" | "en"): string {
  const unresolved = findings.filter((finding) => finding.status === "insufficient_evidence").length;
  if (!unresolved) return "";
  return language === "ar"
    ? `تعذر الحسم في ${unresolved} من التقييمات، لذا فإن هذا التحليل غير مكتمل. ولا تُعد هذه المتطلبات مخالفات مثبتة.`
    : `${unresolved} of the assessments could not be concluded, so this analysis is incomplete. They are not confirmed violations.`;
}

export async function prepareReport(state: ComplianceAgentState) {
  if (state.status !== "generating_report" || !state.findings.length || state.errors.length) {
    return { status: "failed" as const, report: null, report_pdf: null, errors: ["REPORT_NOT_READY"] };
  }
  const { language, request_id } = state.input;
  const statistics = statisticsSummary(state.findings, language);
  const limitations = [...new Set(state.limitations)];
  const summary = await generateSummary(state.findings, language, limitations.length > 0);
  if (!summary.text) limitations.push("REPORT_SUMMARY_FALLBACK");

  const result = ComplianceReportSchema.safeParse({
    schema_version: "1.0", report_id: state.run_id, request_id,
    generated_at: new Date().toISOString(), language, review_status: "pending_review",
    // Display details only: a missing value must not invalidate the report.
    request: state.request ? {
      title: state.request.requestTitle ?? "",
      provider_name: state.request.providerName ?? "",
      request_date: state.request.requestDate ?? "",
      submitted_at: state.request.submittedAt ?? null,
    } : null,
    statistics_summary: statistics,
    executive_summary: [summary.text ?? statistics, completenessNote(state.findings, language)].filter(Boolean).join("\n"),
    summary_source: summary.text ? "llm" : "deterministic",
    summary_error: summary.error,
    documents: state.documents, findings: state.findings,
    recommendations: [], limitations,
  });
  if (!result.success) return { status: "failed" as const, report: null, report_pdf: null, errors: ["INVALID_REPORT"] };
  return { report: result.data };
}

export async function generateReport(state: ComplianceAgentState): Promise<ComplianceAgentUpdate> {
  const prepared = await prepareReport(state);
  if (!prepared.report) return prepared;
  try {
    const pdf = await renderReportPdf(prepared.report);
    return { status: "completed", report: prepared.report, report_pdf: pdf };
  } catch {
    return { status: "failed" as const, report: prepared.report, report_pdf: null, errors: ["PDF_RENDER_FAILED"] };
  }
}
