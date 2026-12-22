import { isClauseReview } from "./clause-review";
import {
  ASSESSED_OUTCOMES,
  coverageSummary,
  type Outcome,
  OUTCOMES,
  type RequirementResult,
  requirementResults,
  verificationOf,
} from "./coverage";
import { type OfficerReview, officerReviewLabels, officerReviewOf } from "./officer-review";
import { followUpLabels, planFollowUp } from "./plan-follow-up";
import { type ComplianceReport, type Finding, gapsBySeverity, needsSeverityReview, type Recommendation, withoutIds } from "./schemas";

const labels = {
  ar: {
    analysis: "تقرير تحليل الالتزام", plan: "خطة معالجة فجوات الالتزام", findings: "نتائج التقييم", limits: "قيود التحليل", summary: "الملخص", review: "بانتظار المراجعة", draft: "مسودة للمراجعة", approved: "خطة معتمدة", request: "الطلب", run: "معرّف نسخة التحليل", date: "تاريخ إنشاء التحليل", page: "صفحة", gap: "الفجوة", priority: "الأولوية", documents: "أدلة المستند", sources: "المراجع التنظيمية", action: "الإجراء المقترح", rationale: "مبرر الإجراء", riyadh: "بتوقيت الرياض", requirement: "المتطلب",
    overview: "معلومات الطلب", requestTitle: "عنوان الطلب", provider: "مقدم الخدمة", requestDate: "تاريخ الطلب", submitted: "تاريخ الإرسال", document: "المستند", documentStatus: "الحالة", pagesRead: "الصفحات المقروءة", ready: "جاهز", missing: "مفقود", processing: "قيد المعالجة", failed: "تعذرت قراءته", statistics: "إحصاءات التقييم", keyFindings: "أبرز الفجوات", coverage: "نطاق التقييم: كل متطلب مرة واحدة", notFull: "يغطي هذا التقرير المتطلبات المذكورة أدناه فقط، ولا يُعد تأكيدًا على الامتثال التنظيمي الكامل.", incompleteTitle: "مسودة تقرير تحليل الالتزام (تقييم غير مكتمل)", incompleteStatus: "مسودة غير مكتملة", incompleteBanner: "تعذر تقييم بعض المتطلبات لسبب تقني. هذه مسودة وليست نتيجة نهائية، ولا تُعتمد لخطة معالجة أو رد رسمي.", rejectedExtracted: "متطلبات مستخرجة استُبعدت لتعذر التحقق منها", partly: "لم يكتمل تقييمه لكل المستندات", noDocument: "لا يوجد مستند مدعوم", madeSelective: "إعادة محاولة انتقائية: أُعيد تنفيذ {retried} من الفحوص المتعثرة، ونُقلت {carried} نتائج كما هي من الإصدار {from}.", madeFull: "إعادة تقييم كاملة.", manualReview: "تتطلب مراجعة يدوية", requiredDocument: "المستند المطلوب", outsideTypes: "مستند خارج الأنواع الأربعة المدعومة، ونص المتطلب يحدده", whyNot: "سبب تعذر التقييم الآلي", noUpload: "لا يجمع النظام هذا المستند، فلم يُقيَّم المتطلب. ليس مستوفى ولا مخالفًا ولا خطأً تقنيًا.", partlyManual: "متطلبات قُيِّم جزء منها أعلاه ويتطلب الباقي مراجعة يدوية", alsoManual: "يتطلب أيضًا مراجعة يدوية", severityReview: "تتطلب مراجعة المسؤول", concluded: "متطلبات منطبقة توصل التقييم الآلي إلى نتيجة بشأنها", of: "من", checks: "فحوص المراجعة", passed: "ناجح", failedCheck: "لم ينجح", not_run: "لم يُنفَّذ", uncertain: "غير محسوم", check_evidence: "مطابقة الأدلة لمصدرها", check_requirement: "دعم النص التنظيمي للمتطلب", check_status: "دعم المستند للحالة", check_gap: "دعم الأدلة للفجوة", check_severity: "تبرير الأولوية", check_applicability: "الانطباق والالتزامات", check_materiality: "الفجوة ذات أثر تنظيمي", check_statement_in_document: "ورود المعلومة في المستند", check_article_governs_topic: "انطباق المادة على الموضوع", check_verdict_matches_article: "اتساق النتيجة مع نص المادة", unverified: "أدلة لم يتم التحقق منها", unverifiedNote: "لم يتم التحقق من الأدلة أدناه، ولا تُعد داعمة لأي حكم.", verifierReason: "سبب رفض المراجعة",
    contract: "العقد", risk_assessment: "تقييم المخاطر", commercial_registration: "السجل التجاري", practice_license: "ترخيص مزاولة النشاط", compliant: "ملتزم", partially_compliant: "ملتزم جزئياً", non_compliant: "غير ملتزم", insufficient_evidence: "أدلة غير كافية", not_applicable: "غير منطبق", high: "عالية", medium: "متوسطة", low: "منخفضة",
  },
  en: {
    analysis: "Compliance analysis report", plan: "Compliance remediation plan", findings: "Assessment findings", limits: "Analysis limitations", summary: "Summary", review: "Pending review", draft: "Draft for review", approved: "Approved plan", request: "Request", run: "Analysis version ID", date: "Analysis generated", page: "Page", gap: "Gap", priority: "Priority", documents: "Document evidence", sources: "Regulatory references", action: "Proposed action", rationale: "Rationale", riyadh: "Riyadh time", requirement: "Requirement",
    overview: "Request information", requestTitle: "Request title", provider: "Service provider", requestDate: "Request date", submitted: "Submitted", document: "Document", documentStatus: "Status", pagesRead: "Pages read", ready: "Ready", missing: "Missing", processing: "Processing", failed: "Could not be read", statistics: "Assessment statistics", keyFindings: "Key findings", coverage: "Assessment coverage: each requirement once", notFull: "This report covers only the requirements listed below. It does not confirm full regulatory compliance.", incompleteTitle: "Draft compliance analysis report (incomplete assessment)", incompleteStatus: "Incomplete draft", incompleteBanner: "Some requirements could not be assessed for a technical reason. This is a draft, not a final result, and is not a basis for a remediation plan or a formal response.", rejectedExtracted: "Extracted requirements discarded as unverifiable", partly: "Not assessed for every document", noDocument: "No supported document", madeSelective: "Selective retry: {retried} failed checks were run again, and {carried} findings were carried over unchanged from version {from}.", madeFull: "Full reassessment.", manualReview: "Requires manual review", requiredDocument: "Required document", outsideTypes: "A document outside the four supported types, named in the requirement text", whyNot: "Why it was not assessed automatically", noUpload: "The system does not collect this document, so the requirement was not assessed. It is not met, not violated and not a technical failure.", partlyManual: "Partly assessed above, with the rest requiring manual review", alsoManual: "Also requires manual review", severityReview: "requires officer review", concluded: "Applicable requirements with an automated conclusion", of: "of", checks: "Review checks", passed: "passed", failedCheck: "failed", not_run: "not run", uncertain: "uncertain", check_evidence: "Evidence matches its source", check_requirement: "Regulation supports the requirement", check_status: "Document supports the status", check_gap: "Evidence supports the gap", check_severity: "Severity is justified", check_applicability: "Applicability and obligations", check_materiality: "The gap matters to the regulation", check_statement_in_document: "The statement is in the document", check_article_governs_topic: "The article governs the subject", check_verdict_matches_article: "The verdict follows from the article", unverified: "Unverified evidence", unverifiedNote: "The evidence below was not verified and does not support any conclusion.", verifierReason: "Why review rejected it",
    contract: "Contract", risk_assessment: "Risk assessment", commercial_registration: "Commercial registration", practice_license: "Practice license", compliant: "Compliant", partially_compliant: "Partially compliant", non_compliant: "Non-compliant", insufficient_evidence: "Insufficient evidence", not_applicable: "Not applicable", high: "High", medium: "Medium", low: "Low",
  },
};

