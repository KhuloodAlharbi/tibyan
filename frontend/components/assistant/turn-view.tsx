"use client";

import type { AssistantSource } from "@backend/assistant/types";
import { Check, Copy, FileText, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { ReviewRunning } from "@/components/brand/elements";
import { Button } from "@/components/ui/button";
import type { Turn } from "@/lib/assistant/types";
import { cn } from "@/lib/utils";

import { AnswerText, type Marker } from "./answer-text";

export function TurnView({
  turn,
  selected,
  onSelect,
  onRetry,
}: {
  turn: Turn;
  selected: Marker | null;
  onSelect: (marker: Marker) => void;
  /** Only the last question can be asked again */
  onRetry?: () => void;
}) {
  const t = useTranslations("assistant.answer");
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
    <article className="flex flex-col gap-4">
      {/* The question sits on the right in both languages, as in chat apps. */}
      <div className="bg-info-tint ml-auto flex max-w-[85%] flex-col gap-1.5 rounded-2xl rounded-br-sm px-4 py-3">
        <h3 dir="auto" className="font-medium whitespace-pre-line">
          {turn.question}
        </h3>
        {turn.fileName && (
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <FileText className="size-3.5 shrink-0" aria-hidden />
            <bdi className="truncate">{turn.fileName}</bdi>
          </p>
        )}
      </div>

      {(turn.text || streaming) && (
        <div
          aria-busy={streaming}
          className="bg-card rounded-2xl border px-5 py-5 shadow-sm"
        >
          {turn.text ? (
            <AnswerText
              text={turn.text}
              sources={turn.sources}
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

          {turn.text && !streaming && (
            <div className="mt-4 flex items-center gap-2 border-t pt-3">
              {turn.sources.length > 0 && (
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {t("sourcesLabel")}
                  </span>
                  <ul className="flex min-w-0 gap-2 overflow-x-auto py-1">
                    {turn.sources.map((source, i) => (
                      <li key={source.chunk_id} className="shrink-0">
                        <SourceChip
                          source={source}
                          number={i + 1}
                          active={
                            selected?.kind === "source" && selected.index === i
                          }
                          onSelect={() =>
                            onSelect({ kind: "source", index: i })
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="text-muted-foreground ms-auto flex shrink-0 items-center gap-1">
                <Button variant="ghost" size="sm" onClick={copy}>
                  {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                  <span aria-live="polite">
                    {copied ? t("copied") : t("copy")}
                  </span>
                </Button>
                {onRetry && (
                  <Button variant="ghost" size="sm" onClick={onRetry}>
                    <RotateCcw aria-hidden />
                    {t("retry")}
                  </Button>
                )}
              </div>
            </div>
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

      {/* With an answer, copy and retry sit in the card; here only what has no card */}
      {!streaming && (!turn.text || turn.status === "stopped") && (
        <div className="text-muted-foreground -mt-2 flex items-center gap-1">
          {!turn.text && onRetry && (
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

/** One source under the answer: its number, name and pages. */
function SourceChip({
  source,
  number,
  active,
  onSelect,
}: {
  source: AssistantSource;
  number: number;
  active: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations("assistant.sources");
  const { page_start: start, page_end: end } = source;
  const pages =
    start == null
      ? null
      : end == null || end === start
        ? String(start)
        : `${start}–${end}`;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        "focus-visible:ring-ring/40 inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border px-3 text-xs transition-colors outline-none focus-visible:ring-[3px]",
        active
          ? "border-brand-teal bg-compliant-tint text-foreground"
          : "bg-card text-muted-foreground hover:bg-muted",
      )}
    >
      <span className="text-compliant-foreground font-semibold tabular-nums">
        {number}
      </span>
      <bdi className="max-w-40 truncate">
        {source.regulation_title_ar || source.regulation_id}
      </bdi>
      {pages && <span>· {t("pagesShort", { pages })}</span>}
    </button>
  );
}
