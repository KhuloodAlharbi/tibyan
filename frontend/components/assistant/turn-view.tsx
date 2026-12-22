"use client";

import type { AssistantSource } from "@backend/assistant/types";
import { BookOpen, Check, Copy, FileText, RotateCcw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { ReviewRunning } from "@/components/brand/elements";
import { Button } from "@/components/ui/button";
import type { Turn } from "@/lib/assistant/types";
import { useDocumentLabel } from "@/lib/document-label";
import { formatDate } from "@/lib/format";

import { AnswerText, type Marker } from "./answer-text";

export function TurnView({
  turn,
  selected,
  onSelect,
  onRetry,
  version,
}: {
  turn: Turn;
  selected: Marker | null;
  onSelect: (marker: Marker) => void;
  /** Only the last question can be asked again */
  onRetry?: () => void;
  /** The analysis version the question was about */
  version?: number;
}) {
  const t = useTranslations("assistant.answer");
  const locale = useLocale();
  const documentLabel = useDocumentLabel();
  const [copied, setCopied] = useState(false);
  const streaming = turn.status === "streaming";

  async function copy() {
    try {
      await navigator.clipboard.writeText(turn.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The browser refused: nothing was copied, so nothing is confirmed.
    }
  }

  return (
    <article className="animate-in fade-in slide-in-from-bottom-3 flex flex-col gap-4 duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:animate-none">
      {/* The question sits on the right in both languages, as in chat apps. */}
      <div className="ml-auto flex max-w-[85%] flex-col gap-1.5 rounded-2xl rounded-br-sm bg-white/10 px-4 py-3">
        <h3 dir="auto" className="font-medium whitespace-pre-line">
          {turn.question}
        </h3>
        {version !== undefined && (
          <p className="text-muted-foreground text-xs">
            {t("aboutVersion", { version })}
          </p>
        )}
        {turn.documents.length > 0 && (
          <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
            <FileText className="mt-px size-3.5 shrink-0" aria-hidden />
            <span>
              <bdi dir="ltr">{turn.documents[0].split("/")[0]}</bdi>
              {" · "}
              {turn.documents
                .map((ref) => documentLabel(ref.split("/")[1]))
                .join(" · ")}
            </span>
          </p>
        )}
        {turn.fileName && (
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <FileText className="size-3.5 shrink-0" aria-hidden />
            <bdi className="truncate">{turn.fileName}</bdi>
          </p>
        )}
        <time
          dateTime={turn.askedAt.toISOString()}
          className="text-muted-foreground text-xs"
        >
          {formatDate(locale, turn.askedAt, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </time>
      </div>

      {(turn.text || streaming) && (
        <div
          aria-busy={streaming}
          className="section-light bg-card overflow-hidden rounded-2xl border px-5 py-5 shadow-lg @3xl:px-6"
        >
          {turn.text ? (
            <AnswerText
              text={turn.text}
              counts={{
                source: turn.sources.length,
                highlight: turn.highlights.length,
              }}
              selected={selected}
              markerLabel={(marker) =>
                t(marker.kind, { number: marker.index + 1 })
              }
              onSelect={onSelect}
            />
          ) : (
            <div className="text-muted-foreground flex items-center gap-4 text-sm">
              <ReviewRunning className="h-auto w-24" label={null} />
              {turn.sources.length > 0 ? t("writing") : t("searching")}
            </div>
          )}
          {turn.text && !streaming && turn.sources.length > 0 && (
            <BasedOn
              sources={turn.sources}
              onSelect={(index) => onSelect({ kind: "source", index })}
            />
          )}
        </div>
      )}

      {turn.status === "error" && (
        <Notice tone="error">
          {turn.error === "not_connected"
            ? t("notConnected")
            : turn.text
              ? t("incomplete")
              : t("failed")}
        </Notice>
      )}

      {!streaming && (
        <div className="text-muted-foreground -mt-2 flex items-center gap-1">
          {turn.text && (
            <Button variant="ghost" size="sm" onClick={copy}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              <span aria-live="polite">{copied ? t("copied") : t("copy")}</span>
            </Button>
          )}
          {onRetry && (
            <Button variant="ghost" size="sm" onClick={onRetry}>
              <RotateCcw aria-hidden />
              {t("retry")}
            </Button>
          )}
          {turn.status === "stopped" && (
            <span className="px-2 text-xs">{t("stopped")}</span>
          )}
        </div>
      )}
    </article>
  );
}

/** The regulations behind the answer, each named once. */
function BasedOn({
  sources,
  onSelect,
}: {
  sources: AssistantSource[];
  onSelect: (index: number) => void;
}) {
  const t = useTranslations("assistant.answer");
  const first = new Map<string, number>();
  sources.forEach((source, index) => {
    const title = source.regulation_title_ar || source.regulation_id;
    if (!first.has(title)) first.set(title, index);
  });

  return (
    <div className="mt-5 flex flex-col gap-2.5 border-t pt-4">
      <h4 className="text-muted-foreground text-xs font-medium">
        {t("basedOn")}
      </h4>
      <ul className="flex flex-wrap gap-2">
        {[...first].map(([title, index]) => (
          <li key={title} className="max-w-full">
            <button
              type="button"
              onClick={() => onSelect(index)}
              className="bg-secondary hover:bg-compliant-tint hover:text-compliant-foreground focus-visible:ring-ring/40 flex min-h-8 max-w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-[3px]"
            >
              <BookOpen className="size-3.5 shrink-0" aria-hidden />
              <bdi className="truncate">{title}</bdi>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
