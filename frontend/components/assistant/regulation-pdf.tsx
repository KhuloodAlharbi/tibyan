"use client";

import type { PdfRegion } from "@backend/assistant/types";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useCallback, useEffect, useRef, useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The app's route for a regulation PDF (frontend/app/api/regulations/file) */
export function regulationFileUrl(file: string) {
  return `/api/regulations/file?path=${encodeURIComponent(file)}`;
}

// Open PDFs, kept while the page is open: going back to a source is instant.
const opened = new Map<string, Promise<PDFDocumentProxy>>();

export function openPdf(url: string) {
  let pdf = opened.get(url);
  if (!pdf) {
    pdf = import("pdfjs-dist").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      // Range requests: a big regulation is loaded a page at a time.
      // The /pdfjs/ files are copied from pdfjs-dist by scripts/copy-pdfjs.mjs:
      // without wasm/ a scanned page (CCITT, JBIG2, JPEG 2000) stays blank.
      return pdfjs.getDocument({
        url,
        wasmUrl: "/pdfjs/wasm/",
        standardFontDataUrl: "/pdfjs/standard_fonts/",
        cMapUrl: "/pdfjs/cmaps/",
        iccUrl: "/pdfjs/iccs/",
        disableAutoFetch: true,
        disableStream: true,
      }).promise;
    });
    pdf.catch(() => opened.delete(url));
    opened.set(url, pdf);
  }
  return pdf;
}

const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];

/**
 * A regulation PDF with the cited passage highlighted: a page in the
 * sources panel, and a larger view with zoom.
 */
export function RegulationPdf({
  file,
  regions,
  title,
}: {
  /** raw/regulations/{regulator}/<file>.pdf */
  file: string;
  regions: PdfRegion[];
  /** The regulation's name, for the larger view */
  title: string;
}) {
  const t = useTranslations("assistant.sources");
  const url = regulationFileUrl(file);
  const pages = [...new Set(regions.map((r) => r.page))].sort((a, b) => a - b);
  const [page, setPage] = useState(pages[0] ?? 1);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const close = useCallback(() => setExpanded(false), []);

  useEffect(() => {
    let cancelled = false;
    openPdf(url)
      .then((document) => !cancelled && setPdf(document))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (failed) return <Notice tone="error">{t("pdfCantOpen")}</Notice>;

  const nav = (
    <PageNav
      page={page}
      total={pdf?.numPages ?? null}
      pages={pages}
      onPage={setPage}
    />
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        {nav}
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={() => setExpanded(true)}
        >
          <Maximize2 className="size-3.5" aria-hidden />
          {t("pdfExpand")}
        </Button>
      </div>
      <PageView pdf={pdf} page={page} regions={regions} zoom={1} />

      {expanded && (
        <Expanded title={title} url={url} page={page} nav={nav} onClose={close}>
          {(zoom) => (
            <PageView pdf={pdf} page={page} regions={regions} zoom={zoom} />
          )}
        </Expanded>
      )}
    </div>
  );
}

/** Previous / next, "Page 8 of 14", and the pages that hold the passage. */
function PageNav({
  page,
  total,
  pages,
  onPage,
}: {
  page: number;
  total: number | null;
  pages: number[];
  onPage: (page: number) => void;
}) {
  const t = useTranslations("assistant.sources");
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs">
      <Button
        variant="ghost"
        size="icon"
        className="size-7"
        aria-label={t("pdfPrevious")}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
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
        onClick={() => onPage(page + 1)}
      >
        <ChevronRight className="rtl:rotate-180" aria-hidden />
      </Button>
      {pages.length > 1 && (
        <span
          role="group"
          aria-label={t("pdfHighlighted")}
          className="ms-1 flex flex-wrap gap-1"
        >
          {pages.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === page}
              onClick={() => onPage(p)}
              className={cn(
                "cursor-pointer rounded-full px-2 py-0.5 tabular-nums transition-colors",
                p === page
                  ? "bg-review/35 text-foreground font-semibold"
                  : "bg-muted hover:bg-secondary",
              )}
            >
              {p}
            </button>
          ))}
        </span>
      )}
    </div>
  );
}

/**
 * One page with yellow marks over the passage. Boxes come in PDF points
 * (origin top-left) on a page of page_width_pt x page_height_pt, so they're
 * placed as a share of the drawn page: right at any width or zoom.
 */