/** Readable wording for the limitation codes the agent records. */
const limitationMessages: Record<string, { ar: string; en: string }> = {
  PAGES_NEED_REVIEW: { ar: "وسم فحص الجودة هذا المستند للمراجعة، وقد يكون بعض نصه أو جداوله غير دقيق. قارنه بالأصل.", en: "The quality check flagged this document for review, so some of its text or tables may be inaccurate. Compare it with the original." },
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
  RETRIEVAL_FAILED: { ar: "لم يُقيَّم المتطلب لفشل البحث عن أدلته.", en: "The requirement was not assessed because searching for its evidence failed." },
  CONTEXT_LIMIT_EXCEEDED: { ar: "لم يُقيَّم المتطلب لأن حجم المحتوى يتجاوز الحد المسموح للتقييم الآلي.", en: "The requirement was not assessed because the content is too long for automated assessment." },
  INSUFFICIENT_EVIDENCE: { ar: "الأدلة غير كافية لإصدار تقييم.", en: "The evidence is not sufficient for an assessment." },
  REQUIREMENT_UNSUPPORTED: { ar: "النص التنظيمي المصدر لا يدعم المتطلب المستخرج. راجعه يدويًا.", en: "The source regulation text does not support the extracted requirement. Review it manually." },
  REQUIREMENT_UNCERTAIN: { ar: "تعذر التأكد من أن النص التنظيمي المصدر يدعم المتطلب المستخرج. راجعه يدويًا.", en: "It could not be confirmed that the source regulation text supports the extracted requirement. Review it manually." },
  ASSESSMENT_TASK_MISMATCH: { ar: "لم يتطابق التقييم مع المتطلب المطلوب.", en: "The assessment did not match the requirement." },
  INVALID_FINDING_EVIDENCE: { ar: "تعذر التحقق من أدلة التقييم.", en: "The assessment evidence could not be validated." },
  SEMANTIC_VERIFICATION_FAILED: { ar: "لم تؤكد المراجعة أن الأدلة تدعم التقييم.", en: "Review did not confirm that the evidence supports the assessment." },
  NOT_MATERIAL: { ar: "رأت المراجعة أن الملاحظة لا تمثل فجوة تنظيمية.", en: "Review judged the remark not to be a regulatory gap." },
  REVIEWER_DISPUTED: { ar: "لم يمكن تأكيد النتيجة بدرجة كافية، فتحتاج إلى مراجعة مسؤول الالتزام.", en: "The conclusion could not be confirmed with sufficient certainty, so it needs compliance officer review." },
  OFFICIAL_CONFIRMATION_REQUIRED: { ar: "يلزم التحقق من سريان المستند أو نطاقه من مصدر رسمي قبل الحكم عليه.", en: "The document's validity or scope must be confirmed from an official source before it can be judged." },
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
  CLAUSE_SOURCE_UNCONFIRMED: { ar: "لم يتأكد أن المعلومة المستخرجة مدعومة بنص المستند.", en: "The extracted statement could not be confirmed from its source document." },
  NO_DOCUMENT_EVIDENCE: { ar: "لم يُعثر على أدلة في المستند.", en: "No evidence was found in the document." },
  ABSENCE_REVIEW_INCOMPLETE: { ar: "تعذر إثبات غياب المتطلب من النص المستخرج الكامل أو تحديد ارتباطه بمستند واحد.", en: "Absence could not be established from the complete extracted text or scoped to a single document." },
  CONTEXT_LIMIT_EXCEEDED: { ar: "حجم المحتوى يتجاوز الحد المسموح للتقييم الآلي.", en: "The content is too long for automated assessment." },
  ASSESSMENT_VALIDATION_FAILED: { ar: "تعذر الحصول على تقييم آلي صالح.", en: "A valid automated assessment could not be produced." },
};
const modelFailure = { ar: "تعذر إكمال التقييم بسبب خطأ تقني في خدمة النموذج.", en: "The assessment could not be completed: the model service failed." };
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

