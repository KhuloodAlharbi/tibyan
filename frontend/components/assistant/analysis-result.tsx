"use client";

import type {
  AnalysisCard,
  Processing,
} from "@backend/compliance-agent/chat-types";
import { OUTCOMES } from "@backend/compliance-agent/coverage";
import type { Recommendation } from "@backend/compliance-agent/schemas";
import { FileText, RotateCcw, Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AUTH_PRIMARY, Notice } from "@/components/auth/auth-ui";
import { ReviewRunning } from "@/components/brand/elements";
import { Button } from "@/components/ui/button";
import { useDocumentLabel } from "@/lib/document-label";
import { formatDate } from "@/lib/format";

import { cardSources, Evidence, type ShowEvidence, type ShowSources } from "./finding-evidence";

const BUBBLE =
  "section-light bg-card flex flex-col gap-4 rounded-2xl border px-5 py-5 shadow-sm";

/** One analysis version, as saved. */
export function AnalysisResult({
  card,
  asking,
  onAsk,
  onRetry,
  requestId,
  report,
  draft,
  onReport,
  onDraft,
  onShowEvidence,
  onShowSources,
}: {
  onShowEvidence: ShowEvidence;
  onShowSources: ShowSources;
  requestId: string;
  report?: "busy" | "in-progress" | "failed";
  draft?: "busy" | "failed" | Recommendation[];
  onReport: () => void;
  onDraft: () => void;
  card: AnalysisCard;
  /** Questions are being asked about this version */
  asking: boolean;
  onAsk: () => void;
  /** Only the latest version, if it failed. true: only the failed checks. */
  onRetry?: (selective: boolean) => void;
}) {
  const t = useTranslations("assistant.compliance");
  const locale = useLocale();
  const documentLabel = useDocumentLabel();

  if (card.status === "running" || card.status === "waiting_for_documents") {
    return (
      <div aria-busy className={BUBBLE}>
        <div className="text-muted-foreground flex items-center gap-4 text-sm">
          <ReviewRunning className="h-auto w-24" label={null} />
          {card.status === "running" ? t("thinking") : t("waiting")}
        </div>
      </div>
    );
  }

  const failed = card.status === "failed";
  const { partial } = card;
  const incomplete =
    card.requirements.some((item) => !item.complete) || card.rejected.length + card.documentIssues.length > 0;
  // What needs a person has its own section.
  const groups = OUTCOMES.filter((outcome) => outcome !== "unsupported_document")
    .map((outcome) => ({
      outcome,
      items: card.requirements.filter((item) => item.outcome === outcome),
    }))
    .filter((group) => group.items.length > 0);
  const manual = card.requirements.filter((item) => item.manualReview);
  const { coverage } = card;
  const sources = cardSources(card);

  const reportUrl = `/api/compliance/report?request=${requestId}&analysis=${card.analysisId}`;

  const article = (
    <article className={BUBBLE}>
      <header className="flex flex-col gap-1">
        <h3 className="font-semibold">
          {t(partial ? "partialTitle" : failed ? "failedTitle" : "title", { version: card.version })}
        </h3>
        <time dateTime={card.at} className="text-muted-foreground text-xs">
          {formatDate(locale, new Date(card.at), {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </time>
      </header>

      {card.origin && (
        <p className="text-muted-foreground text-xs">
          {card.origin.mode === "selective"
            ? t("origin.selective", {
                retried: card.origin.retried,
                carried: card.origin.carried,
                from: card.origin.from_version,
              })
            : t(card.origin.fallback ? "origin.fallback" : "origin.full")}
        </p>
      )}

      {failed && <Notice tone="error">{t(partial ? "partialBody" : "failedBody")}</Notice>}

      {(incomplete || failed) && (
        <Notice tone="pending" title={t("coverageTitle")}>
          {t("coverage", { ...coverage, rejected: card.rejected.length })}
        </Notice>
      )}

      {coverage.severityReview > 0 && (
        <Notice tone="pending">{t("severityReviewCount", { count: coverage.severityReview })}</Notice>
      )}

      {groups.map(({ outcome, items }) => (
        <Section key={outcome} title={`${t(`outcome.${outcome}`)} (${items.length})`}>
          {items.map((item) => (
            <li key={item.requirementId}>
              <p dir="auto" className="font-medium">
                {item.requirement}
              </p>
              {!item.complete && outcome === "gap" && (
                <p className="text-review-foreground text-xs font-semibold">{t("partly")}</p>
              )}
              {item.manualReview && (
                <p className="text-review-foreground text-xs font-semibold">{t("alsoManual")}</p>
              )}
              {item.assessments.map((assessment, i) => (
                <div key={i} className="mt-2">
                  <p className="text-muted-foreground text-xs">
                    {assessment.document ? documentLabel(assessment.document) : t("noDocument")}
                    {` · ${t(`outcome.${assessment.outcome}`)}`}
                    {assessment.severity && ` · ${t(`severity.${assessment.severity}`)}`}
                  </p>
                  {assessment.severityReview && (
                    <p className="text-review-foreground text-xs font-semibold">
                      {t("severityReview")}
                      {assessment.proposedSeverity &&
                        ` · ${t("proposedSeverity", { severity: t(`severity.${assessment.proposedSeverity}`) })}`}
                    </p>
                  )}
                  <Evidence
                    observation={assessment.observation}
                    detail={assessment.detail}
                    evidence={assessment.evidence}
                    sources={sources}
                    status={assessment.status ?? "insufficient_evidence"}
                    onShow={onShowEvidence}
                    onSources={onShowSources}
                  />
                </div>
              ))}
            </li>
          ))}
        </Section>
      ))}

      {manual.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">
            {`${t("manualReview")} (${manual.length})`}
          </summary>
          <p className="text-muted-foreground mt-1 text-xs">
            {t("requiredDocument")} {t("whyManual")}
          </p>
          <ul className="mt-2 flex list-disc flex-col gap-1 ps-5">
            {manual
              .filter((item) => item.outcome === "unsupported_document")
              .map((item) => (
                <li key={item.requirementId} dir="auto">
                  {item.requirement}
                </li>
              ))}
          </ul>
          {manual.some((item) => item.outcome !== "unsupported_document") && (
            <p className="text-muted-foreground mt-2 text-xs">
              {t("partlyManual", {
                list: manual
                  .filter((item) => item.outcome !== "unsupported_document")
                  .map((item) => item.requirementId)
                  .join(" · "),
              })}
            </p>
          )}
        </details>
      )}

      {card.rejected.length > 0 && (
        <Section title={t("rejected")}>
          {card.rejected.map((item, i) => (
            <li key={i} dir="auto">
              {item}
            </li>
          ))}
        </Section>
      )}

      {(card.limitations.length > 0 || card.documentIssues.length > 0) && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">
            {t("limitations")}
          </summary>
          <ul className="mt-2 flex list-disc flex-col gap-1 ps-5">
            {card.limitations.map((item, i) => (
              <li key={i} dir="auto">
                {item}
              </li>
            ))}
            {card.documentIssues.flatMap(({ document, issues }) =>
              issues.map((issue, i) => (
                <li key={`${document}-${i}`} dir="auto">
                  {documentLabel(document)}: {issue}
                </li>
              )),
            )}
          </ul>
        </details>
      )}

      {card.reportReady && (
        <p className="flex flex-wrap items-center gap-4 rounded-xl border p-3 text-sm">
          <FileText aria-hidden className="size-4" />
          <span className="font-medium">
            {t("reportFile", { version: card.version })}
          </span>
          <a className="underline" href={reportUrl} target="_blank" rel="noreferrer">
            {t("view")}
          </a>
          <a className="underline" href={`${reportUrl}&download=1`}>
            {t("download")}
          </a>
        </p>
      )}
      {partial && (
        <p className="flex flex-wrap items-center gap-4 rounded-xl border p-3 text-sm">
          <FileText aria-hidden className="size-4" />
          <span className="font-medium">{t("draftReport")}</span>
          <a className="underline" href={reportUrl} target="_blank" rel="noreferrer">
            {t("view")}
          </a>
          <a className="underline" href={`${reportUrl}&download=1`}>
            {t("download")}
          </a>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        {!failed && (
          <>
            <Button size="sm" className={AUTH_PRIMARY} disabled={report === "busy"} onClick={onReport}>
              <FileText aria-hidden />
              {t(report === "busy" ? "reportRunning" : "report")}
            </Button>
            <Button
              size="sm"
              className={AUTH_PRIMARY}
              disabled={draft === "busy" || Array.isArray(draft)}
              onClick={onDraft}
            >
              <Sparkles aria-hidden />
              {t(draft === "busy" ? "draftRunning" : "remediation")}
            </Button>
          </>
        )}
        {(!failed || partial) && (
          <Button
            variant="ghost"
            size="sm"
            className="ms-auto"
            aria-pressed={asking}
            onClick={onAsk}
          >
            {asking ? t("asking") : t("ask")}
          </Button>
        )}
        {onRetry && card.retryTasks > 0 && (
          <Button variant="outline" size="sm" onClick={() => onRetry(true)}>
            <RotateCcw aria-hidden />
            {t("retrySelective", { count: card.retryTasks })}
          </Button>
        )}
        {onRetry && (
          <Button variant={card.retryTasks > 0 ? "ghost" : "outline"} size="sm" onClick={() => onRetry(false)}>
            {t("retryFull")}
          </Button>
        )}
      </div>
      {onRetry && (
        <p className="text-muted-foreground text-xs">
          {t(card.retryTasks > 0 ? "retryHint" : "retryFullHint")}
        </p>
      )}
    </article>
  );

  return article;
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="flex flex-col gap-3 text-sm">{children}</ul>
    </section>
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
