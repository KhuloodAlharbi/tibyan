"use client";

import type { AssistantSource, DocumentHighlight } from "@backend/assistant/types";
import type { AnalysisCard, FindingEvidence } from "@backend/compliance-agent/chat-types";
import { FileText, ShieldAlert, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { useDocumentLabel } from "@/lib/document-label";
import { cn } from "@/lib/utils";

/** Show these citations in the document viewer, opened at `index`. */
export type ShowEvidence = (highlights: DocumentHighlight[], index: number) => void;

/** Show these regulation passages in the sources panel, opened at `chunkId`. */
export type ShowSources = (sources: AssistantSource[], chunkId: string) => void;

const MARKER =
  "bg-compliant-tint text-compliant-foreground hover:bg-brand-teal hover:text-brand-navy focus-visible:ring-ring/40 ms-1 inline-flex h-5 min-w-5 cursor-pointer items-center justify-center gap-0.5 rounded-full px-1.5 align-text-top text-xs font-semibold outline-none focus-visible:ring-[3px]";

/** Green only for a verified compliant finding; anything unverified is amber. */
function tone(status: string, verified: boolean): DocumentHighlight["status"] {
  if (verified && status === "compliant") return "compliant";
  return status === "non_compliant" ? "non-compliant" : "needs-review";
}

/** Every passage one version cites, listed once: [1] is the same everywhere. */
export function cardSources(card: AnalysisCard): AssistantSource[] {
  const sources = new Map<string, AssistantSource>();
  for (const requirement of card.requirements) {
    for (const { evidence } of requirement.assessments) {
      for (const item of evidence?.regulations ?? []) {
        sources.set(item.id, {
          chunk_id: item.id,
          regulation_id: item.title,
          regulation_title_ar: item.title,
          article_label: item.article,
          article_number: item.articleNumber,
          page_start: item.pageStart,
          page_end: item.pageEnd,
          official_source_url: item.url,
          chunk_text: item.text,
          file: item.file,
          regions: item.regions,
        });
      }
    }
  }
  return [...sources.values()];
}

/** One finding's explanation with its citations, which open beside the chat. */
export function Evidence({
  observation,
  detail,
  evidence,
  sources,
  status,
  onShow,
  onSources,
}: {
  observation: string | null;
  detail: string;
  evidence: FindingEvidence | null;
  /** The whole version's, in the order they are numbered */
  sources: AssistantSource[];
  status: string;
  onShow: ShowEvidence;
  onSources: ShowSources;
}) {
  const t = useTranslations("assistant.compliance.evidence");
  const documentLabel = useDocumentLabel();
  if (!evidence) return <p dir="auto">{detail}</p>;

  const { verification } = evidence;
  const verified = verification.status === "verified";
  const rejected = verification.status === "rejected";
  const Icon = verified ? ShieldCheck : ShieldAlert;

  // A whole-page citation adds nothing where exact excerpts of that page exist.
  const documents = evidence.documents.filter(
    (item) =>
      item.scope !== "page" ||
      !evidence.documents.some((other) => other.scope !== "page" && other.ref === item.ref && other.page === item.page),
  );
  const highlights: DocumentHighlight[] = documents.map((item) => ({
    document: item.ref,
    page_number: item.page,
    text: item.text,
    boxes: item.boxes,
    scope: item.scope === "page" ? "page" : null,
    status: tone(status, verified),
    note: verified ? null : t(`badge.${verification.status}`),
  }));
  // One marker per page: the viewer marks all of that page's excerpts.
  const pages = highlights.filter(
    (item, i) =>
      highlights.findIndex((other) => other.document === item.document && other.page_number === item.page_number) === i,
  );

  return (
    <div className="flex flex-col gap-1.5">
      {observation && (
        <p dir="auto" className="leading-7">{observation}</p>
      )}
      <p dir="auto" className="leading-7">
        {detail}
        {pages.map((item) => {
          const label = `${documentLabel(item.document!.split("/")[1])} · ${t("page", { page: item.page_number })}`;
          return (
            <button key={`${item.document}-${item.page_number}`} type="button" title={label} aria-label={label} onClick={() => onShow(highlights, highlights.indexOf(item))} className={MARKER}>
              <FileText className="size-3" aria-hidden />
              {item.page_number}
            </button>
          );
        })}
        {evidence.regulations.map((item) => {
          const number = sources.findIndex((source) => source.chunk_id === item.id) + 1;
          const label = item.article || item.title;
          return (
            <button key={item.id} type="button" title={label} aria-label={label} onClick={() => onSources(sources, item.id)} className={MARKER}>
              {number}
            </button>
          );
        })}
      </p>

      <details className="text-xs">
        <summary
          className={cn(
            "inline-flex cursor-pointer items-center gap-1 font-semibold",
            verified ? "text-compliant-foreground" : "text-review-foreground",
          )}
        >
          <Icon className="size-3.5" aria-hidden />
          {t(`badge.${verification.status}`)}
        </summary>
        {rejected && (
          <div className="bg-review-tint text-review-foreground mt-1 flex flex-col gap-1 rounded-lg px-3 py-2">
            {verification.summary && <p dir="auto">{verification.summary}</p>}
            <p dir="auto" className="whitespace-pre-line">
              <span className="font-semibold">{t("reason")}: </span>
              {verification.reason ?? t("noReason")}
            </p>
          </div>
        )}
        <ul className="mt-1 flex flex-col gap-1">
          {verification.checks.map((item) => (
            <li key={item.check}>
              <span className={cn(item.result === "failed" && "text-review-foreground font-semibold")}>
                {t(`check.${item.check}`)}: {t(`result.${item.result}`)}
              </span>
              {item.reason && <p dir="auto">{item.reason}</p>}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
