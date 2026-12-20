"use client";

import type { AssistantSource } from "@backend/assistant/types";
import { ExternalLink } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { formatNumber } from "@/lib/format";

import { RegulationPdf } from "./regulation-pdf";

/** The passages behind one answer, best match first. */
export function SourceList({
  sources,
  selected,
  onSelect,
}: {
  sources: AssistantSource[];
  /** chunk_id of the open source */
  selected: string | null;
  onSelect: (chunkId: string | null) => void;
}) {
  const t = useTranslations("assistant.sources");
  const locale = useLocale();

  return (
    <Accordion
      type="single"
      collapsible
      value={selected ?? ""}
      onValueChange={(value) => onSelect(value || null)}
    >
      {sources.map((source, i) => {
        const score = source.reranker_score;
        const percent =
          score == null
            ? null
            : formatNumber(locale, score, { style: "percent" });
        return (
          <AccordionItem
            key={source.chunk_id}
            value={source.chunk_id}
            id={`source-${source.chunk_id}`}
            className="scroll-mt-4"
          >
            <AccordionTrigger className="min-w-0 gap-3 py-3 hover:no-underline">
              <span className="bg-compliant-tint text-compliant-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                {i + 1}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-center gap-2">
                  <bdi className="block min-w-0 truncate text-sm font-semibold">
                    {source.regulation_title_ar || source.regulation_id}
                  </bdi>
                  {source.issuer && (
                    <span className="text-muted-foreground shrink-0 rounded-full border px-2 py-0.5 text-[11px] leading-none font-medium">
                      {t(`issuer.${source.issuer}`)}
                    </span>
                  )}
                </span>
                <span className="text-muted-foreground text-xs">
                  <SourcePlace source={source} />
                </span>
              </span>
              {percent && (
                <span className="flex w-12 shrink-0 flex-col gap-1 text-xs tabular-nums">
                  <span className="sr-only">{t("relevance")}</span>
                  {percent}
                  <span
                    aria-hidden
                    className="bg-border h-1 overflow-hidden rounded-full"
                  >
                    <span
                      className="bg-brand-teal block h-full rounded-full"
                      style={{ width: `${(score ?? 0) * 100}%` }}
                    />
                  </span>
                </span>
              )}
            </AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3">
              <p
                dir="auto"
                className="bg-background max-h-56 overflow-y-auto rounded-lg border px-4 py-3 text-sm leading-7 whitespace-pre-line"
              >
                <Passage text={source.chunk_text} quote={source.quote} />
              </p>
              {source.file && source.regions?.length ? (
                <RegulationPdf
                  file={source.file}
                  regions={source.regions}
                  title={source.regulation_title_ar || source.regulation_id}
                />
              ) : null}
              {source.official_source_url &&
                /^https?:\/\//i.test(source.official_source_url) && (
                  <a
                    href={source.official_source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-compliant-foreground inline-flex items-center gap-1.5 self-start text-sm font-medium underline-offset-4 hover:underline"
                  >
                    {t("official")}
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                )}
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}

export function SourcePlace({ source }: { source: AssistantSource }) {
  const t = useTranslations("assistant.sources");
  const { page_start: start, page_end: end } = source;
  const article =
    source.article_label ||
    (source.article_number && t("article", { number: source.article_number }));
  const pages =
    start == null
      ? null
      : end == null || end === start
        ? t("page", { page: start })
        : t("pages", { start, end });
  return (
    <>
      {article && <bdi>{article}</bdi>}
      {article && pages && " · "}
      {pages}
    </>
  );
}

export function Passage({
  text,
  quote,
}: {
  text: string;
  quote?: string | null;
}) {
  const start = quote ? text.indexOf(quote) : -1;
  if (!quote || start < 0) return text;
  return (
    <>
      {text.slice(0, start)}
      <mark className="bg-brand-teal/30 text-foreground rounded-sm box-decoration-clone px-0.5 py-0.5">
        {quote}
      </mark>
      {text.slice(start + quote.length)}
    </>
  );
}
