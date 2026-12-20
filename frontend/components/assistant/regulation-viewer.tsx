"use client";

import type { AssistantSource, PdfRegion } from "@backend/assistant/types";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Notice } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { openPdf, regulationFileUrl } from "./regulation-pdf";

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
/** Space around and between the pages, in px */
const PAD = 12;
/** Pages this far (px) from the visible area are drawn; others are freed */
const DRAW_MARGIN = 1500;
/** Canvas width cap, for memory */
const MAX_CANVAS = 3000;

/** A highlighted part of the passage: the first box on one page */
interface Part {
  page: number;
  /** 0 to 1, from the top of the page */
  top: number;
}

/**
 * The original regulation PDF: every page in one scroll, with the cited
 * passage marked in yellow. Opens on the cited page.
 */
export function RegulationViewer({ source }: { source: AssistantSource }) {
  const t = useTranslations("assistant.sources");
  const issuer = useTranslations("assistant.sources.issuer");
  const file = source.file ?? "";
  const url = regulationFileUrl(file);
  const title = source.regulation_title_ar || source.regulation_id;

  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  // Height / width of page 1: sizes the pages that aren't drawn yet.
  const [ratio, setRatio] = useState(Math.SQRT2);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [current, setCurrent] = useState(1);
  const [part, setPart] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef(new Map<number, HTMLDivElement>());
  const frame = useRef(0);
  const placedFor = useRef<string | null>(null);
  const lastZoom = useRef(1);

  const regions = useMemo(
    () =>
      [...(source.regions ?? [])]
        .filter((r) => r.bboxes.length > 0)
        .sort((a, b) => a.page - b.page),
    [source.regions],
  );
  const parts = useMemo<Part[]>(
    () =>
      regions.map((r) => ({
        page: r.page,
        top: Math.min(...r.bboxes.map((b) => b[1])) / r.page_height_pt,
      })),
    [regions],
  );

  // Open the file (kept in a cache shared with the rest of the page).
  useEffect(() => {
    let cancelled = false;
    openPdf(url)
      .then(async (document) => {
        const first = (await document.getPage(1)).getViewport({ scale: 1 });
        if (cancelled) return;
        setRatio(first.height / first.width);
        setPdf(document);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [url]);

  // The page width follows the panel's width.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, [pdf]);

  const pageWidth = Math.max(width - PAD * 2, 200) * zoom;

  function scrollToPage(page: number, top = 0, smooth = true) {
    const scroller = scrollRef.current;
    const el = pageRefs.current.get(page);
    if (!scroller || !el) return;
    scroller.scrollTo({
      top: Math.max(0, el.offsetTop + top * el.offsetHeight - 96),
      behavior: smooth ? "smooth" : "instant",
    });
  }

  function goToPart(next: number) {
    const target = parts[next];
    if (!target) return;
    setPart(next);
    scrollToPage(target.page, target.top);
  }

  // Land on the cited passage (or its first page) once per source.
  useEffect(() => {
    if (!pdf || width === 0 || placedFor.current === source.chunk_id) return;
    placedFor.current = source.chunk_id;
    const first = parts[0];
    const id = requestAnimationFrame(() => {
      setPart(0);
      if (first) scrollToPage(first.page, first.top, false);
      else scrollToPage(source.page_start ?? 1, 0, false);
    });
    return () => cancelAnimationFrame(id);
    // scrollToPage only reads refs.
  }, [pdf, width, source.chunk_id, parts, source.page_start]);

  // Zooming keeps roughly the same spot in view.
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (scroller && lastZoom.current !== zoom) {
      const k = zoom / lastZoom.current;
      scroller.scrollTop *= k;
      scroller.scrollLeft *= k;
    }
    lastZoom.current = zoom;
  }, [zoom]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // The page "page N of M" shows: the last one that has reached the top third.
  function onScroll() {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const scroller = scrollRef.current;
      if (!scroller) return;
      const probe = scroller.scrollTop + scroller.clientHeight / 3;
      let page = 1;
      for (const [number, el] of pageRefs.current) {
        if (el.offsetTop <= probe) page = Math.max(page, number);
      }
      setCurrent(page);
    });
  }

  if (failed) return <Notice tone="error">{t("pdfCantOpen")}</Notice>;

  const total = pdf?.numPages ?? null;
  const level = ZOOMS.indexOf(zoom);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <span className="bg-noncompliant-tint text-noncompliant-foreground flex size-10 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold">
          PDF
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <bdi className="truncate text-sm font-semibold">{title}</bdi>
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <FileText className="size-3.5 shrink-0" aria-hidden />
            {source.issuer && issuer(source.issuer)}
            {source.issuer && total && " · "}
            {total && t("pdfTotal", { total })}
          </span>
        </div>
        <Button
          asChild
          variant="outline"
          size="icon"
          className="size-9 shrink-0"
        >
          <a
            href={`${url}#page=${current}`}
            target="_blank"
            rel="noreferrer"
            aria-label={t("pdfNewTab")}
            title={t("pdfNewTab")}
          >
            <ExternalLink aria-hidden />
          </a>
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2 text-xs">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t("pdfPrevious")}
            disabled={current <= 1}
            onClick={() => scrollToPage(current - 1)}
          >
            <ChevronLeft className="rtl:rotate-180" aria-hidden />
          </Button>
          <span className="tabular-nums" aria-live="polite">
            {total ? t("pdfPage", { page: current, total }) : t("pdfLoading")}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={t("pdfNext")}
            disabled={total === null || current >= total}
            onClick={() => scrollToPage(current + 1)}
          >
            <ChevronRight className="rtl:rotate-180" aria-hidden />
          </Button>
        </div>

        {parts.length > 0 && (
          <div className="flex items-center gap-0.5 rounded-full bg-[#FCEBB6] px-1">
            <Button
              variant="ghost"
              size="icon"
              className="size-7 hover:bg-black/5"
              aria-label={t("partPrevious")}
              disabled={part <= 0}
              onClick={() => goToPart(part - 1)}
            >
              <ChevronLeft className="rtl:rotate-180" aria-hidden />
            </Button>
            <span className="px-1 font-medium tabular-nums">
              {t("partOf", { part: part + 1, total: parts.length })}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="size-7 hover:bg-black/5"
              aria-label={t("partNext")}
              disabled={part >= parts.length - 1}
              onClick={() => goToPart(part + 1)}
            >
              <ChevronRight className="rtl:rotate-180" aria-hidden />
            </Button>
          </div>
        )}

        <div className="ms-auto flex items-center gap-1">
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
      </div>

      {/* Page positions run from the left in both languages. */}
      <div
        ref={scrollRef}
        dir="ltr"
        onScroll={onScroll}
        className="bg-muted/60 relative min-h-0 flex-1 overflow-auto"
      >
        {!pdf ? (
          <div
            className="bg-muted m-3 animate-pulse rounded-md"
            style={{ aspectRatio: `1 / ${ratio}` }}
          />
        ) : (
          <div
            className="flex w-max min-w-full flex-col items-center"
            style={{ gap: PAD, padding: PAD }}
          >
            {Array.from({ length: pdf.numPages }, (_, i) => i + 1).map(
              (number) => (
                <PdfPage
                  key={number}
                  pdf={pdf}
                  number={number}
                  width={pageWidth}
                  ratio={ratio}
                  region={regions.find((r) => r.page === number)}
                  active={parts[part]?.page === number}
                  rootRef={scrollRef}
                  register={(el) => {
                    if (el) pageRefs.current.set(number, el);
                    else pageRefs.current.delete(number);
                  }}
                />
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * One page. It is drawn only while it is near the visible area, and its
 * canvas is emptied when it is far away, so a long regulation stays light.
 */
function PdfPage({
  pdf,
  number,
  width,
  ratio,
  region,
  active,
  rootRef,
  register,
}: {
  pdf: PDFDocumentProxy;
  number: number;
  /** Shown width in px */
  width: number;
  ratio: number;
  region: PdfRegion | undefined;
  /** The highlighted part on show is on this page */
  active: boolean;
  rootRef: RefObject<HTMLDivElement | null>;
  register: (el: HTMLDivElement | null) => void;
}) {
  const t = useTranslations("assistant.sources");
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = holderRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setNear(entry.isIntersecting),
      { root: rootRef.current, rootMargin: `${DRAW_MARGIN}px 0px` },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [rootRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!near) {
      // Free the page's memory; the holder keeps its height.
      canvas.width = 0;
      canvas.height = 0;
      return;
    }
    let cancelled = false;
    let task: RenderTask | undefined;
    async function draw() {
      const page = await pdf.getPage(number);
      if (cancelled || !canvas) return;
      // Twice the shown width keeps small print sharp (capped for memory).
      const target = Math.min(width * 2, MAX_CANVAS);
      const viewport = page.getViewport({
        scale: target / page.getViewport({ scale: 1 }).width,
      });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      task = page.render({ canvas, viewport });
      await task.promise;
    }
    draw().catch(() => {});
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [near, pdf, number, width]);

  return (
    <div
      ref={(el) => {
        holderRef.current = el;
        register(el);
      }}
      className="relative shrink-0 bg-white shadow-sm"
      style={{ width, minHeight: width * ratio }}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={t("pdfImage", { page: number })}
        className="block h-auto w-full"
      />
      {region?.bboxes.map(([x0, y0, x1, y1], i) => (
        <span
          key={i}
          aria-hidden
          className={cn(
            "pointer-events-none absolute rounded-[2px] bg-yellow-300/45 mix-blend-multiply ring-1 ring-yellow-500/40",
            active && "ring-2 ring-yellow-600/70",
          )}
          style={{
            left: `${(x0 / region.page_width_pt) * 100}%`,
            top: `${(y0 / region.page_height_pt) * 100}%`,
            width: `${((x1 - x0) / region.page_width_pt) * 100}%`,
            height: `${((y1 - y0) / region.page_height_pt) * 100}%`,
          }}
        />
      ))}
    </div>
  );
}
