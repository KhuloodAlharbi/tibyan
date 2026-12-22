// The assessment of a request, as its page shows it. Results are read from the
// saved analyses.

import "server-only";

import { z } from "zod";

import { query } from "../db";
import { chunkLayouts } from "../qa/search";
import type { AnalysisCard, ComplianceThread, FindingEvidence, Processing } from "./chat-types";
import { VERSION_COLUMNS } from "./checkpoint";
import { coverageSummary, isPartial, requirementResults, verificationOf } from "./coverage";
import { officerReviewOf } from "./officer-review";
import { type Progress, progressOf } from "./progress";
import { activatedAt, checkReadiness, workerEnabled } from "./readiness";
import { describeLimitation } from "./report-template";
import type { Analysis } from "./repository";
import { retrievalBaseUrl } from "./retry-state";
import {
  AssessmentContextSchema,
  type Finding,
  FindingSchema,
  needsSeverityReview,
  type RegulationEvidence,
  withoutIds,
} from "./schemas";
import { workerFailure } from "./worker-status";

type Language = "ar" | "en";
type Layouts = Awaited<ReturnType<typeof chunkLayouts>>;

/** The others repeat what a requirement's own result already says. */
const NOTE_CODES = [
  "PAGES_NEED_REVIEW",
  "REGULATORY_REQUIREMENT_EXTRACTION_ISSUES",
  "DOCUMENT_RETRIEVAL_ISSUES",
  "FAILED_QUERIES",
  "NO_REGULATORY_EVIDENCE",
];

function regulationCard(item: RegulationEvidence, layouts: Layouts): FindingEvidence["regulations"][number] {
  return {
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
  };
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
    documents: (finding.absence_review ? [] : finding.document_evidence).map((item) => ({
      ref: item.document_ref,
      page: item.page,
      text: item.text,
      boxes: item.boxes,
      scope: item.scope ?? "clause",
    })),
    regulations: finding.regulation_evidence.map((item) => regulationCard(item, layouts)),
  };
}

/** Longer than any analysis text takes to write, retries included */
const TEXT_PENDING_MS = 15 * 60_000;
/** A new run reports what it is doing well before this */
const START_MS = 2 * 60_000;

