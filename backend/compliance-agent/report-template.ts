import { type ComplianceReport, type Finding, gapsBySeverity, type Recommendation } from "./schemas";

const labels = {
  ar: {
    analysis: "تقرير تحليل الالتزام", plan: "خطة معالجة فجوات الالتزام", findings: "نتائج التقييم", limits: "قيود التحليل", summary: "الملخص", review: "بانتظار المراجعة", draft: "مسودة للمراجعة", approved: "خطة معتمدة", request: "الطلب", run: "معرّف نسخة التحليل", date: "تاريخ إنشاء التحليل", page: "صفحة", gap: "الفجوة", priority: "الأولوية", documents: "أدلة المستند", sources: "المراجع التنظيمية", action: "الإجراء المقترح", rationale: "مبرر الإجراء", riyadh: "بتوقيت الرياض", requirement: "المتطلب",
    overview: "معلومات الطلب", requestTitle: "عنوان الطلب", provider: "مقدم الخدمة", requestDate: "تاريخ الطلب", submitted: "تاريخ الإرسال", document: "المستند", documentStatus: "الحالة", pagesRead: "الصفحات المقروءة", ready: "جاهز", missing: "مفقود", processing: "قيد المعالجة", failed: "تعذرت قراءته", statistics: "إحصاءات التقييم", keyFindings: "أبرز الفجوات", unresolved: "نتائج غير محسومة",
    contract: "العقد", risk_assessment: "تقييم المخاطر", commercial_registration: "السجل التجاري", practice_license: "ترخيص مزاولة النشاط", compliant: "ملتزم", partially_compliant: "ملتزم جزئياً", non_compliant: "غير ملتزم", insufficient_evidence: "أدلة غير كافية", not_applicable: "غير منطبق", high: "عالية", medium: "متوسطة", low: "منخفضة",
  },
  en: {
    analysis: "Compliance analysis report", plan: "Compliance remediation plan", findings: "Assessment findings", limits: "Analysis limitations", summary: "Summary", review: "Pending review", draft: "Draft for review", approved: "Approved plan", request: "Request", run: "Analysis version ID", date: "Analysis generated", page: "Page", gap: "Gap", priority: "Priority", documents: "Document evidence", sources: "Regulatory references", action: "Proposed action", rationale: "Rationale", riyadh: "Riyadh time", requirement: "Requirement",
    overview: "Request information", requestTitle: "Request title", provider: "Service provider", requestDate: "Request date", submitted: "Submitted", document: "Document", documentStatus: "Status", pagesRead: "Pages read", ready: "Ready", missing: "Missing", processing: "Processing", failed: "Could not be read", statistics: "Assessment statistics", keyFindings: "Key findings", unresolved: "Unresolved findings",
    contract: "Contract", risk_assessment: "Risk assessment", commercial_registration: "Commercial registration", practice_license: "Practice license", compliant: "Compliant", partially_compliant: "Partially compliant", non_compliant: "Non-compliant", insufficient_evidence: "Insufficient evidence", not_applicable: "Not applicable", high: "High", medium: "Medium", low: "Low",
  },
};

