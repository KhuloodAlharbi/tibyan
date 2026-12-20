"use client";

import type { AssistantSource } from "@backend/assistant/types";
import * as Popover from "@radix-ui/react-popover";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import type { Marker } from "./answer-text";
import { SourcePlace } from "./source-list";

const OPEN_DELAY = 150;
const CLOSE_DELAY = 200;

/**
 * The small numbered button after a claim. For a regulation source it also
 * shows a preview card: on hover, on keyboard focus, and on tap.
 *
 * Clicking (or pressing Enter) opens the source in the document panel. On a
 * touch screen the first tap opens the card instead, and the card's button
 * opens the document.
 */
export function CitationMarker({
  marker,
  label,
  active,
  source,
  onSelect,
}: {
  marker: Marker;
  label: string;
  /** Its source is the one open in the document panel */
  active: boolean;
  /** Null for a marker that has no preview (a part of the user's document) */
  source: AssistantSource | null;
  onSelect: (marker: Marker) => void;
}) {
  const t = useTranslations("assistant.answer");
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const touched = useRef(false);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function later(value: boolean, delay: number) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(value), delay);
  }

  function choose() {
    window.clearTimeout(timer.current);
    setOpen(false);
    onSelect(marker);
  }

  const button = (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      aria-expanded={source ? open : undefined}
      onPointerDown={(event) => {
        touched.current = event.pointerType !== "mouse";
      }}
      onPointerEnter={(event) => {
        if (source && event.pointerType === "mouse") later(true, OPEN_DELAY);
      }}
      onPointerLeave={(event) => {
        if (source && event.pointerType === "mouse") later(false, CLOSE_DELAY);
      }}
      onFocus={(event) => {
        // Keyboard focus only: a mouse click shouldn't pop the card up twice.
        if (source && event.currentTarget.matches(":focus-visible")) {
          window.clearTimeout(timer.current);
          setOpen(true);
        }
      }}
      onBlur={() => source && later(false, 100)}
      onClick={() => {
        if (source && touched.current && !open) {
          touched.current = false;
          setOpen(true);
          return;
        }
        choose();
      }}
      className={cn(
        // isolate: the digit keeps its own direction inside RTL text
        "focus-visible:ring-ring/40 ms-1 inline-flex h-5 min-w-5 cursor-pointer items-center justify-center gap-0.5 rounded-md border px-1.5 align-text-top text-xs font-semibold transition-colors outline-none [unicode-bidi:isolate] focus-visible:ring-[3px]",
        active
          ? "bg-compliant-foreground border-compliant-foreground text-white"
          : "border-brand-teal/50 text-compliant-foreground hover:bg-compliant-tint bg-white",
      )}
    >
      {marker.kind === "highlight" && (
        <FileText className="size-3" aria-hidden />
      )}
      {marker.index + 1}
    </button>
  );

  if (!source) return button;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Anchor asChild>
        <span ref={anchorRef}>{button}</span>
      </Popover.Anchor>
      {/* Portal: the card must not sit inside the answer's <p> */}
      <Popover.Portal>
        <Popover.Content
          role="dialog"
          aria-label={t("previewLabel", { number: marker.index + 1 })}
          sideOffset={6}
          collisionPadding={12}
          // Focus stays on the marker; Esc and an outside click still close.
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (anchorRef.current?.contains(event.target as Node)) {
              event.preventDefault();
            }
          }}
          onPointerEnter={() => window.clearTimeout(timer.current)}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") later(false, CLOSE_DELAY);
          }}
          className="bg-card z-50 flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-3 rounded-xl border p-4 shadow-lg outline-none"
        >
          <PreviewBody source={source} onView={choose} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PreviewBody({
  source,
  onView,
}: {
  source: AssistantSource;
  onView: () => void;
}) {
  const t = useTranslations("assistant.answer");
  const { before, mark, after } = excerpt(source.chunk_text, source.quote);
  return (
    <>
      <div className="flex flex-col gap-0.5">
        <p className="flex items-start gap-2 text-sm font-semibold">
          <FileText
            className="text-compliant-foreground mt-0.5 size-4 shrink-0"
            aria-hidden
          />
          <bdi>{source.regulation_title_ar || source.regulation_id}</bdi>
        </p>
        <p className="text-muted-foreground text-xs">
          <SourcePlace source={source} />
        </p>
      </div>
      <p dir="auto" className="text-sm leading-7">
        {before}
        {mark && (
          <mark className="rounded-sm bg-[#FCEBB6] box-decoration-clone px-0.5 text-inherit">
            {mark}
          </mark>
        )}
        {after}
      </p>
      <button
        type="button"
        onClick={onView}
        className="bg-compliant-foreground focus-visible:ring-ring/40 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-semibold text-white transition-opacity outline-none hover:opacity-90 focus-visible:ring-[3px]"
      >
        <FileText className="size-4" aria-hidden />
        {t("viewDocument")}
      </button>
    </>
  );
}

const BEFORE = 60;
const AFTER = 110;
const MAX_QUOTE = 200;

/**
 * A short piece of the passage with the cited words marked. Without a quote
 * (or when it isn't in the text) the passage's opening is shown unmarked.
 */
export function excerpt(text: string, quote?: string | null) {
  const flat = text.replace(/\s+/g, " ").trim();
  const wanted = quote?.replace(/\s+/g, " ").trim();
  const at = wanted ? flat.indexOf(wanted) : -1;
  if (!wanted || at < 0) {
    const cut = flat.length > MAX_QUOTE + AFTER;
    return {
      before: "",
      mark: "",
      after: cut ? `${flat.slice(0, MAX_QUOTE + AFTER).trimEnd()}…` : flat,
    };
  }
  const shown = wanted.slice(0, MAX_QUOTE);
  const start = Math.max(0, at - BEFORE);
  // Past the whole quote, even when only its start is shown.
  const end = at + wanted.length;
  return {
    before: `${start > 0 ? "…" : ""}${flat.slice(start, at)}`,
    mark: shown + (shown.length < wanted.length ? "…" : ""),
    after: `${flat.slice(end, end + AFTER)}${end + AFTER < flat.length ? "…" : ""}`,
  };
}
