"use client";

import type { AssistantSource, DocumentHighlight } from "@backend/assistant/types";
import type { AnalysisCard, FindingEvidence } from "@backend/compliance-agent/chat-types";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";

import { useDocumentLabel } from "@/lib/document-label";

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

function toSource(item: FindingEvidence["regulations"][number]): AssistantSource {
  return {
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
  };
}

/**
 * Every passage one version cites, listed once: [1] is the same everywhere, and
 * the written analysis's numbering comes first.
 */
export function cardSources(card: AnalysisCard): AssistantSource[] {
  const sources = new Map<string, AssistantSource>();
  for (const requirement of card.requirements) {
    for (const { evidence } of requirement.assessments) {
      for (const item of evidence?.regulations ?? []) sources.set(item.id, toSource(item));
    }
    for (const item of requirement.sources) sources.set(item.id, toSource(item));
  }
  const written = card.summary?.sources ?? [];
  const rank = (id: string) => {
    const at = written.indexOf(id);
    return at < 0 ? written.length : at;
  };
  return [...sources.values()].sort((a, b) => rank(a.chunk_id) - rank(b.chunk_id));
}

/** A document excerpt as the viewer marks it. */
function toHighlight(
  item: FindingEvidence["documents"][number],
  status: string,
  verified: boolean,
  note: string | null,
): DocumentHighlight {
  return {
    document: item.ref,
    page_number: item.page,
    text: item.text,
    boxes: item.boxes,
    scope: item.scope === "page" ? "page" : null,
    status: tone(status, verified),
    note,
  };
}

/** Everything one version cites in its documents, for the analysis's [D1]. */
export function cardHighlights(card: AnalysisCard): DocumentHighlight[] {
  return card.requirements.flatMap(({ assessments }) =>
    assessments.flatMap(({ evidence, status }) =>
      (evidence?.documents ?? []).map((item) =>
        toHighlight(item, status ?? "insufficient_evidence", evidence!.verification.status === "verified", null),
      ),
    ),
  );
}

/** One item's citations, a group per document; each opens beside the page. */
export function Citations({
  evidence,
  regulations = evidence?.regulations ?? [],
  sources,
  status,
  onShow,
  onSources,
}: {
  evidence: FindingEvidence | null;
  /** Passages to cite when there is no finding */
  regulations?: FindingEvidence["regulations"];
  /** The whole version's, in the order they are numbered */
  sources: AssistantSource[];
  status: string;
  onShow: ShowEvidence;
  onSources: ShowSources;
}) {
  const t = useTranslations("assistant.compliance.evidence");
  const documentLabel = useDocumentLabel();
  const verification = evidence?.verification.status;
  const verified = verification === "verified";

  // A whole-page citation adds nothing where exact excerpts of that page exist.
  const documents = (evidence?.documents ?? []).filter(
    (item, _, all) =>
      item.scope !== "page" ||
      !all.some((other) => other.scope !== "page" && other.ref === item.ref && other.page === item.page),
  );
  const highlights = documents.map((item) =>
    toHighlight(item, status, verified, verified ? null : t(`badge.${verification!}`)),
  );
  // One link per page of each document: the viewer marks all of that page's excerpts.
  const byDocument = new Map<string, DocumentHighlight[]>();
  for (const item of highlights) {
    const pages = byDocument.get(item.document!) ?? [];
    if (!pages.some((other) => other.page_number === item.page_number)) pages.push(item);
    byDocument.set(item.document!, pages);
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      {[...byDocument].map(([ref, pages]) => {
        const name = documentLabel(ref.split("/")[1]);
        return (
          <span key={ref} className="text-muted-foreground inline-flex flex-wrap items-center gap-1 text-xs">
            <FileText className="size-3" aria-hidden />
            <span>{name}</span>
            {pages
              .toSorted((a, b) => a.page_number - b.page_number)
              .map((item) => {
                const label = t("page", { page: item.page_number });
                return (
                  <button key={item.page_number} type="button" title={`${name} · ${label}`} aria-label={`${name} · ${label}`} onClick={() => onShow(highlights, highlights.indexOf(item))} className={MARKER}>
                    {label}
                  </button>
                );
              })}
          </span>
        );
      })}
      {regulations.map((item) => {
        const number = sources.findIndex((source) => source.chunk_id === item.id) + 1;
        const article = item.article || item.articleNumber;
        const label = [item.title, article].filter(Boolean).join(" · ");
        return (
          <button key={item.id} type="button" title={label} aria-label={label} onClick={() => onSources(sources, item.id)} className={MARKER}>
            <bdi className="max-w-48 truncate">[{number}] {article || item.title}</bdi>
          </button>
        );
      })}
    </span>
  );
}
