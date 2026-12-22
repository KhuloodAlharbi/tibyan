"use client";

import type {
  AnalysisCard,
  AssessmentCard,
  Processing,
  RequirementCard,
} from "@backend/compliance-agent/chat-types";
import { isClauseReview } from "@backend/compliance-agent/clause-review";
import { assessmentKey, REVIEW_GROUPS, reviewGroup } from "@backend/compliance-agent/coverage";
import { DOCUMENT_HEADINGS } from "@backend/compliance-agent/narrative-documents";
import { officerReviewLabels } from "@backend/compliance-agent/officer-review";
import type { DocumentType } from "@backend/compliance-agent/schemas";
import { FileText, Loader2, RotateCcw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AUTH_PRIMARY, Notice } from "@/components/auth/auth-ui";
import { ReviewRunning } from "@/components/brand/elements";
import { Button } from "@/components/ui/button";
import { useDocumentLabel } from "@/lib/document-label";
import { formatDate } from "@/lib/format";

import { AnswerText, type Marker } from "./answer-text";
import { AssessmentSteps } from "./assessment-steps";
import { cardHighlights, cardSources, Citations, type ShowEvidence, type ShowSources } from "./finding-evidence";

const BUBBLE =
  "section-light bg-card flex flex-col gap-4 rounded-2xl border px-5 py-5 shadow-sm";
const FOLD = "text-compliant-foreground cursor-pointer text-xs font-medium";
const BADGE = "rounded-full px-2.5 py-0.5 text-xs font-semibold";

/** One requirement's check against one document, as listed on the page. */
type Item = AssessmentCard & { key: string; requirement: RequirementCard };

/** The document excerpts, the regulation text and the review of one item. */
function Details({ item }: { item: Item }) {
  const t = useTranslations("assistant.compliance");
  const { evidence } = item;
  const regulations = evidence?.regulations ?? item.requirement.sources;
  const verification = evidence?.verification;
  const { review } = item;
  const labels = officerReviewLabels[useLocale() === "ar" ? "ar" : "en"];
  return (
    <details>
      <summary className={FOLD}>{t("result.details")}</summary>
      <div className="mt-2 flex flex-col gap-3 text-xs leading-6">
        {item.outcome === "gap" && <p dir="auto"><b>{t("result.reason")}: </b>{item.detail}</p>}
        {item.observation && <p dir="auto">{item.observation}</p>}
        {review && (
          <>
            <div className="flex flex-col gap-1">
              <b>{labels.why}</b>
              {review.reasons.map((reason) => <p key={reason} dir="auto">{reason}</p>)}
            </div>
            <div className="flex flex-col gap-1">
              <b>{labels.action}</b>
              <p dir="auto">{review.action}</p>
            </div>
          </>
        )}
        {!!evidence?.documents.length && (
          <div className="flex flex-col gap-1">
            <b>{t(verification?.status === "rejected" && !review ? "evidence.unverifiedDocuments" : "evidence.documents")}</b>
            {evidence.documents.map((quote, i) => (
              <blockquote key={i} dir="auto" className="text-muted-foreground max-h-40 overflow-y-auto border-s-2 ps-3 whitespace-pre-wrap">
                {quote.text}
              </blockquote>
            ))}
          </div>
        )}
        {regulations.length > 0 && (
          <div className="flex flex-col gap-1">
            <b>{t("evidence.regulations")}</b>
            {regulations.map((source) => (
              <details key={source.id}>
                <summary className={FOLD}>
                  <bdi>{[source.title, source.article ?? source.articleNumber].filter(Boolean).join(" · ")}</bdi>
                </summary>
                <blockquote dir="auto" className="text-muted-foreground mt-1 max-h-60 overflow-y-auto border-s-2 ps-3 whitespace-pre-wrap">
                  {source.text}
                </blockquote>
              </details>
            ))}
          </div>
        )}
        {!review && verification && (verification.reason || verification.checks.length > 0) && (
          <details>
            <summary className={FOLD}>{t("evidence.checks")}</summary>
            <ul className="mt-1 flex list-disc flex-col gap-1 ps-5">
              {verification.checks.map((check) => (
                <li key={check.check}>
                  {`${t(`evidence.check.${check.check}`)}: ${t(`evidence.result.${check.result}`)}`}
                  {check.reason && <span dir="auto" className="block">{check.reason}</span>}
                </li>
              ))}
            </ul>
            {verification.reason && verification.checks.length === 0 && <p dir="auto">{verification.reason}</p>}
          </details>
        )}
      </div>
    </details>
  );
}