/** Readable wording for the limitation codes the agent records. */
const limitationMessages: Record<string, { ar: string; en: string }> = {
  REGULATORY_REQUIREMENT_EXTRACTION_ISSUES: { ar: "حدثت مشكلات أثناء استخراج المتطلبات التنظيمية، وقد تكون القائمة غير مكتملة.", en: "There were problems extracting the regulatory requirements, so the list may be incomplete." },
  UNSUPPORTED_DOCUMENT_MAPPING: { ar: "المتطلب مرتبط بنوع مستند غير مدعوم.", en: "The requirement refers to a document type that is not supported." },
  UNMAPPED_REQUIREMENT: { ar: "لم يُقيَّم المتطلب لعدم ارتباطه بأي مستند مدعوم.", en: "The requirement was not assessed because no supported document applies to it." },
  DOCUMENT_RETRIEVAL_ISSUES: { ar: "حدثت مشكلات أثناء البحث عن الأدلة الخاصة بالمستند.", en: "There were problems searching for evidence for this document." },
  FAILED_QUERIES: { ar: "تعذر تنفيذ بعض عمليات البحث.", en: "Some searches could not be completed." },
  NO_REGULATORY_EVIDENCE: { ar: "لم يُعثر على أدلة تنظيمية.", en: "No regulatory evidence was found." },
  DOCUMENT_RETRIEVAL_NOT_FOUND: { ar: "لا توجد نتائج بحث لهذا المستند.", en: "There are no search results for this document." },
  REQUIREMENT_MAPPING_MISMATCH: { ar: "ارتباط المتطلب بالمستند غير متطابق.", en: "The requirement and document mapping do not match." },
  NO_REQUIREMENT_RETRIEVAL: { ar: "لم يُنفَّذ بحث خاص بهذا المتطلب.", en: "No search was run for this requirement." },
  REQUIREMENT_RETRIEVAL_FAILED: { ar: "فشل البحث الخاص بهذا المتطلب.", en: "The search for this requirement failed." },
  INCOMPLETE_REQUIREMENT_SOURCE_EVIDENCE: { ar: "النص التنظيمي المصدر للمتطلب غير مكتمل.", en: "The regulatory source text of the requirement is incomplete." },
  NO_EXTRACTED_CLAUSES: { ar: "لم تُستخرج بنود من المستند.", en: "No clauses were extracted from the document." },
  INSUFFICIENT_EVIDENCE: { ar: "الأدلة غير كافية لإصدار تقييم.", en: "The evidence is not sufficient for an assessment." },
  ASSESSMENT_TASK_MISMATCH: { ar: "لم يتطابق التقييم مع المتطلب المطلوب.", en: "The assessment did not match the requirement." },
  INVALID_FINDING_EVIDENCE: { ar: "تعذر التحقق من أدلة التقييم.", en: "The assessment evidence could not be validated." },
  SEMANTIC_VERIFICATION_FAILED: { ar: "لم تؤكد المراجعة أن الأدلة تدعم التقييم.", en: "Review did not confirm that the evidence supports the assessment." },
  VERIFICATION_REQUEST_FAILED: { ar: "تعذر إكمال التحقق من التقييم.", en: "Verification of the assessment could not be completed." },
  VERIFICATION_NOT_COMPLETED: { ar: "لم يكتمل التحقق من التقييم.", en: "Verification of the assessment was not completed." },
  RECOMMENDATION_REQUIRES_REVIEW: { ar: "تتطلب التوصية مراجعة مسؤول الالتزام.", en: "A compliance officer needs to review the recommendation." },
  REPORT_SUMMARY_FALLBACK: { ar: "لم يُستخدم الملخص الآلي، ويعرض التقرير ملخصًا إحصائيًا بدلًا منه.", en: "The automated summary was not used; the report shows a statistical summary instead." },
};
/** Why the evaluator could not assess a requirement; it puts these codes in the observation. */
const unresolvedReasons: Record<string, { ar: string; en: string }> = {
  DOCUMENT_UNAVAILABLE: { ar: "المستند غير متاح للتقييم.", en: "The document was not available for assessment." },
  INCOMPLETE_ASSESSMENT_INPUT: { ar: "بيانات التقييم غير مكتملة.", en: "The information needed for the assessment was incomplete." },
  REGULATORY_SOURCE_UNAVAILABLE: { ar: "النص التنظيمي المصدر غير متاح.", en: "The regulatory source text was not available." },
  NO_DOCUMENT_EVIDENCE: { ar: "لم يُعثر على أدلة في المستند.", en: "No evidence was found in the document." },
  CONTEXT_LIMIT_EXCEEDED: { ar: "حجم المحتوى يتجاوز الحد المسموح للتقييم الآلي.", en: "The content is too long for automated assessment." },
  ASSESSMENT_VALIDATION_FAILED: { ar: "تعذر الحصول على تقييم آلي صالح.", en: "A valid automated assessment could not be produced." },
};
const unknownLimitation = { ar: "يوجد قيد إضافي على التحليل يتطلب المراجعة.", en: "An additional analysis limitation requires review." };

export interface RemediationPlan {
  status: "draft" | "approved";
  summary: string;
  recommendations: Recommendation[];
}

function escape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

/** Free text, one direction per line, so mixed Arabic and English reads in order. */
function textLines(value: string): string {
  return value.replace(/\r?\n$/, "").split(/\r?\n/).map((line) => {
    const words = line.split(/\s+/);
    const arabic = words.filter((word) => /\p{Script=Arabic}/u.test(word)).length;
    const latin = words.filter((word) => /[A-Za-z]/.test(word)).length;
    const direction = arabic || latin ? ` dir="${arabic >= latin ? "rtl" : "ltr"}"` : "";
    return `<span class="line"${direction}>${escape(line) || "<br>"}</span>`;
  }).join("");
}

