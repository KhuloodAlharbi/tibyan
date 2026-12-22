// Report generation against the REAL configured LLM, with made-up findings.
// Uses no database, storage or retrieval. --run sends paid requests.
//
//   node backend/scripts/report-integration-test.mjs                 (dry run)
//   node backend/scripts/report-integration-test.mjs --run           (Arabic)
//   ... --run --language en        English instead
//   ... --run --verify             also run the LLM verification step
//   ... --run --out some/folder    where to save the PDF
//
// Reads LLM_API_KEY (required), LLM_BASE_URL and LLM_MODEL from the shell's
// environment. It does not load .env files and never prints the key.

import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { loadBackendTs } from "./load-backend-ts.mjs";

const { values: options } = parseArgs({
  options: {
    run: { type: "boolean", default: false },
    verify: { type: "boolean", default: false },
    language: { type: "string", default: "ar" },
    out: { type: "string", default: join(tmpdir(), "tibyan-report-test") },
  },
});
const { language } = options;
if (language !== "ar" && language !== "en") throw new Error("--language must be ar or en");
process.env.REPORT_LLM_VERIFICATION_ENABLED = String(options.verify);

// ---- synthetic findings ------------------------------------------------------

const TEXT = {
  ar: {
    title: "إسناد خدمة الدعم الفني (بيانات اختبارية)",
    provider: "شركة المزود التجريبية",
    regulation: "لائحة تجريبية للإسناد",
    article: "المادة الخامسة",
    regulationText: "يجب أن ينص العقد على حق البنك في التدقيق على أعمال مقدم الخدمة.",
    rows: [
      ["contract", "non_compliant", "high", "حق البنك والبنك المركزي في التدقيق على مقدم الخدمة", "لا يوجد بند يمنح حق التدقيق."],
      ["contract", "partially_compliant", "medium", "خطة استمرارية الأعمال وإنهاء العقد", "يذكر العقد الإنهاء دون خطة لنقل الخدمة."],
      ["risk_assessment", "non_compliant", "low", "تحديد مالك لكل خطر", "لا يحدد تقييم المخاطر مالكاً لبعض المخاطر."],
      ["commercial_registration", "compliant", null, "سريان السجل التجاري", null],
      ["risk_assessment", "insufficient_evidence", null, "تقييم مخاطر التركز لدى مقدم الخدمة", null],
      ["practice_license", "not_applicable", null, "ترخيص مزاولة نشاط منظم", null],
    ],
  },
  en: {
    title: "Technical support outsourcing (test data)",
    provider: "Test Provider Co",
    regulation: "Test outsourcing rules",
    article: "Article Five",
    regulationText: "The contract must give the bank the right to audit the provider's work.",
    rows: [
      ["contract", "non_compliant", "high", "Audit rights of the bank and the central bank", "No clause grants audit rights."],
      ["contract", "partially_compliant", "medium", "Business continuity and exit plan", "Termination is covered without a transfer plan."],
      ["risk_assessment", "non_compliant", "low", "A named owner for every risk", "Some risks have no owner."],
      ["commercial_registration", "compliant", null, "Valid commercial registration", null],
      ["risk_assessment", "insufficient_evidence", null, "Concentration risk assessment of the provider", null],
      ["practice_license", "not_applicable", null, "Licence for a regulated activity", null],
    ],
  },
}[language];

const findings = TEXT.rows.map(([documentType, status, severity, requirement, gap], index) => ({
  finding_id: `F-TEST-${index + 1}`,
  requirement_id: `TEST-${index + 1}`,
  requirement,
  document_type: documentType,
  status,
  severity,
  observation: gap ?? requirement,
  gap,
  document_evidence: [{
    document_type: documentType, document_ref: `TEST/${documentType}`, page: 1, text: gap ?? requirement, boxes: [],
  }],
  regulation_evidence: [{
    chunk_id: `TEST-CHUNK-${index + 1}`, regulation_id: "TEST-REG", regulation_title: TEXT.regulation,
    article_label: TEXT.article, page_start: 1, page_end: 1, official_source_url: null, text: TEXT.regulationText,
  }],
}));