function PageView({
  pdf,
  page,
  regions,
  zoom,
}: {
  pdf: PDFDocumentProxy | null;
  page: number;
  regions: PdfRegion[];
  /** 1 = the page fits the width */
  zoom: number;
}) {
  const t = useTranslations("assistant.sources");
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const firstMarkRef = useRef<HTMLSpanElement>(null);
  const [drawn, setDrawn] = useState(0);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    async function draw(document: PDFDocumentProxy) {
      const current = await document.getPage(page);
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      // Twice the shown width keeps small print sharp (capped for memory).
      const shown = Math.max(scrollRef.current?.clientWidth ?? 0, 300) * zoom;
      const width = Math.min(shown * 2, 5000);
      const scale = width / current.getViewport({ scale: 1 }).width;
      const viewport = current.getViewport({ scale });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      task = current.render({ canvas, viewport });
      await task.promise;
      if (!cancelled) setDrawn((n) => n + 1);
    }
    draw(pdf).catch(() => {});
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, page, zoom]);

  // Bring the passage into view once the page is drawn.
  useEffect(() => {
    if (drawn > 0) {
      firstMarkRef.current?.scrollIntoView({
        block: "center",
        inline: "center",
        behavior: "smooth",
      });
    }
  }, [drawn]);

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
    // Page positions run from the left in both languages.
    <div
      ref={scrollRef}
      dir="ltr"
      className="bg-muted/40 overflow-auto rounded-md border"
    >
      <div
        className="relative bg-white shadow-sm"
        style={{ width: `${zoom * 100}%` }}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={t("pdfImage", { page })}
          className="block h-auto w-full"
        />
        {!pdf || drawn === 0 ? (
          <div className="bg-muted absolute inset-0 min-h-40 animate-pulse" />
        ) : (
          marks.map((mark, i) => (
            <span
              key={i}
              ref={i === 0 ? firstMarkRef : undefined}
              aria-hidden
              className="pointer-events-none absolute rounded-[2px] bg-yellow-300/45 mix-blend-multiply ring-1 ring-yellow-500/40"
              style={{
                left: `${mark.left * 100}%`,
                top: `${mark.top * 100}%`,
                width: `${mark.width * 100}%`,
                height: `${mark.height * 100}%`,
              }}
            />
          ))
        )}
      </div>
    </div>
  );
}

/** The larger view: most of the screen, with zoom. Esc or X closes it. */
function Expanded({
  title,
  url,
  page,
  nav,
  onClose,
  children,
}: {
  title: string;
  url: string;
  page: number;
  nav: React.ReactNode;
  onClose: () => void;
  children: (zoom: number) => React.ReactNode;
}) {
  const t = useTranslations("assistant.sources");
  const [zoom, setZoom] = useState(1);
  const closeRef = useRef<HTMLButtonElement>(null);
  const level = ZOOMS.indexOf(zoom);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      back?.focus();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6">
      <div
        aria-hidden
        onClick={onClose}
        className="bg-primary/50 absolute inset-0 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="bg-card relative flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-xl border shadow-2xl"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3">
          <bdi className="min-w-0 flex-1 truncate font-semibold">{title}</bdi>
          {nav}
          <div className="flex items-center gap-1 text-xs">
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("pdfZoomOut")}
              disabled={level <= 0}
              onClick={() => setZoom(ZOOMS[level - 1])}
            >
              <ZoomOut aria-hidden />
            </Button>
            <span className="w-11 text-center tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("pdfZoomIn")}
              disabled={level >= ZOOMS.length - 1}
              onClick={() => setZoom(ZOOMS[level + 1])}
            >
              <ZoomIn aria-hidden />
            </Button>
          </div>
          <a
            href={`${url}#page=${page}`}
            target="_blank"
            rel="noreferrer"
            className="text-compliant-foreground inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline"
          >
            {t("pdfOpenFull")}
            <ExternalLink className="size-3" aria-hidden />
          </a>
          <Button
            ref={closeRef}
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t("pdfClose")}
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        </div>
        <div className="min-h-0 flex-1 p-3 sm:p-5 [&>div]:mx-auto [&>div]:h-full">
          {children(zoom)}
        </div>
      </div>
    </div>
  );
}