/** Turns a code such as "R1:contract:NO_EXTRACTED_CLAUSES" into a sentence. */
function describeLimitation(limitation: string, language: "ar" | "en"): string {
  const t: Record<string, string> = labels[language];
  const parts = limitation.split(":");
  const leading = parts[0] in limitationMessages;
  const code = leading ? parts[0] : parts[parts.length - 1];
  const message = limitationMessages[code];
  if (!message) return unknownLimitation[language];

  // Codes are either CODE[:document or requirement] or requirement:document:CODE.
  const context = leading ? parts.slice(1) : parts.slice(0, -1);
  const documentIndex = context.findIndex((part) => ["contract", "risk_assessment", "commercial_registration", "practice_license"].includes(part));
  const documentName = documentIndex >= 0 ? t[context[documentIndex]] : "";
  const requirement = (documentIndex >= 0 ? context.slice(0, documentIndex) : context).join(":").replace(/^F-/, "");
  const scope = requirement
    ? `${t.requirement} <bdi>${escape(requirement)}</bdi>${documentName ? ` (${documentName})` : ""}`
    : documentName;
  const count = code === "FAILED_QUERIES" ? context[documentIndex + 1] : undefined;
  const sentence = count ? `${message[language]} (${escape(count)})` : message[language];
  return scope ? `${scope}: ${sentence}` : sentence;
}

function riyadhTime(value: string, language: "ar" | "en"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const formatted = new Intl.DateTimeFormat(language === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
    dateStyle: "long", timeStyle: "short", timeZone: "Asia/Riyadh",
  }).format(date);
  return `${formatted} (${labels[language].riyadh})`;
}

function sourceReference(source: Finding["regulation_evidence"][number], pageLabel: string) {
  const pages = [...new Set([source.page_start, source.page_end].filter((page) => page !== null))].join("–");
  return [source.regulation_title, source.article_label, pages && `${pageLabel} ${pages}`, source.chunk_id].filter(Boolean).map((part) => `<bdi>${escape(part!)}</bdi>`).join(" · ");
}

function requestSection(report: ComplianceReport): string {
  const t = labels[report.language];
  const request = report.request;
  if (!request) return "";
  const details = [
    [t.requestTitle, request.title],
    [t.provider, request.provider_name],
    [t.requestDate, request.request_date],
    [t.submitted, request.submitted_at ? riyadhTime(request.submitted_at, report.language) : ""],
  ].filter(([, value]) => value).map(([label, value]) => `<tr><th>${label}</th><td><bdi>${escape(value)}</bdi></td></tr>`).join("");
  const documents = report.documents.map((d) => `<tr><td>${t[d.document_type]}</td><td>${t[d.status]}</td><td>${d.pages_read}</td></tr>`).join("");
  return `<section><h2>${t.overview}</h2><table>${details}</table>${documents ? `<table><tr><th>${t.document}</th><th>${t.documentStatus}</th><th>${t.pagesRead}</th></tr>${documents}</table>` : ""}</section>`;
}

/** One short entry in the key findings or unresolved sections. */
function summaryItem(finding: Finding, meta: string, body: string): string {
  return `<div class="item"><small><bdi>${escape(finding.requirement_id)}</bdi> · ${meta}</small><strong>${textLines(finding.requirement)}</strong><p>${textLines(body)}</p></div>`;
}

function keyFindingsSection(report: ComplianceReport): string {
  const t = labels[report.language];
  const items = gapsBySeverity(report.findings).map((f) => summaryItem(f, `${t[f.document_type]} · ${t[f.status]}${f.severity ? ` · ${t.priority} · ${t[f.severity]}` : ""}`, f.gap ?? f.observation));
  return items.length ? `<section><h2>${t.keyFindings} (${items.length})</h2>${items.join("")}</section>` : "";
}