const state = {
  run_id: "integration-test",
  input: { request_id: "REQ-1", language },
  status: "generating_report",
  request: {
    requestTitle: TEXT.title, providerName: TEXT.provider,
    requestDate: "2026-01-01", submittedAt: "2026-01-01T08:00:00Z",
  },
  documents: ["contract", "risk_assessment", "commercial_registration", "practice_license"]
    .map((type) => ({ document_type: type, status: "ready", pages_read: 1, reason: null })),
  findings,
  recommendations: [],
  limitations: [],
  errors: [],
};

// ---- run ---------------------------------------------------------------------

loadBackendTs();
const { buildSummaryInput } = await import("../compliance-agent/assessment/summarizer.ts");
const { generateReport } = await import("../compliance-agent/nodes/generate-report.ts");

console.log(`Model:          ${process.env.LLM_MODEL || "gpt-4o-mini (default)"}`);
console.log(`Base URL:       ${process.env.LLM_BASE_URL ? "set by LLM_BASE_URL" : "api.openai.com (default)"}`);
console.log(`API key:        ${process.env.LLM_API_KEY ? "set" : "NOT SET"}`);
console.log(`Language:       ${language}`);
console.log(`Verification:   ${options.verify ? "on" : "off"}`);
console.log(`Summary input:  ${JSON.stringify(buildSummaryInput(findings, language, false)).length} characters`);
console.log(`Requests:       at most ${options.verify ? 4 : 2}`);

if (!options.run) {
  console.log("\nDry run: nothing was sent. Add --run to call the model.");
  process.exit(0);
}
if (!process.env.LLM_API_KEY) {
  console.error("\nSet LLM_API_KEY in this shell first. Nothing was sent.");
  process.exit(1);
}

// Show each request's outcome. From an error reply, only short identifiers are
// printed: the message can repeat parts of the request or the key.
const realFetch = globalThis.fetch;
let requests = 0;
globalThis.fetch = async (url, init) => {
  const number = ++requests;
  const kind = JSON.parse(init.body).response_format?.json_schema?.name ?? "chat";
  const started = Date.now();
  const elapsed = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;
  let response;
  try {
    response = await realFetch(url, init);
  } catch (error) {
    console.log(`  request ${number} (${kind}): no response after ${elapsed()}`);
    throw error;
  }
  let details = "";
  if (!response.ok) {
    const body = await response.clone().json().catch(() => null);
    details = ["code", "type", "param"]
      .filter((key) => /^[\w.[\]-]{1,60}$/.test(body?.error?.[key] ?? "") && !/^(sk|dapi)/.test(body.error[key]))
      .map((key) => ` ${key}=${body.error[key]}`)
      .join("");
  }
  console.log(`  request ${number} (${kind}): HTTP ${response.status} in ${elapsed()}${details}`);
  return response;
};

console.log("\nSending...");
const result = await generateReport(state);
const { report } = result;
if (!report) {
  console.error(`\nNo report: ${result.errors?.join(", ")}`);
  process.exit(1);
}

console.log(`\nSummary source: ${report.summary_source}`);
console.log(`Summary error:  ${report.summary_error ?? "none"}`);
console.log(`Requests sent:  ${requests}`);
console.log(`\n${report.executive_summary}\n`);

const folder = resolve(options.out);
mkdirSync(folder, { recursive: true });
const name = `report-${language}${options.verify ? "-verified" : ""}`;
writeFileSync(join(folder, `${name}.json`), JSON.stringify(report, null, 2), "utf8");
if (result.report_pdf) {
  writeFileSync(join(folder, `${name}.pdf`), result.report_pdf);
  console.log(`Saved: ${join(folder, `${name}.pdf`)}`);
} else {
  console.log(`PDF failed: ${result.errors?.join(", ")} (needs Chrome or Edge, or COMPLIANCE_CHROME_PATH)`);
}
// Exit code 2: the report was made, but without the model's summary.
process.exitCode = report.summary_source === "llm" && result.report_pdf ? 0 : 2;