/** What supports one item: its requirement, severity, citations and details. */
function ItemRow({
  item,
  sources,
  onShowEvidence,
  onShowSources,
}: {
  item: Item;
  sources: ReturnType<typeof cardSources>;
  onShowEvidence: ShowEvidence;
  onShowSources: ShowSources;
}) {
  const t = useTranslations("assistant.compliance");
  const clause = isClauseReview(item.requirement.requirementId);
  const severity = item.outcome === "gap"
    ? item.severity ? t(`severity.${item.severity}`) : t("severityReview")
    : null;
  const { review } = item;
  const labels = officerReviewLabels[useLocale() === "ar" ? "ar" : "en"];
  return (
    <div className="bg-muted/40 flex flex-col gap-2 rounded-xl border px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        {severity && (
          <span className={`${BADGE} ${item.severity === "high" ? "bg-noncompliant-tint text-noncompliant-foreground" : "bg-review-tint text-review-foreground"}`}>
            {severity}
          </span>
        )}
        <span className="text-muted-foreground text-xs">{t(clause ? (item.document === "contract" ? "result.clause" : "result.statement") : "result.requirement")}</span>
        {review && (
          <span className={`${BADGE} bg-review-tint text-review-foreground`}>{labels.status}</span>
        )}
        {review?.proposedSeverity && (
          <span className="text-review-foreground text-xs">
            {`${labels.proposedSeverity}: ${labels.severity[review.proposedSeverity]}`}
          </span>
        )}
        {!review && item.evidence?.verification.status === "rejected" && (
          <span className="text-review-foreground text-xs">{t("evidence.badge.rejected")}</span>
        )}
      </div>
      <p dir="auto" className="text-sm font-medium">{item.requirement.requirement}</p>
      {review ? (
        <p dir="auto" className="text-sm leading-7"><b>{labels.concern}: </b>{item.detail}</p>
      ) : (
        <p dir="auto" className="text-sm leading-7">{item.detail}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground text-xs">{t("result.evidence")}</span>
        <Citations
          evidence={item.evidence}
          regulations={item.evidence?.regulations ?? item.requirement.sources}
          sources={sources}
          status={item.status ?? "insufficient_evidence"}
          onShow={onShowEvidence}
          onSources={onShowSources}
        />
      </div>
      <Details item={item} />
    </div>
  );
}

/** Which restart was asked for and has not shown up in the results yet */
type Starting = "full" | "selective" | "resume";