function unresolvedSection(report: ComplianceReport): string {
  const t = labels[report.language];
  const items = report.findings.filter((f) => f.status === "insufficient_evidence").map((f) => {
    const code = /\(([A-Z_]+)\)\.?\s*$/.exec(f.observation)?.[1];
    return summaryItem(f, t[f.document_type], (code && unresolvedReasons[code]?.[report.language]) || f.observation);
  });
  return items.length ? `<section><h2>${t.unresolved} (${items.length})</h2>${items.join("")}</section>` : "";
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
      sections.push(`<section><div class="lead"><h2>${textLines(finding.requirement)}</h2><p class="meta">${t[finding.document_type]} · ${t.priority} · ${t[item.priority]}</p><h3>${t.action}</h3><p>${textLines(item.action)}</p></div><h3>${t.rationale}</h3><p>${textLines(item.rationale)}</p><h3>${t.sources}</h3><p>${refs.join("<br>")}</p></section>`);
    }
  } else {
    sections.push(keyFindingsSection(report), unresolvedSection(report), `<h2 class="part">${t.findings}</h2>`);
    for (const f of report.findings) {
      const quotes = f.document_evidence.map((e) => `<blockquote><small>${t[e.document_type]} · ${t.page} ${e.page}</small><p>${textLines(e.text)}</p></blockquote>`);
      const refs = f.regulation_evidence.map((e) => `<blockquote><small>${sourceReference(e, t.page)}</small><p>${textLines(e.text)}</p></blockquote>`);
      sections.push(`<section><div class="lead"><small><bdi>${escape(f.requirement_id)}</bdi> · ${t[f.document_type]}</small><h2>${textLines(f.requirement)}</h2><p class="meta">${t[f.status]}${f.severity ? ` · ${t.priority} · ${t[f.severity]}` : ""}</p><p>${textLines(f.observation)}</p></div>${f.gap ? `<h3>${t.gap}</h3><p>${textLines(f.gap)}</p>` : ""}${quotes.length ? `<h3>${t.documents}</h3>${quotes.join("")}` : ""}${refs.length ? `<h3>${t.sources}</h3>${refs.join("")}` : ""}</section>`);
    }
    if (report.limitations.length) sections.push(`<section><h2>${t.limits}</h2><ul>${report.limitations.map((limit) => `<li>${describeLimitation(limit, report.language)}</li>`).join("")}</ul></section>`);
  }
  // With a deterministic summary, the summary already is the statistics.
  const overview = plan ? "" : `${requestSection(report)}${report.summary_source === "llm" ? `<h3>${t.statistics}</h3><p>${textLines(report.statistics_summary)}</p>` : ""}`;
  return `<!doctype html><html lang="${report.language}" dir="${report.language === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${title}</title><style>
@page { size:A4; margin:20mm 18mm; @bottom-center { content: counter(page) ' / ' counter(pages); direction:ltr; unicode-bidi:bidi-override; font:9pt Arial; color:#526674 } }
body { margin:0; font:11pt/1.65 Arial,sans-serif; color:#183747; overflow-wrap:anywhere } header { border-bottom:3px solid #187b78; padding-bottom:12px } h1 { font-size:23pt; margin:6px 0 } h2 { font-size:15pt; margin:4px 0 } h3 { font-size:11pt; margin:9px 0 2px } h1,h2,h3,small { break-after:avoid } section { border-top:1px solid #d2ddde; margin-top:16px; padding-top:12px } p { margin:3px 0; white-space:pre-wrap; orphans:2; widows:2 } small,.meta { color:#425f6a } blockquote { margin:5px 0; border-inline-start:2px solid #87afad; padding-inline-start:10px } .line { display:block } .lead { break-inside:avoid } blockquote small { display:block } .item { break-inside:avoid; margin-top:10px } .item small { display:block } .part { margin-top:20px } header + section, .part + section { border-top:0; margin-top:0 } table { border-collapse:collapse; width:100%; margin:6px 0; break-inside:avoid } th,td { border:1px solid #d2ddde; padding:3px 8px; text-align:start; vertical-align:top }
</style></head><body><header><strong>TIBYAN</strong><h1>${title}</h1><p>${status} · ${t.request} <bdi>${escape(report.request_id)}</bdi></p><small>${t.run} · <bdi>${escape(report.report_id)}</bdi><br>${t.date} · <bdi>${escape(riyadhTime(report.generated_at, report.language))}</bdi></small></header>${overview}<h3>${t.summary}</h3><p>${textLines(plan?.summary ?? report.executive_summary)}</p>${sections.join("")}</body></html>`;
}
