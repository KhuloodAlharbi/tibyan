"use client";

import type { PdfRegion } from "@backend/assistant/types";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The app's route for a regulation PDF (frontend/app/api/regulations/file) */
export function regulationFileUrl(file: string) {
  return `/api/regulations/file?path=${encodeURIComponent(file)}`;
}

// Open PDFs, kept while the page is open: going back to a source is instant.
const opened = new Map<string, Promise<PDFDocumentProxy>>();

function openPdf(url: string) {
  let pdf = opened.get(url);
  if (!pdf) {
    pdf = import("pdfjs-dist").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      // Range requests: a big regulation is loaded a page at a time.
      return pdfjs.getDocument({
        url,
        disableAutoFetch: true,
        disableStream: true,
      }).promise;
    });
    pdf.catch(() => opened.delete(url));
    opened.set(url, pdf);
  }
  return pdf;
}

/**
 * One page of a regulation PDF with the cited passage highlighted.
 * Boxes come in PDF points (origin top-left) on a page of
 * page_width_pt x page_height_pt, so they're placed as a share of the
 * rendered page: they stay right at any width.
 */
export function RegulationPdf({
  file,
  regions,
}: {
  /** raw/regulations/{regulator}/<file>.pdf */
  file: string;
  regions: PdfRegion[];
}) {
  const t = useTranslations("assistant.sources");
  const url = regulationFileUrl(file);
  const pages = [...new Set(regions.map((r) => r.page))].sort((a, b) => a - b);
  const [page, setPage] = useState(pages[0] ?? 1);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const firstMarkRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let cancelled = false;
    openPdf(url)
      .then((document) => !cancelled && setPdf(document))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    async function draw(document: PDFDocumentProxy) {
      const current = await document.getPage(page);
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      // Twice the panel's width keeps small print sharp.
      const width = Math.max(canvas.parentElement?.clientWidth ?? 0, 300) * 2;
      const scale = width / current.getViewport({ scale: 1 }).width;
      const viewport = current.getViewport({ scale });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      task = current.render({ canvas, viewport });
      await task.promise;
      if (!cancelled) setDrawn((n) => n + 1);
    }
    draw(pdf).catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, page]);

  // Bring the passage into view once the page is drawn.
  useEffect(() => {
    if (drawn > 0) {
      firstMarkRef.current?.scrollIntoView({
        block: "center",
        behavior: "smooth",
      });
    }
  }, [drawn]);

  if (failed) return <Notice tone="error">{t("pdfCantOpen")}</Notice>;

  const total = pdf?.numPages ?? null;
  const marks = regions
    .filter((r) => r.page === page)
    .flatMap((r) =>
      r.bboxes.map(([x0, y0, x1, y1]) => ({
        left: x0 / r.page_width_pt,
        top: y0 / r.page_height_pt,
        width: (x1 - x0) / r.page_width_pt,
        height: (y1 - y0) / r.page_height_pt,
      })),
    );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label={t("pdfPrevious")}
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft className="rtl:rotate-180" aria-hidden />
          </Button>
          <span className="tabular-nums">
            {total ? t("pdfPage", { page, total }) : t("pdfLoading")}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label={t("pdfNext")}
            disabled={total === null || page >= total}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight className="rtl:rotate-180" aria-hidden />
          </Button>
        </div>
        <a
          href={`${url}#page=${page}`}
          target="_blank"
          rel="noreferrer"
          className="text-compliant-foreground inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
        >
          {t("pdfOpenFull")}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </div>

      {pages.length > 1 && (
        <div
          role="group"
          aria-label={t("pdfHighlighted")}
          className="flex flex-wrap gap-1"
        >
          {pages.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === page}
              onClick={() => setPage(p)}
              className={cn(
                "cursor-pointer rounded-full px-2 py-0.5 text-xs tabular-nums",
                p === page
                  ? "bg-review/35 text-foreground font-semibold"
                  : "bg-muted hover:bg-secondary",
              )}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {/* Page positions run from the left in both languages. */}
      <div
        dir="ltr"
        className="relative overflow-hidden rounded-md border bg-white shadow-sm"
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={t("pdfImage", { page })}
          className="block h-auto w-full"
        />
        {pdf &&
          marks.map((mark, i) => (
            <span
              key={i}
              ref={i === 0 ? firstMarkRef : undefined}
              aria-hidden
              className="pointer-events-none absolute rounded-[2px] bg-yellow-300/40 mix-blend-multiply"
              style={{
                left: `${mark.left * 100}%`,
                top: `${mark.top * 100}%`,
                width: `${mark.width * 100}%`,
                height: `${mark.height * 100}%`,
              }}
            />
          ))}
      </div>
    </div>
  );
}
