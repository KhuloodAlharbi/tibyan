import type { ComplianceReport, Finding, Recommendation } from "./schemas";

const labels = {
  ar: {
    analysis: "تقرير تحليل الالتزام", plan: "خطة معالجة فجوات الالتزام", findings: "نتائج التقييم", limits: "قيود التحليل", summary: "الملخص", review: "بانتظار المراجعة", draft: "مسودة للمراجعة", approved: "خطة معتمدة", request: "الطلب", run: "معرّف نسخة التحليل", date: "تاريخ إنشاء التحليل", page: "صفحة", gap: "الفجوة", priority: "الأولوية", documents: "أدلة المستند", sources: "المراجع التنظيمية", action: "الإجراء المقترح", rationale: "مبرر الإجراء",
    contract: "العقد", risk_assessment: "تقييم المخاطر", commercial_registration: "السجل التجاري", practice_license: "ترخيص مزاولة النشاط", compliant: "ملتزم", partially_compliant: "ملتزم جزئياً", non_compliant: "غير ملتزم", insufficient_evidence: "أدلة غير كافية", not_applicable: "غير منطبق", high: "عالية", medium: "متوسطة", low: "منخفضة",
  },
  en: {
    analysis: "Compliance analysis report", plan: "Compliance remediation plan", findings: "Assessment findings", limits: "Analysis limitations", summary: "Summary", review: "Pending review", draft: "Draft for review", approved: "Approved plan", request: "Request", run: "Analysis version ID", date: "Analysis generated", page: "Page", gap: "Gap", priority: "Priority", documents: "Document evidence", sources: "Regulatory references", action: "Proposed action", rationale: "Rationale",
    contract: "Contract", risk_assessment: "Risk assessment", commercial_registration: "Commercial registration", practice_license: "Practice license", compliant: "Compliant", partially_compliant: "Partially compliant", non_compliant: "Non-compliant", insufficient_evidence: "Insufficient evidence", not_applicable: "Not applicable", high: "High", medium: "Medium", low: "Low",
  },
};

export interface RemediationPlan {
  status: "draft" | "approved";
  summary: string;
  recommendations: Recommendation[];
}

function escape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function sourceReference(source: Finding["regulation_evidence"][number], pageLabel: string) {
  const pages = [...new Set([source.page_start, source.page_end].filter((page) => page !== null))].join("–");
  return [source.regulation_title, source.article_label, pages && `${pageLabel} ${pages}`, source.chunk_id].filter(Boolean).map((part) => `<bdi>${escape(part!)}</bdi>`).join(" · ");
}

export function reportTemplate(report: ComplianceReport, plan?: RemediationPlan): string {
  const t = labels[report.language];
  const title = plan ? t.plan : t.analysis;
  const status = plan ? t[plan.status] : t.review;
  const sections: string[] = [];
  if (plan) {
    if (!plan.recommendations.length || !plan.summary.trim()) throw new Error("INCOMPLETE_REMEDIATION_PLAN");
    for (const item of plan.recommendations) {
      const finding = report.findings.find((f) => f.finding_id === item.finding_id);
      if (!finding) throw new Error("UNKNOWN_PLAN_FINDING");
      const refs = item.regulation_chunk_ids.map((id) => {
        const source = finding.regulation_evidence.find((entry) => entry.chunk_id === id);
        if (!source) throw new Error("UNKNOWN_PLAN_REFERENCE");
        return sourceReference(source, t.page);
      });
      sections.push(`<section><h2>${escape(finding.requirement)}</h2><p class="meta">${t[finding.document_type]} · ${t.priority} · ${t[item.priority]}</p><h3>${t.action}</h3><p>${escape(item.action)}</p><h3>${t.rationale}</h3><p>${escape(item.rationale)}</p><h3>${t.sources}</h3><p>${refs.join("<br>")}</p></section>`);
    }
  } else {
    for (const f of report.findings) {
      const quotes = f.document_evidence.map((e) => `<blockquote><small>${t[e.document_type]} · ${t.page} ${e.page}</small><p>${escape(e.text)}</p></blockquote>`);
      const refs = f.regulation_evidence.map((e) => `<blockquote><small>${sourceReference(e, t.page)}</small><p>${escape(e.text)}</p></blockquote>`);
      sections.push(`<section><small><bdi>${escape(f.requirement_id)}</bdi> · ${t[f.document_type]}</small><h2>${escape(f.requirement)}</h2><p class="meta">${t[f.status]}${f.severity ? ` · ${t.priority} · ${t[f.severity]}` : ""}</p><p>${escape(f.observation)}</p>${f.gap ? `<h3>${t.gap}</h3><p>${escape(f.gap)}</p>` : ""}${quotes.length ? `<h3>${t.documents}</h3>${quotes.join("")}` : ""}${refs.length ? `<h3>${t.sources}</h3>${refs.join("")}` : ""}</section>`);
    }
    if (report.limitations.length) sections.push(`<section><h2>${t.limits}</h2><ul>${report.limitations.map((limit) => `<li><bdi>${escape(limit)}</bdi></li>`).join("")}</ul></section>`);
  }
  return `<!doctype html><html lang="${report.language}" dir="${report.language === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${title}</title><style>
@page { size:A4; margin:20mm 18mm; @bottom-center { content: counter(page) ' / ' counter(pages); font:9pt Arial; color:#526674 } }
body { margin:0; font:11pt/1.65 Arial,sans-serif; color:#183747; overflow-wrap:anywhere } header { border-bottom:3px solid #187b78; padding-bottom:12px } h1 { font-size:23pt; margin:6px 0 } h2 { font-size:15pt; margin:4px 0 } h3 { font-size:11pt; margin:9px 0 2px } h1,h2,h3,small { break-after:avoid } section { border-top:1px solid #d2ddde; margin-top:16px; padding-top:12px } p { margin:3px 0; white-space:pre-wrap; orphans:2; widows:2 } small,.meta { color:#425f6a } blockquote { margin:5px 0; border-inline-start:2px solid #87afad; padding-inline-start:10px }
</style></head><body><header><strong>TIBYAN</strong><h1>${title}</h1><p>${status} · ${t.request} <bdi>${escape(report.request_id)}</bdi></p><small>${t.run} · <bdi>${escape(report.report_id)}</bdi><br>${t.date} · <bdi>${escape(report.generated_at)}</bdi></small></header><h3>${t.summary}</h3><p>${escape(plan?.summary ?? report.executive_summary)}</p>${sections.join("")}</body></html>`;
}