const outcomeTitles: Record<Outcome, { ar: string; en: string }> = {
  gap: { ar: "تم تقييمها: توجد فجوة", en: "Assessed: gap found" },
  technical_failure: { ar: "لم تُقيَّم: خطأ تقني", en: "Not assessed: technical failure" },
  evidence_invalid: { ar: "غير محسومة: تعذر التحقق من الأدلة", en: "Unresolved: evidence failed validation" },
  verifier_rejected: { ar: "غير محسومة: خالفت المراجعة التفسير", en: "Unresolved: reviewer disagreed with the interpretation" },
  grounding_unconfirmed: { ar: "مراجعة يدوية: لم يتأكد الأساس التنظيمي", en: "Manual review: regulatory basis not confirmed" },
  insufficient_evidence: { ar: "غير محسومة: أدلة غير كافية", en: "Unresolved: insufficient evidence" },
  input_unavailable: { ar: "لم تُقيَّم: مدخلات غير متاحة", en: "Not assessed: input not available" },
  input_too_long: { ar: "لم تُقيَّم: المحتوى أطول من الحد", en: "Not assessed: content too long" },
  unsupported_document: { ar: "تتطلب مراجعة يدوية", en: "Requires manual review" },
  not_material: { ar: "لم تُعدّ فجوة تنظيمية بعد المراجعة", en: "Reviewer judged this not a regulatory gap" },
  officer_review: { ar: "تحتاج إلى مراجعة مسؤول الالتزام", en: "Needs officer review" },
  compliant: { ar: "تم تقييمها: مستوفاة", en: "Assessed: met" },
  not_applicable: { ar: "غير منطبقة", en: "Not applicable" },
};

