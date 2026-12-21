import { execFile } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { type RemediationPlan, reportTemplate } from "./report-template";
import type { ComplianceReport } from "./schemas";

async function chromeExecutable(): Promise<string> {
  if (process.env.COMPLIANCE_CHROME_PATH) return process.env.COMPLIANCE_CHROME_PATH;
  const candidates = process.platform === "win32" ? [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ] : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
  for (const path of candidates) {
    try { await access(path); return path; } catch { /* Try the next installed browser. */ }
  }
  throw new Error("PDF_BROWSER_UNAVAILABLE");
}

/** Print the report, or a supplied remediation plan snapshot, to an A4 PDF. */
export async function renderReportPdf(report: ComplianceReport, plan?: RemediationPlan): Promise<Buffer> {
  const html = reportTemplate(report, plan);
  const browser = await chromeExecutable();
  const directory = await mkdtemp(join(tmpdir(), "tibyan-report-"));
  try {
    const input = join(directory, "report.html");
    const output = join(directory, "report.pdf");
    await writeFile(input, html, { mode: 0o600 });
    await promisify(execFile)(browser, [
      "--headless", "--disable-background-networking", "--disable-sync", "--disable-extensions", "--no-first-run", "--no-pdf-header-footer",
      "--host-resolver-rules=MAP * ~NOTFOUND", `--user-data-dir=${join(directory, "profile")}`,
      `--print-to-pdf=${output}`, pathToFileURL(input).href,
    ], { windowsHide: true, timeout: 60_000 });
    const pdf = await readFile(output);
    if (pdf.toString("ascii", 0, 5) !== "%PDF-") throw new Error("INVALID_PDF");
    return pdf;
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