/** What a running version is doing, or that nothing is working on it. */
function Running({
  card,
  onResume,
  starting,
  startProblem,
}: {
  card: AnalysisCard;
  onResume?: () => void;
  starting?: Starting;
  startProblem?: string;
}) {
  const t = useTranslations("assistant.compliance");
  if (card.interrupted) {
    return (
      <div role="status" className={BUBBLE}>
        <p className="text-sm">{t("progress.interrupted")}</p>
        {onResume && (
          <Button variant="outline" size="sm" className="self-start" disabled={!!starting} onClick={onResume}>
            {starting ? <Loader2 aria-hidden className="animate-spin" /> : <RotateCcw aria-hidden />}
            {t(starting ? "progress.starting" : "progress.resume")}
          </Button>
        )}
        {startProblem && <Notice tone="error">{startProblem}</Notice>}
      </div>
    );
  }
  const { progress } = card;
  const label = card.status === "waiting_for_documents"
    ? t("waiting")
    : t(`progress.${progress?.phase ?? "starting"}`);
  return (
    <div aria-busy className={BUBBLE}>
      <AssessmentSteps phase={progress?.phase ?? null} />
      <div role="status" className="flex items-center gap-4 text-sm">
        <ReviewRunning className="h-auto w-24" label={null} />
        <div className="flex flex-1 flex-col gap-2">
          <p>{label}</p>
          {progress && progress.total > 0 && (
            <>
              <progress className="accent-brand-teal h-1.5 w-full max-w-xs" aria-label={label} value={progress.done} max={progress.total} />
              <p className="text-muted-foreground text-xs">{t("progress.count", { done: progress.done, total: progress.total })}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** One analysis version, as saved. */
export function AnalysisResult({
  card,
  onRetry,
  onResume,
  starting,
  startProblem,
  requestId,
  report,
  onReport,
  rewrite,
  onRewrite,
  onShowEvidence,
  onShowSources,
}: {
  onShowEvidence: ShowEvidence;
  onShowSources: ShowSources;
  requestId: string;
  report?: "busy" | "in-progress" | "failed";
  /** Without it, the report button is not shown. Solutions are offered with the decision. */
  onReport?: () => void;
  card: AnalysisCard;
  rewrite?: "busy" | "failed";
  /** Writes the analysis again from the saved findings; absent if not allowed */
  onRewrite?: () => void;
  /** Latest finished version. A selective retry reruns only failed checks. */
  onRetry?: (selective: boolean) => void;
  /** Continues a version that was interrupted */
  onResume?: () => void;
  /** Keeps the restart buttons busy, so a click is seen and not repeated */
  starting?: Starting;
  /** Why the restart didn't start, shown beside its button */
  startProblem?: string;
}) {
  const t = useTranslations("assistant.compliance");
  const locale = useLocale();
  const documentLabel = useDocumentLabel();

  if (card.status === "running" || card.status === "waiting_for_documents") {
    return <Running card={card} onResume={onResume} starting={starting} startProblem={startProblem} />;
  }

  const failed = card.status === "failed";
  const { partial } = card;
  const sources = cardSources(card);
  const all: Item[] = card.requirements.flatMap((requirement) =>
    requirement.assessments.map((assessment) => ({
      ...assessment,
      requirement,
      key: assessmentKey(requirement.requirementId, assessment.findingId, assessment.document),
    })),
  );
  const gaps = all.filter((item) => item.outcome === "gap");
  const unresolved = all.filter((item) => reviewGroup(item.outcome));
  const met = all.filter((item) => item.outcome === "compliant");
  const notApplicable = all.filter((item) => item.outcome === "not_applicable");
  // Assessed for one document, but also needing one the system does not collect
  const partly = card.requirements.filter(
    (item) => item.manualReview && !item.assessments.some((a) => a.outcome === "unsupported_document"),
  );
  const unreviewed = card.documentIssues.length > 0 || card.rejected.length > 0;
  const open = unresolved.length > 0 || partly.length > 0 || unreviewed;
  const verdict = failed ? "incomplete" : gaps.length ? (open ? "gapsOpen" : "gaps") : open ? "open" : "none";
  const { concluded, applicable } = card.coverage;
  const summaryMarkdown = card.summary?.markdown ?? "";
  const summaryHeading = /^##[ \t]+(التقييم التنفيذي|Executive Assessment)[ \t]*\r?\n/;
  const headingMatch = summaryMarkdown.match(summaryHeading);
  const arabicSummary = headingMatch ? headingMatch[1] === "التقييم التنفيذي" : locale === "ar";
  const words = (ar: string, en: string) => arabicSummary ? ar : en;
  const resolvedCount = met.length + notApplicable.length + gaps.length;
  const assessmentBadge = failed || partial
    ? { label: words("تقييم غير مكتمل", "Incomplete assessment"), tone: "bg-review-tint text-review-foreground" }
    : gaps.some((item) => item.severity === "high")
      ? { label: words("فجوات عالية الخطورة", "High-severity gaps"), tone: "bg-noncompliant-tint text-noncompliant-foreground" }
      : gaps.length > 0
        ? { label: words("توجد فجوات مؤكدة", "Confirmed gaps identified"), tone: "bg-review-tint text-review-foreground" }
        : met.length === 0
          ? { label: words("لا توجد نتائج إيجابية مؤكدة كافية", "Insufficient confirmed positive findings"), tone: "bg-review-tint text-review-foreground" }
          : { label: words("لا توجد مخالفات مؤكدة", "No confirmed violations"), tone: "bg-emerald-50 text-compliant-foreground" };
  // Replace only the generated executive heading and status line; preserve citations and all other sections.
  const displayMarkdown = headingMatch
    ? summaryMarkdown.replace(summaryHeading, "").replace(/^\s*\*\*(?:حالة التقييم|Assessment status):[^\r\n]*\*\*[ \t]*(?:\r?\n|$)/, "").trimStart()
    : summaryMarkdown;

  const clauseItems = all.filter((item) => isClauseReview(item.requirement.requirementId));
  const clauseGaps = gaps.filter((item) => isClauseReview(item.requirement.requirementId)).length;
  const clauseUnresolved = unresolved.filter((item) => isClauseReview(item.requirement.requirementId)).length;
  const writtenIds = card.summary?.gap_finding_ids;
  const writtenAllGaps = writtenIds !== undefined && writtenIds.length === gaps.length
    && new Set(writtenIds).size === gaps.length
    && gaps.every((item) => item.findingId !== null && writtenIds.includes(item.findingId));

  const documents: (DocumentType | null)[] = ["contract", "risk_assessment", "commercial_registration", "practice_license", null];
  const counts = [
    ...(["high", "medium", "low", null] as const).flatMap((severity) => {
      const count = gaps.filter((item) => item.severity === severity).length;
      return count ? [`${severity ? t(`severity.${severity}`) : t("severityReview")}: ${count}`] : [];
    }),
  ];

  // The analysis's [1] and [D1] open the regulation or the document page.
  const highlights = cardHighlights(card);
  const cited = (card.summary?.documents ?? []).map(({ ref, page }) =>
    highlights.find((item) => item.document === ref && item.page_number === page));
  const markers: Record<Marker["kind"], number> = {
    source: card.summary?.sources.length ?? 0,
    highlight: cited.length,
  };
  function openCitation({ kind, index }: Marker) {
    if (kind === "source") {
      const id = card.summary!.sources[index];
      if (sources.some((source) => source.chunk_id === id)) onShowSources(sources, id);
      return;
    }
    const target = cited[index];
    if (!target) return;
    const same = highlights.filter((item) => item.document === target.document);
    onShowEvidence(same, same.indexOf(target));
  }

  const row = (item: Item) => (
    <ItemRow key={item.key} item={item} sources={sources}
      onShowEvidence={onShowEvidence} onShowSources={onShowSources} />
  );
  const documentName = (type: DocumentType | null) => (type ? documentLabel(type) : t("noDocument"));
  // Statement-driven checks exist only in newer assessment versions.
  const noClauses = !card.requirements.some((item) => isClauseReview(item.requirementId));

  // What concerns one requirement is already shown on it. Blank entries are
  // dropped, so no empty bullet is ever shown.
  const warnings = [...new Set(card.notes.map((item) => item.trim()).filter(Boolean))];
  const messages = [
    ...card.documentIssues.flatMap(({ document, issues }) =>
      issues.filter((issue) => issue.trim()).map((issue) => `${documentLabel(document)}: ${issue}`)),
    ...card.rejected.filter((item) => item.trim()).map((item) => `${t("rejected")}: ${item}`),
  ];
  const unmatchedClauses = card.documentIssues.flatMap(({ document, issues }) => {
    const count = issues.filter((issue) => issue.includes("Clause not found word-for-word on any page") || issue.includes("Extracted statement has missing or invalid source pages")).length;
    return count ? [{ document, count }] : [];
  });
  const verified = (status: string) => all.filter((item) => item.evidence?.verification.status === status).length;
  const checked = all.filter((item) => item.evidence).length;

  const reportUrl = `/api/compliance/report?request=${requestId}&analysis=${card.analysisId}`;
  const fileLinks = (label: string) => (
    <p className="flex flex-wrap items-center gap-4 rounded-xl border p-3 text-sm">
      <FileText aria-hidden className="size-4" />
      <span className="font-medium">{label}</span>
      <a className="underline" href={reportUrl} target="_blank" rel="noreferrer">{t("view")}</a>
      <a className="underline" href={`${reportUrl}&download=1`}>{t("download")}</a>
    </p>
  );

  return (
    <article className={BUBBLE}>
      <header className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">
          {partial || failed
            ? t(partial ? "partialTitle" : "failedTitle", { version: card.version })
            : t("result.heading")}
        </h3>
        <time dateTime={card.at} className="text-muted-foreground text-xs">
          {`${t("result.versionLine", { version: card.version })} · ${formatDate(locale, new Date(card.at), { dateStyle: "medium", timeStyle: "short" })}`}
        </time>
      </header>

      {card.summaryPending && <AssessmentSteps phase="writing" />}
      {failed && <Notice tone="error">{t(partial ? "partialBody" : "failedBody")}</Notice>}
      {failed && card.retrievalFailed && <Notice tone="error">{t("result.retrievalFailed")}</Notice>}
      {card.documentIssues.filter(({ issues }) => issues.includes("CLAUSE_EXTRACTION_FAILED")).map(({ document }) => (
        <Notice key={document} tone="pending">{t("result.extractionFailed", { document: documentLabel(document) })}</Notice>
      ))}

      {(!failed || partial) && (
        <>
          {card.summary ? (
            <section className="flex flex-col gap-2">
              <div dir={arabicSummary ? "rtl" : "ltr"} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {headingMatch && <h4 className="text-base font-semibold">{headingMatch[1]}</h4>}
                  <span className={`${BADGE} ${assessmentBadge.tone}`}>{assessmentBadge.label}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl border py-3 text-center">
                  {[
                    { label: words("الفجوات المؤكدة", "Confirmed gaps"), value: gaps.length },
                    { label: words("الفحوص المحسومة", "Resolved checks"), value: `${resolvedCount}/${all.length}` },
                    { label: words("تتطلب مراجعة", "Require review"), value: unresolved.length },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex min-w-0 flex-col gap-1 px-2">
                      <span className="text-xl font-semibold tabular-nums">{value}</span>
                      <span className="text-muted-foreground text-xs">{label}</span>
                    </div>
                  ))}
                </div>
                {open && <p className="text-muted-foreground text-xs">{words("تظل المراجعة النهائية من مسؤول الالتزام مطلوبة.", "Final compliance officer review is still required.")}</p>}
              </div>
              <AnswerText
                sections
                collapsedHeadings={["البنود والمتطلبات المستوفاة", "Satisfied findings", "Compliant Findings", "النتائج الملتزمة"]}
                foldableHeadings={DOCUMENT_HEADINGS}
                text={displayMarkdown}
                counts={markers}
                selected={null}
                markerLabel={({ kind, index }) =>
                  kind === "source"
                    ? `${t("evidence.regulations")} ${index + 1}`
                    : t("evidence.page", { page: card.summary!.documents[index].page })}
                onSelect={openCitation}
              />
              <p className="text-muted-foreground text-xs">{t("result.aiSummary")}</p>
              {writtenAllGaps && gaps.length > 0 && <p className="text-sm text-compliant-foreground">{t("result.writtenCoverage", { count: gaps.length })}</p>}
            </section>
          ) : (
            <Notice tone="pending">{t(card.summaryPending ? "result.summaryPending" : card.summaryFailed ? "result.summaryFailed" : "result.noAnalysis")}</Notice>
          )}

          {!card.summary && <div className="bg-muted/40 flex flex-col gap-1 rounded-xl border px-4 py-3 text-sm leading-7">
            <p className="font-semibold">{t(`result.verdict.${verdict}`)}</p>
            {counts.length > 0 && <p className="font-medium">{counts.join(" · ")}</p>}
            <p>{t("result.gapBreakdown", { requirements: gaps.length - clauseGaps, clauses: clauseGaps })}</p>
            {unresolved.length > 0 && <p>{t("result.unresolvedBreakdown", { requirements: unresolved.length - clauseUnresolved, clauses: clauseUnresolved })}</p>}
            {applicable > 0 && <p>{t("result.coverage", { concluded, applicable })}</p>}
            {clauseItems.length > 0 && <p>{t("result.clauseCoverage", { concluded: clauseItems.length - clauseUnresolved, total: clauseItems.length })}</p>}
            {noClauses && <p>{t("noClauseReview")}</p>}
            {unreviewed && <p>{t("result.unreviewed")}</p>}
            {unmatchedClauses.map(({ document, count }) => <p key={document}>{t("result.unmatchedClauses", { document: documentLabel(document), count })}</p>)}
          </div>}

          {onRewrite && all.length > 0 && !card.summaryPending && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" disabled={rewrite === "busy"} onClick={onRewrite}>
                <RotateCcw aria-hidden />
                {t(rewrite === "busy" ? "result.rewriting" : card.summary ? "result.rewrite" : card.summaryFailed ? "result.retryWriting" : "result.write")}
              </Button>
              <span className="text-muted-foreground text-xs">{t("result.rewriteHint")}</span>
              {rewrite === "failed" && <p className="text-noncompliant-foreground w-full text-xs">{t("result.rewriteFailed")}</p>}
            </div>
          )}

          {(all.length > 0 || partly.length > 0) && (
            // Keyed so it folds away once the written analysis arrives
            <details key={card.summary ? "written" : "bare"} open={!card.summary} className="border-t pt-4">
              <summary className="cursor-pointer text-sm font-bold">{t("result.evidenceTitle")} ({all.length + partly.length})</summary>
              <div className="mt-3 flex flex-col gap-4">
                {documents.map((type) => {
                  const own = all.filter((item) => item.document === type);
                  const ownGaps = gaps.filter((item) => item.document === type);
                  const ownMet = met.filter((item) => item.document === type);
                  const ownNotApplicable = notApplicable.filter((item) => item.document === type);
                  const extra = type === null ? partly : [];
                  if (!own.length && !extra.length) return null;
                  return (
                    <details key={type ?? "additional"} className="rounded-lg border p-3">
                      <summary className="cursor-pointer text-sm font-semibold">
                        {type === null ? t("result.additionalRequirements") : documentName(type)} ({own.length + extra.length})
                      </summary>
                      <div className="mt-3 flex flex-col gap-4">
                        {ownGaps.length > 0 && <div className="flex flex-col gap-2">
                          <h5 className="text-sm font-semibold">{t("result.gaps")}</h5>
                          {ownGaps.map(row)}
                        </div>}
                        {REVIEW_GROUPS.map((group) => {
                          const items = unresolved.filter((item) => item.document === type && reviewGroup(item.outcome) === group);
                          if (!items.length) return null;
                          return <div key={group} className="flex flex-col gap-2">
                            <h5 className="text-sm font-semibold">{t(`result.groups.${group}.title`)} ({items.length})</h5>
                            <p className="text-muted-foreground text-xs">{t(`result.groups.${group}.explain`)}</p>
                            {items.map(row)}
                          </div>;
                        })}
                        {extra.length > 0 && <ul className="list-disc ps-5 text-sm">
                          {extra.map((item) => <li key={item.requirementId}><span dir="auto">{item.requirement}</span></li>)}
                        </ul>}
                        {ownMet.length > 0 && <div className="flex flex-col gap-2">
                          <h5 className="text-sm font-semibold">{t("result.met", { count: ownMet.length })}</h5>
                          {ownMet.map(row)}
                        </div>}
                        {ownNotApplicable.length > 0 && <div className="flex flex-col gap-2">
                          <h5 className="text-sm font-semibold">{t("result.notApplicable", { count: ownNotApplicable.length })}</h5>
                          {ownNotApplicable.map(row)}
                        </div>}
                      </div>
                    </details>
                  );
                })}
              </div>
            </details>
          )}
        </>
      )}

      <details className="border-t pt-3">
        <summary className="cursor-pointer text-sm font-semibold">{t("result.about")}</summary>
        <div className="text-muted-foreground mt-2 flex flex-col gap-2 text-xs leading-6">
          <p>{`${t("result.versionLine", { version: card.version })} · ${formatDate(locale, new Date(card.at), { dateStyle: "long", timeStyle: "short" })}`}</p>
          {card.origin && (
            <p>
              {card.origin.mode === "selective"
                ? t("origin.selective", { retried: card.origin.retried, carried: card.origin.carried, from: card.origin.from_version })
                : t(card.origin.fallback ? "origin.fallback" : "origin.full")}
            </p>
          )}
          {checked > 0 && (
            <p>{t("result.verification", { verified: verified("verified"), rejected: verified("rejected"), other: checked - verified("verified") - verified("rejected") })}</p>
          )}
          {warnings.length > 0 && (
            <div>
              <h5 className="font-semibold">{t("result.warnings")}</h5>
              <ul className="list-disc ps-5">
                {warnings.map((item) => <li key={item}><span dir="auto">{item}</span></li>)}
              </ul>
            </div>
          )}
          {messages.length > 0 && (
            <details>
              <summary className={FOLD}>{`${t("result.systemMessages")} (${messages.length})`}</summary>
              <ul className="mt-1 max-h-40 list-disc overflow-y-auto ps-5">
                {messages.map((item, i) => <li key={i}><bdi>{item}</bdi></li>)}
              </ul>
            </details>
          )}
        </div>
      </details>

      {card.reportReady && fileLinks(t("reportFile", { version: card.version }))}
      {partial && fileLinks(t("draftReport"))}

      <div className="flex flex-col gap-2 border-t pt-3">
        <h4 className="text-sm font-bold">{t("result.actions")}</h4>
        <div className="flex flex-wrap items-center gap-2">
          {!failed && onReport && (
            <Button size="sm" className={AUTH_PRIMARY} disabled={report === "busy" || card.summaryPending} onClick={onReport}>
              <FileText aria-hidden />
              {t(report === "busy" ? "reportRunning" : "report")}
            </Button>
          )}
          {onRetry && card.retryTasks > 0 && (
            <Button variant="outline" size="sm" disabled={!!starting} onClick={() => onRetry(true)}>
              {starting === "selective" ? <Loader2 aria-hidden className="animate-spin" /> : <RotateCcw aria-hidden />}
              {starting === "selective" ? t("progress.starting") : t("retrySelective", { count: card.retryTasks })}
            </Button>
          )}
          {onRetry && (
            <Button variant={card.retryTasks > 0 ? "ghost" : "outline"} size="sm" disabled={!!starting} onClick={() => onRetry(false)}>
              {starting === "full" && <Loader2 aria-hidden className="animate-spin" />}
              {t(starting === "full" ? "progress.starting" : "retryFull")}
            </Button>
          )}
        </div>
        {onRetry && startProblem && <Notice tone="error">{startProblem}</Notice>}
        {onRetry && <p className="text-muted-foreground text-xs">{t("result.paid")}</p>}
      </div>
    </article>
  );
}

/** The conversation before its first result. */
export function ProcessingStatus({ processing }: { processing: Processing }) {
  const t = useTranslations("assistant.compliance.processing");
  return (
    <div role="status" className={BUBBLE}>
      <p className="text-sm font-medium">{t(processing.state)}</p>
      {processing.reasons.length > 0 && (
        <ul dir="ltr" className="text-muted-foreground list-disc ps-5 text-xs">
          {processing.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      {!processing.automatic && (
        <p className="text-muted-foreground text-xs">{t("off")}</p>
      )}
    </div>
  );
}
