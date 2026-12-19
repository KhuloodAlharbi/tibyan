"use client";

import { requestConfig } from "@backend/config/requests";
import type { SubmittedDocument } from "@backend/requests/types";
import { ExternalLink, FileText, ImageIcon, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

// Stored name ("risk_assessment") -> label key in requests.form.documents.
const LABEL_KEY = Object.fromEntries(
  Object.entries(requestConfig.storage.blobNames).map(([key, slot]) => [
    slot,
    key,
  ]),
) as Record<string, keyof typeof requestConfig.storage.blobNames>;

/**
 * One tab per submitted document, showing one preview at a time: the
 * browser's PDF viewer for PDFs, the picture for images. The file comes
 * from /api/requests/{id}/documents/{slot}, which redirects to a
 * short-lived read-only Azure link.
 */
export function DocumentViewer({
  requestId,
  documents,
}: {
  requestId: string;
  documents: SubmittedDocument[];
}) {
  const t = useTranslations("requests.detail");
  const labels = useTranslations("requests.form.documents");
  const locale = useLocale();
  const baseId = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = useState(0);
  // The preview whose file has finished loading (hides "Loading document").
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  if (documents.length === 0) {
    return <p className="text-muted-foreground text-sm">{t("noDocuments")}</p>;
  }

  const doc = documents[active];
  const src = `/api/requests/${requestId}/documents/${doc.slot}`;
  const label = (d: SubmittedDocument) =>
    LABEL_KEY[d.slot] ? labels(LABEL_KEY[d.slot]) : d.slot;

  // Arrow keys move between tabs (WAI-ARIA tabs pattern), flipped in RTL.
  function onKeyDown(e: React.KeyboardEvent) {
    const rtl = document.dir === "rtl";
    const step =
      e.key === (rtl ? "ArrowLeft" : "ArrowRight")
        ? 1
        : e.key === (rtl ? "ArrowRight" : "ArrowLeft")
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = (active + step + documents.length) % documents.length;
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label={t("documents")}
        onKeyDown={onKeyDown}
        className="flex flex-wrap gap-2"
      >
        {documents.map((d, i) => {
          const Icon = d.kind === "pdf" ? FileText : ImageIcon;
          const selected = i === active;
          return (
            <button
              key={d.slot}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${i}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(i)}
              className={cn(
                "focus-visible:ring-ring/40 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium outline-none focus-visible:ring-[3px]",
                selected
                  ? "bg-foreground text-background border-foreground"
                  : "border-border hover:bg-muted",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              {label(d)}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${active}`}
        className="flex flex-col gap-3"
      >
        <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {doc.kind.toUpperCase()} ·{" "}
            {formatNumber(locale, doc.sizeBytes / 1024 / 1024, {
              maximumFractionDigits: 1,
            })}{" "}
            MB
          </span>
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="text-compliant-foreground focus-visible:ring-ring/40 inline-flex items-center gap-1.5 rounded-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
          >
            {t("openNewTab")}
            <ExternalLink className="size-4 rtl:-scale-x-100" aria-hidden />
          </a>
        </div>

        <div className="relative min-h-48">
          {/* Until the file arrives: a message over the preview area. */}
          {loadedSrc !== src && (
            <div
              role="status"
              className="bg-muted text-muted-foreground absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-xl text-sm font-medium"
            >
              <Loader2 className="size-5 animate-spin" aria-hidden />
              {t("loadingDocument")}
            </div>
          )}
          {/* A new key per document, so switching tabs loads the new file. */}
          {doc.kind === "pdf" ? (
            <iframe
              key={src}
              src={src}
              title={label(doc)}
              onLoad={() => setLoadedSrc(src)}
              className="border-border bg-muted h-[75vh] w-full rounded-xl border"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- the file is a redirect to a short-lived Azure link, which next/image can't optimize.
            <img
              key={src}
              src={src}
              alt={label(doc)}
              onLoad={() => setLoadedSrc(src)}
              onError={() => setLoadedSrc(src)}
              className="border-border bg-muted mx-auto max-h-[75vh] w-auto rounded-xl border object-contain"
            />
          )}
        </div>
      </div>
    </div>
  );
}
