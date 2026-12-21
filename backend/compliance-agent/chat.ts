// The compliance conversation of a request. Results are read from the saved
// analyses: nothing is copied into chat messages.

import "server-only";

import { query } from "../db";
import { chunkLayouts } from "../qa/search";
import type { AnalysisCard, ComplianceThread, FindingEvidence, Processing } from "./chat-types";
import { coverageSummary, isPartial, requirementResults, verificationOf } from "./coverage";
import { activatedAt, checkReadiness, workerEnabled } from "./readiness";
import { describeLimitation } from "./report-template";
import type { Analysis } from "./repository";
import { AssessmentContextSchema, type Finding, FindingSchema, needsSeverityReview, withoutIds } from "./schemas";

type Language = "ar" | "en";
type Layouts = Awaited<ReturnType<typeof chunkLayouts>>;

/** One conversation per open (or already assessed) request. Safe to repeat. */
export async function ensureComplianceChats() {
  await query(
    `INSERT INTO chat_conversations (id, kind, request_id)
     SELECT gen_random_uuid(), 'compliance', r.request_id FROM requests r
     WHERE r.request_status IN ('Pending Review', 'Needs Adjustment')
        OR EXISTS (SELECT 1 FROM compliance_analysis a WHERE a.request_id = r.request_id)
     ON CONFLICT (request_id) WHERE kind = 'compliance' DO NOTHING`,
  );
}

function findingEvidence(finding: Finding, limitations: string[], language: Language, layouts: Layouts): FindingEvidence {
  const verification = verificationOf(finding, limitations);
  return {
    verification: {
      status: verification?.status ?? "unknown",
      summary: verification?.status === "rejected" && verification.reason_code
        ? describeLimitation(verification.reason_code, language, false)
        : null,
      reason: verification?.reason ?? null,
      checks: (verification?.checks ?? []).map((item) => ({
        ...item,
        reason: item.reason && item.check === "evidence"
          ? describeLimitation(item.reason, language, false)
          : item.reason,
      })),
    },
    documents: finding.document_evidence.map((item) => ({
      ref: item.document_ref,
      page: item.page,
      text: item.text,
      boxes: item.boxes,
      scope: item.scope ?? "clause",
    })),
    regulations: finding.regulation_evidence.map((item) => ({
      id: item.chunk_id,
      title: item.regulation_title,
      article: item.article_label,
      articleNumber: item.article_number ?? null,
      pageStart: item.page_start,
      pageEnd: item.page_end,
      url: /^https?:\/\//i.test(item.official_source_url ?? "") ? item.official_source_url : null,
      text: item.text,
      file: layouts.get(item.chunk_id)?.file ?? null,
      regions: layouts.get(item.chunk_id)?.regions ?? [],
    })),
  };
}

export function analysisCard(row: Analysis, language: Language, layouts: Layouts = new Map()): AnalysisCard {
  const context = row.assessment_context
    ? AssessmentContextSchema.safeParse(row.assessment_context).data
    : undefined;
  const findings = FindingSchema.array().safeParse(row.findings).data ?? [];
  const limitations = context?.limitations ?? [];
  const results = requirementResults(findings, context?.coverage, limitations);
  return {
    coverage: coverageSummary(results),
    retryTasks: isPartial(row) ? context?.retry?.tasks.length ?? 0 : 0,
    origin: row.analysis_version > 1 ? context?.made_by ?? { mode: "full", fallback: null } : null,
    analysisId: row.analysis_id,
    version: row.analysis_version,
    reportReady: row.analysis_report_path !== null,
    status: row.analysis_status,
    partial: isPartial(row),
    at: new Date(row.generated_at ?? row.created_at).toISOString(),
    requirements: results.map((result) => ({
      ...result,
      assessments: result.assessments.map(({ document, outcome, finding, reasonCode }) => ({
        document,
        outcome,
        status: finding?.status ?? null,
        severity: finding?.severity ?? null,
        severityReview: finding ? needsSeverityReview(finding) : false,
        proposedSeverity: finding?.verification?.proposed_severity ?? null,
        detail: reasonCode && outcome !== "verifier_rejected" && outcome !== "evidence_invalid"
          ? describeLimitation(reasonCode, language, false)
          : withoutIds(finding?.gap ?? finding?.observation ?? ""),
        observation: finding?.gap && finding.observation !== finding.gap ? withoutIds(finding.observation) : null,
        evidence: finding ? findingEvidence(finding, limitations, language, layouts) : null,
      })),
    })),
    rejected: context?.coverage?.rejected_requirements ?? [],
    documentIssues: (context?.coverage?.document_issues ?? []).map((item) => ({
      document: item.document_type,
      issues: item.issues,
    })),
    limitations: limitations.map((item) => describeLimitation(item, language, false)),
  };
}

/** Whether the worker will assess this request by itself. */
async function isAutomatic(requestId: string) {
  const since = activatedAt();
  if (!workerEnabled() || !since) return false;
  const rows = await query("SELECT 1 FROM requests WHERE request_id = $1 AND submitted_at >= $2", [requestId, since]);
  return rows.length > 0;
}

/** Before the first result: what the documents are waiting for. */
async function processing(requestId: string): Promise<Processing> {
  const automatic = await isAutomatic(requestId);
  try {
    const readiness = await checkReadiness(requestId, false);
    return readiness.state === "ready"
      ? { state: "queued", reasons: [], automatic }
      : { state: readiness.state, reasons: readiness.state === "not_ready" ? readiness.reasons : [], automatic };
  } catch (error) {
    console.error(`[compliance] readiness of ${requestId}: ${error instanceof Error ? error.name : "unknown"}`);
    return { state: "unavailable", reasons: [], automatic };
  }
}

/** The request of a compliance conversation, or null for any other chat. */
export async function complianceRequest(chatId: string) {
  const [row] = await query<{ request_id: string }>(
    "SELECT request_id FROM chat_conversations WHERE id = $1 AND kind = 'compliance'",
    [chatId],
  );
  return row?.request_id ?? null;
}

export async function complianceThread(chatId: string, language: Language): Promise<ComplianceThread | null> {
  const requestId = await complianceRequest(chatId);
  if (!requestId) return null;
  const rows = await query<Analysis>(
    "SELECT * FROM compliance_analysis WHERE request_id = $1 ORDER BY analysis_version",
    [requestId],
  );
  const chunkIds = rows.flatMap((row) =>
    (FindingSchema.array().safeParse(row.findings).data ?? []).flatMap((finding) =>
      finding.regulation_evidence.map((item) => item.chunk_id),
    ),
  );
  // Without them the passages still show as text, just not on the PDF.
  const layouts: Layouts = await chunkLayouts([...new Set(chunkIds)]).catch(() => new Map());
  return {
    chatId,
    results: rows.map((row) => analysisCard(row, language, layouts)),
    processing: rows.length ? null : await processing(requestId),
  };
}

/** Clears the unread mark up to this version. Shared by everyone: no accounts. */
export async function markViewed(chatId: string, version: number) {
  await query(
    `UPDATE chat_conversations c SET viewed_version = greatest(coalesce(c.viewed_version, 0), $2::int)
     WHERE c.id = $1 AND c.kind = 'compliance' AND EXISTS (
       SELECT 1 FROM compliance_analysis a
       WHERE a.request_id = c.request_id AND a.analysis_version = $2::int AND a.analysis_status = 'completed')`,
    [chatId, version],
  );
}
