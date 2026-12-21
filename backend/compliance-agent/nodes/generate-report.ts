import { renderReportPdf } from "../pdf";
import { ComplianceReportSchema } from "../schemas";
import type { ComplianceAgentState, ComplianceAgentUpdate } from "../state";

export async function generateReport(state: ComplianceAgentState): Promise<ComplianceAgentUpdate> {
  if (state.status !== "generating_report" || !state.findings.length || state.errors.length) {
    return { status: "failed", report: null, report_pdf: null, errors: ["REPORT_NOT_READY"] };
  }
  const counts = { compliant: 0, partially_compliant: 0, non_compliant: 0, insufficient_evidence: 0, not_applicable: 0 };
  for (const finding of state.findings) counts[finding.status]++;
  const summary = state.input.language === "ar"
    ? `عدد التقييمات ${state.findings.length}. امتثال كامل (${counts.compliant})، امتثال جزئي (${counts.partially_compliant})، عدم امتثال (${counts.non_compliant})، أدلة غير كافية (${counts.insufficient_evidence})، ومتطلبات غير منطبقة (${counts.not_applicable}).`
    : `${state.findings.length} assessments. Compliant (${counts.compliant}), partially compliant (${counts.partially_compliant}), non-compliant (${counts.non_compliant}), insufficient evidence (${counts.insufficient_evidence}), and not applicable (${counts.not_applicable}).`;
  const result = ComplianceReportSchema.safeParse({
    schema_version: "1.0", report_id: state.run_id, request_id: state.input.request_id,
    generated_at: new Date().toISOString(), language: state.input.language, review_status: "pending_review",
    executive_summary: summary, documents: state.documents, findings: state.findings,
    recommendations: [], limitations: [...new Set(state.limitations)],
  });
  if (!result.success) return { status: "failed", report: null, report_pdf: null, errors: ["INVALID_REPORT"] };
  try {
    const pdf = await renderReportPdf(result.data);
    return { status: "completed", report: result.data, report_pdf: pdf };
  } catch {
    return { status: "failed", report: result.data, report_pdf: null, errors: ["PDF_RENDER_FAILED"] };
  }
}