/** Turns a code such as "R1:contract:NO_EXTRACTED_CLAUSES" into a sentence. */
export function describeLimitation(
  limitation: string,
  language: "ar" | "en",
  html = true,
  /** In the PDF: requirement text by ID, so no internal ID is printed */
  names?: Map<string, string>,
): string {
  const t: Record<string, string> = labels[language];
  const parts = limitation.split(":");
  const leading = parts[0] in limitationMessages;
  const code = leading ? parts[0] : parts[parts.length - 1];
  const message = limitationMessages[code] ?? unresolvedReasons[code]
    ?? (code.startsWith("MODEL_") ? modelFailure : undefined);
  if (!message) return unknownLimitation[language];

  // Codes are either CODE[:document or requirement] or requirement:document:CODE.
  const context = leading ? parts.slice(1) : parts.slice(0, -1);
  const documentIndex = context.findIndex((part) => ["contract", "risk_assessment", "commercial_registration", "practice_license"].includes(part));
  const documentName = documentIndex >= 0 ? t[context[documentIndex]] : "";
  const requirement = (documentIndex >= 0 ? context.slice(0, documentIndex) : context).join(":").replace(/^F-/, "");
  const named = names && requirement ? names.get(requirement) : undefined;
  const shown = names ? (named ? (named.length > 120 ? `${named.slice(0, 119)}…` : named) : "") : requirement;
  const scope = shown
    ? `${t.requirement} ${html ? `<bdi>${escape(shown)}</bdi>` : shown}${documentName ? ` (${documentName})` : ""}`
    : documentName;
  const count = code === "FAILED_QUERIES" ? context[documentIndex + 1] : undefined;
  const sentence = count ? `${message[language]} (${html ? escape(count) : count})` : message[language];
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
  return [source.regulation_title, source.article_label, pages && `${pageLabel} ${pages}`].filter(Boolean).map((part) => `<bdi>${escape(part!)}</bdi>`).join(" · ");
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

function madeByLine(report: ComplianceReport): string {
  const t = labels[report.language];
  const made = report.made_by;
  if (!made) return "";
  const line = made.mode === "selective"
    ? t.madeSelective.replace("{retried}", String(made.retried)).replace("{carried}", String(made.carried)).replace("{from}", String(made.from_version))
    : t.madeFull;
  return `<p><small>${line}</small></p>`;
}

/** "Priority · High", or that the officer still has to decide it. */
function priority(language: "ar" | "en", value: Finding["severity"], review: boolean): string {
  const t = labels[language];
  if (value) return `${t.priority} · ${t[value]}`;
  return review ? `${t.priority} · ${t.severityReview}` : "";
}

/** Each check the review made, with the reason for any that failed. */
function checkList(finding: Finding, language: "ar" | "en"): string {
  const t = labels[language];
  const checks = finding.verification?.checks;
  if (!checks?.length) return "";
  const items = checks.map((item) => {
    const result = item.result === "failed" ? t.failedCheck : t[item.result];
    // A code, not a sentence, when code itself rejected the evidence.
    const reason = item.reason && item.check === "evidence" ? describeLimitation(item.reason, language, false) : item.reason;
    return `<li>${t[`check_${item.check}`]}: ${result}${reason ? ` — ${textLines(reason)}` : ""}</li>`;
  }).join("");
  return `<h3>${t.checks}</h3><ul>${items}</ul>`;
}

/** One short entry in the key findings or unresolved sections. */
function summaryItem(finding: Finding, meta: string, body: string): string {
  return `<div class="item"><small>${meta}</small><strong>${textLines(finding.requirement)}</strong><p>${textLines(body)}</p></div>`;
}

function keyFindingsSection(report: ComplianceReport): string {
  const t = labels[report.language];
  const items = gapsBySeverity(report.findings).map((f) => summaryItem(f, [t[f.document_type], t[f.status], priority(report.language, f.severity, needsSeverityReview(f))].filter(Boolean).join(" · "), f.gap ?? f.observation));
  return items.length ? `<section><h2>${t.keyFindings} (${items.length})</h2>${items.join("")}</section>` : "";
}

/** Unconfirmed potential concerns, kept apart from the confirmed gaps above. */
function potentialConcernsSection(report: ComplianceReport, results: RequirementResult[]): string {
  const t = labels[report.language];
  const r = officerReviewLabels[report.language];
  const items = results.flatMap((result) => result.assessments).flatMap((item) => {
    const review = officerReviewOf(item.finding, item.outcome, item.reasonCode, report.language);
    if (!review || !item.finding) return [];
    const meta = [item.document ? t[item.document] : t.noDocument, r.status,
      review.proposedSeverity ? `${r.proposedSeverity}: ${r.severity[review.proposedSeverity]}` : ""].filter(Boolean).join(" · ");
    return [summaryItem(item.finding, meta, review.concern)];
  });
  return items.length ? `<section><h2>${r.section} (${items.length})</h2><p>${r.note}</p>${items.join("")}</section>` : "";
}

/** The concern, its unconfirmed severity, why it needs review and what to do. */
function officerReviewBlock(review: OfficerReview, language: "ar" | "en"): string {
  const r = officerReviewLabels[language];
  return [
    `<h3>${r.concern}</h3><p>${textLines(review.concern)}</p>`,
    review.context ? `<p>${textLines(review.context)}</p>` : "",
    review.proposedSeverity ? `<p><strong>${r.proposedSeverity}:</strong> ${r.severity[review.proposedSeverity]}</p>` : "",
    `<h3>${r.why}</h3>${review.reasons.map((reason) => `<p>${textLines(reason)}</p>`).join("")}`,
    `<h3>${r.action}</h3><p>${textLines(review.action)}</p>`,
  ].join("");
}

/** Every requirement, listed once under what happened to it. */
function coverageSection(report: ComplianceReport, results: RequirementResult[]): string {
  const t = labels[report.language];
  // What needs a person has its own section below.
  const groups = OUTCOMES.filter((outcome) => outcome !== "unsupported_document").map((outcome) => {
    const items = results.filter((result) => result.outcome === outcome).map((result) => {
      const documents = result.assessments
        .map((item) => (item.document ? t[item.document] : t.noDocument))
        .join(report.language === "ar" ? "، " : ", ");
      const partly = [
        !result.complete && outcome === "gap" ? ` · ${t.partly}` : "",
        result.manualReview ? ` · ${t.alsoManual}` : "",
      ].join("");
      return `<div class="item"><small>${documents}${partly}</small><p>${textLines(result.requirement)}</p></div>`;
    });
    return items.length ? `<h3>${outcomeTitles[outcome][report.language]} (${items.length})</h3>${items.join("")}` : "";
  });
  const rejected = report.coverage?.rejected_requirements ?? [];
  if (rejected.length) {
    groups.push(`<h3>${t.rejectedExtracted} (${rejected.length})</h3>${rejected.map((item) => `<div class="item"><p>${textLines(item)}</p></div>`).join("")}`);
  }
  const { concluded, applicable } = coverageSummary(results);
  return `<section><h2>${t.coverage}</h2><p>${t.concluded}: ${concluded} ${t.of} ${applicable}</p><p>${t.notFull}</p>${groups.join("")}</section>`;
}

function manualReviewSection(report: ComplianceReport, results: RequirementResult[]): string {
  const t = labels[report.language];
  const manual = results.filter((result) => result.manualReview);
  if (!manual.length) return "";
  const items = manual.filter((result) => result.outcome === "unsupported_document").map((result) =>
    `<div class="item"><p>${textLines(result.requirement)}</p><p><strong>${t.requiredDocument}:</strong> ${t.outsideTypes}</p><p><strong>${t.whyNot}:</strong> ${t.noUpload}</p></div>`);
  // Listed once above with their assessed part; only referred to here.
  const partly = manual.filter((result) => result.outcome !== "unsupported_document")
    .map((result) => `<li>${textLines(result.requirement)}</li>`);
  return `<section><h2>${t.manualReview} (${manual.length})</h2>${items.join("")}${partly.length ? `<p>${t.partlyManual}:</p><ul>${partly.join("")}</ul>` : ""}</section>`;
}

export function reportTemplate(input: ComplianceReport, plan?: RemediationPlan): string {
  // Versions saved earlier can carry internal IDs in their prose.
  const report = {
    ...input,
    findings: input.findings.map((f) => ({ ...f, observation: withoutIds(f.observation), gap: f.gap && withoutIds(f.gap) })),
  };
  const t = labels[report.language];
  if (plan && report.incomplete) throw new Error("INCOMPLETE_ASSESSMENT");
  const title = plan ? t.plan : report.incomplete ? t.incompleteTitle : t.analysis;
  const status = plan ? t[plan.status] : report.incomplete ? t.incompleteStatus : t.review;
  const sections: string[] = [];
  if (plan) {
    const followUp = planFollowUp(requirementResults(report.findings, report.coverage, report.limitations));
    if ((!plan.recommendations.length && !followUp.length) || !plan.summary.trim()) throw new Error("INCOMPLETE_REMEDIATION_PLAN");
    for (const item of plan.recommendations) {
      const finding = report.findings.find((f) => f.finding_id === item.finding_id);
      if (!finding) throw new Error("UNKNOWN_PLAN_FINDING");
      const refs = item.regulation_chunk_ids.map((id) => {
        const source = finding.regulation_evidence.find((entry) => entry.chunk_id === id);
        if (!source) throw new Error("UNKNOWN_PLAN_REFERENCE");
        return sourceReference(source, t.page);
      });
      sections.push(`<section><div class="lead"><h2>${textLines(finding.requirement)}</h2><p class="meta">${t[finding.document_type]} · ${priority(report.language, item.priority, true)}</p><h3>${t.action}</h3><p>${textLines(item.action)}</p></div><h3>${t.rationale}</h3><p>${textLines(item.rationale)}</p><h3>${t.sources}</h3><p>${refs.join("<br>")}</p></section>`);
    }
    if (followUp.length) {
      const labels = followUpLabels[report.language];
      sections.push(`<h2 class="part">${labels.title} (${followUp.length})</h2>`);
      for (const item of followUp) {
        const docs = item.evidenceDocuments.map((doc) => t[doc]).join(" · ");
        sections.push(`<section><h2>${textLines(item.requirement)}</h2>${docs ? `<p>${docs} — ${labels.evidence}</p>` : ""}${item.manualReview ? `<p>${labels.manual}</p>` : ""}${item.confirmSource ? `<p>${labels.grounding}</p>` : ""}${item.decisionDocuments.length ? `<p>${item.decisionDocuments.map((doc) => t[doc]).join(" · ")} — ${labels.decision}</p>` : ""}${item.confirmationDocuments.length ? `<p>${item.confirmationDocuments.map((doc) => t[doc]).join(" · ")} — ${labels.confirmation}</p>` : ""}</section>`);
      }
    }
  } else {
    const results = requirementResults(report.findings, report.coverage, report.limitations);
    // Limitations name a requirement by its text, never by its internal ID.
    const requirementNames = new Map(results.map((result) => [result.requirementId, result.requirement]));
    // Placeholders for what was not assessed are listed under coverage only.
    const detailed = new Set(results.flatMap((result) => result.assessments)
      // Unconfirmed requirements are detailed too, so their source text is there.
      .filter((item) => ASSESSED_OUTCOMES.includes(item.outcome) || item.outcome === "grounding_unconfirmed")
      .map((item) => item.finding?.finding_id));
    sections.push(keyFindingsSection(report), potentialConcernsSection(report, results), coverageSection(report, results.filter((r) => !isClauseReview(r.requirementId))), manualReviewSection(report, results), `<h2 class="part">${t.findings}</h2>`);
    const assessmentOf = new Map(results.flatMap((result) => result.assessments)
      .map((item) => [item.finding?.finding_id, item] as const));
    for (const f of report.findings.filter((item) => detailed.has(item.finding_id))) {
      const assessed = assessmentOf.get(f.finding_id);
      const review = assessed ? officerReviewOf(f, assessed.outcome, assessed.reasonCode, report.language) : null;
      const quotes = (f.absence_review ? [] : f.document_evidence).map((e) => `<blockquote><small>${t[e.document_type]} · ${t.page} ${e.page}</small><p>${textLines(e.text)}</p></blockquote>`);
      if (f.absence_review) quotes.push(`<p>${report.language === "ar" ? "استند الفحص إلى مراجعة النص المستخرج من جميع الصفحات، ولا يوجد اقتباس لبند غير وارد." : "The check reviewed the extracted text of all pages; there is no quotation of an absent provision."}</p>`);
      const refs = f.regulation_evidence.map((e) => `<blockquote><small>${sourceReference(e, t.page)}</small><p>${textLines(e.text)}</p></blockquote>`);
      const verification = verificationOf(f, report.limitations);
      const rejected = verification?.status === "rejected";
      const warning = rejected ? `<h3>${t.unverified}</h3><p>${t.unverifiedNote}</p>${verification.reason && !verification.checks ? `<p><strong>${t.verifierReason}:</strong> ${textLines(verification.reason)}</p>` : ""}` : "";
      sections.push(`<section><div class="lead"><small>${t[f.document_type]}</small><h2>${textLines(f.requirement)}</h2><p class="meta">${review ? officerReviewLabels[report.language].status : [t[f.status], priority(report.language, f.severity, needsSeverityReview(f))].filter(Boolean).join(" · ")}</p>${review ? "" : `<p>${textLines(f.observation)}</p>`}</div>${review ? officerReviewBlock(review, report.language) : `${f.gap ? `<h3>${t.gap}</h3><p>${textLines(f.gap)}</p>` : ""}${warning}${checkList(f, report.language)}`}${quotes.length ? `<h3>${t.documents}</h3>${quotes.join("")}` : ""}${refs.length ? `<h3>${t.sources}</h3>${refs.join("")}` : ""}</section>`);
    }
    if (report.limitations.length) sections.push(`<section><h2>${t.limits}</h2><ul>${report.limitations.map((limit) => `<li>${describeLimitation(limit, report.language, true, requirementNames)}</li>`).join("")}</ul></section>`);
  }
  // With a deterministic summary, the summary already is the statistics.
  const overview = plan ? "" : `${requestSection(report)}${report.summary_source === "llm" ? `<h3>${t.statistics}</h3><p>${textLines(report.statistics_summary)}</p>` : ""}`;
  return `<!doctype html><html lang="${report.language}" dir="${report.language === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${title}</title><style>
@page { size:A4; margin:20mm 18mm; @bottom-center { content: counter(page) ' / ' counter(pages); direction:ltr; unicode-bidi:bidi-override; font:9pt Arial; color:#526674 } }
body { margin:0; font:11pt/1.65 Arial,sans-serif; color:#183747; overflow-wrap:anywhere } header { border-bottom:3px solid #187b78; padding-bottom:12px } h1 { font-size:23pt; margin:6px 0 } h2 { font-size:15pt; margin:4px 0 } h3 { font-size:11pt; margin:9px 0 2px } h1,h2,h3,small { break-after:avoid } section { border-top:1px solid #d2ddde; margin-top:16px; padding-top:12px } p { margin:3px 0; white-space:pre-wrap; orphans:2; widows:2 } small,.meta { color:#425f6a } blockquote { margin:5px 0; border-inline-start:2px solid #87afad; padding-inline-start:10px } .line { display:block } li .line { display:inline } .lead { break-inside:avoid } blockquote small { display:block } .item { break-inside:avoid; margin-top:10px } .item small { display:block } .part { margin-top:20px } .banner { border:2px solid #b45309; border-radius:4px; padding:8px 12px; margin:12px 0; font-weight:bold } header + section, .part + section { border-top:0; margin-top:0 } table { border-collapse:collapse; width:100%; margin:6px 0; break-inside:avoid } th,td { border:1px solid #d2ddde; padding:3px 8px; text-align:start; vertical-align:top }
</style></head><body><header><strong>TIBYAN</strong><h1>${title}</h1><p>${status}${report.request?.title ? ` · ${t.request}: <bdi>${escape(report.request.title)}</bdi>` : ""}</p><small>${t.date} · <bdi>${escape(riyadhTime(report.generated_at, report.language))}</bdi></small></header>${plan ? "" : madeByLine(report)}${report.incomplete ? `<p class="banner">${t.incompleteBanner}</p>` : ""}${overview}<h3>${t.summary}</h3><p>${textLines(plan?.summary ?? report.executive_summary)}</p>${sections.join("")}</body></html>`;
}