/** What the retrieval service is doing for this run. It counts its own work. */
async function serviceProgress(row: Analysis): Promise<Progress | null> {
  try {
    const run = encodeURIComponent(`${row.request_id}/v${row.analysis_version}`);
    const response = await fetch(`${retrievalBaseUrl()}/compliance/progress?run=${run}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1_500),
    });
    return response.ok ? ServiceProgressSchema.parse(await response.json()) : null;
  } catch {
    return null;
  }
}
const ServiceProgressSchema = z.object({
  phase: z.enum(["extracting_clauses", "retrieving"]),
  done: z.number(),
  total: z.number(),
});

/** Fills in what only this moment can tell about a running version. */
async function withProgress(card: AnalysisCard, row: Analysis): Promise<AnalysisCard> {
  if (card.status !== "running") return card;
  let progress = progressOf(row.request_id, row.analysis_version);
  if (progress?.phase === "extracting_clauses") progress = await serviceProgress(row) ?? progress;
  return {
    ...card,
    progress,
    interrupted: !progress && Date.now() - new Date(row.created_at).getTime() > START_MS,
  };
}

export function analysisCard(row: Analysis, language: Language, layouts: Layouts = new Map()): AnalysisCard {
  const context = row.assessment_context
    ? AssessmentContextSchema.safeParse(row.assessment_context).data
    : undefined;
  const findings = FindingSchema.array().safeParse(row.findings).data ?? [];
  const limitations = context?.limitations ?? [];
  const results = requirementResults(findings, context?.coverage, limitations);
  const pendingSince = context?.narrative_pending;
  // A crash while it was being written must not leave it pending for ever.
  const summaryPending = Boolean(pendingSince) && Date.now() - Date.parse(pendingSince!) < TEXT_PENDING_MS;
  return {
    summaryPending,
    progress: null,
    interrupted: false,
    coverage: coverageSummary(results),
    retryTasks: isPartial(row) ? context?.retry?.tasks.length ?? 0 : 0,
    origin: row.analysis_version > 1 ? context?.made_by ?? { mode: "full", fallback: null } : null,
    analysisId: row.analysis_id,
    version: row.analysis_version,
    reportReady: row.analysis_report_path !== null,
    status: row.analysis_status,
    partial: isPartial(row),
    retrievalFailed: context?.errors.some((code) => code.startsWith("RETRIEVAL_") || code === "INVALID_RETRIEVAL_RESPONSE") ?? false,
    at: new Date(row.generated_at ?? row.created_at).toISOString(),
    requirements: results.map((result) => ({
      ...result,
      sources: (context?.coverage?.not_assessed ?? [])
        .filter((item) => item.requirement_id === result.requirementId)
        .flatMap((item) => item.sources ?? [])
        .map((item) => regulationCard(item, layouts)),
      assessments: result.assessments.map(({ document, outcome, finding, reasonCode }) => {
        const review = officerReviewOf(finding, outcome, reasonCode, language);
        return {
        findingId: finding?.finding_id ?? null,
        document,
        outcome,
        status: finding?.status ?? null,
        severity: finding?.severity ?? null,
        severityReview: finding ? needsSeverityReview(finding) : false,
        proposedSeverity: finding?.verification?.proposed_severity ?? null,
        detail: review ? review.concern : reasonCode && outcome !== "verifier_rejected" && outcome !== "evidence_invalid"
          ? describeLimitation(reasonCode, language, false)
          : withoutIds(finding?.gap ?? finding?.observation ?? ""),
        observation: review ? review.context : finding?.gap && finding.observation !== finding.gap ? withoutIds(finding.observation) : null,
        evidence: finding ? findingEvidence(finding, limitations, language, layouts) : null,
        reasonCode,
        review,
        };
      }),
    })),
    rejected: context?.coverage?.rejected_requirements ?? [],
    documentIssues: (context?.coverage?.document_issues ?? []).map((item) => ({
      document: item.document_type,
      issues: item.issues,
    })),
    limitations: limitations.map((item) => describeLimitation(item, language, false)),
    notes: limitations
      .filter((item) => NOTE_CODES.includes(item.split(":")[0]))
      .map((item) => describeLimitation(item, language, false)),
    summary: context?.final_assessment ?? null,
    summaryFailed: context?.narrative_failed ?? (Boolean(pendingSince) && !summaryPending),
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

export async function complianceThread(requestId: string, language: Language): Promise<ComplianceThread> {
  const rows = await query<Analysis>(
    `SELECT ${VERSION_COLUMNS} FROM compliance_analysis WHERE request_id = $1 ORDER BY analysis_version`,
    [requestId],
  );
  const chunkIds = rows.flatMap((row) => [
    ...(FindingSchema.array().safeParse(row.findings).data ?? []).flatMap((finding) =>
      finding.regulation_evidence.map((item) => item.chunk_id),
    ),
    ...(row.assessment_context?.coverage?.not_assessed ?? []).flatMap((entry) =>
      (entry.sources ?? []).map((item) => item.chunk_id),
    ),
  ]);
  // Without them the passages still show as text, just not on the PDF.
  const layouts: Layouts = await chunkLayouts([...new Set(chunkIds)]).catch(() => new Map());
  const closed = await query(
    "SELECT 1 FROM requests WHERE request_id = $1 AND request_status IN ('Approved', 'Rejected')",
    [requestId],
  );
  const latest = rows.at(-1);
  const pendingWorkerFailure = !closed.length && workerEnabled() && workerFailure(requestId) &&
    (!latest || ["running", "waiting_for_documents"].includes(latest.analysis_status));
  return {
    requestId,
    closed: closed.length > 0,
    results: await Promise.all(rows.map((row) => withProgress(analysisCard(row, language, layouts), row))),
    processing: pendingWorkerFailure ? { state: "worker_retry", reasons: [], automatic: true }
      : rows.length ? null : await processing(requestId),
  };
}

/**
 * Clears the unread mark up to this version. Shared by everyone: no accounts.
 * The mark is kept in the request's (never listed) conversation row.
 */
export async function markViewed(requestId: string, version: number) {
  await query(
    `INSERT INTO chat_conversations (id, kind, request_id, viewed_version)
     SELECT gen_random_uuid(), 'compliance', a.request_id, a.analysis_version FROM compliance_analysis a
     WHERE a.request_id = $1 AND a.analysis_version = $2::int AND a.analysis_status = 'completed'
     ON CONFLICT (request_id) WHERE kind = 'compliance' DO UPDATE
       SET viewed_version = greatest(coalesce(chat_conversations.viewed_version, 0), EXCLUDED.viewed_version)`,
    [requestId, version],
  );
}

/** Requests with a completed assessment newer than the last one opened. */
export async function unreadRequests() {
  const rows = await query<{ request_id: string }>(
    `SELECT a.request_id FROM compliance_analysis a
     LEFT JOIN chat_conversations c ON c.request_id = a.request_id AND c.kind = 'compliance'
     WHERE a.analysis_status = 'completed'
     GROUP BY a.request_id, c.viewed_version
     HAVING max(a.analysis_version) > coalesce(c.viewed_version, 0)`,
  );
  return rows.map((row) => row.request_id);
}
