"use client";

import type { DocumentHighlight } from "@backend/assistant/types";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";

import { Notice } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { type Box, findText } from "@/lib/assistant/find-text";
import { cn } from "@/lib/utils";

const TONE = {
  compliant: {
    key: "compliant",
    mark: "bg-compliant/35 outline-compliant",
    badge: "bg-compliant-tint text-compliant-foreground",
  },
  "needs-review": {
    key: "needsReview",
    mark: "bg-review/35 outline-review",
    badge: "bg-review-tint text-review-foreground",
  },
  "non-compliant": {
    key: "nonCompliant",
    mark: "bg-noncompliant/30 outline-noncompliant",
    badge: "bg-noncompliant-tint text-noncompliant-foreground",
  },
} as const;

/** The document the user sent, with the parts the answer is about marked. */
export function DocumentView({
  file,
  name = file.name,
  documentRef = null,
  highlights,
  selected,
  onSelect,
}: {
  file: File;
  name?: string;
  /** Which request document this is, or null for the attached file */
  documentRef?: string | null;
  /** All of the answer's; only this document's are shown */
  highlights: DocumentHighlight[];
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  const t = useTranslations("assistant.document");
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [found, setFound] = useState<{ page: number; boxes: Box[][] } | null>(
    null,
  );

  // Opening a highlight turns to its page.
  const [shown, setShown] = useState<DocumentHighlight | null>(null);
  const isHere = (highlight: DocumentHighlight) =>
    (highlight.document ?? null) === documentRef;
  const chosen = selected === null ? undefined : highlights[selected];
  const open = chosen && isHere(chosen) ? chosen : null;
  if (open !== shown) {
    setShown(open);
    if (open) setPage(open.page_number);
  }

  const safePage = Math.min(page, pageCount);
  const boxes = found?.page === safePage ? found.boxes : [];
  const notFound =
    open &&
    found?.page === open.page_number &&
    safePage === open.page_number &&
    selected !== null &&
    open.scope !== "page" &&
    boxes[selected]?.length === 0;
  const wholePage = open?.scope === "page" && safePage === open.page_number;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <bdi className="truncate text-sm font-semibold">{name}</bdi>
        {pageCount > 1 && (
          <div className="flex shrink-0 items-center gap-1 text-sm">
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("previous")}
              disabled={safePage === 1}
              onClick={() => setPage(safePage - 1)}
            >
              <ChevronLeft className="rtl:rotate-180" aria-hidden />
            </Button>
            <span className="tabular-nums">
              {t("pageOf", { page: safePage, total: pageCount })}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("next")}
              disabled={safePage === pageCount}
              onClick={() => setPage(safePage + 1)}
            >
              <ChevronRight className="rtl:rotate-180" aria-hidden />
            </Button>
          </div>
        )}
      </div>

      {notFound && (
        <Notice tone="pending">{t("notFound", { page: safePage })}</Notice>
      )}
      {wholePage && (
        <Notice tone="pending">{t("wholePage", { page: safePage })}</Notice>
      )}

      <DocumentPage
        file={file}
        name={name}
        documentRef={documentRef}
        page={safePage}
        highlights={highlights}
        onPageCount={setPageCount}
        onFound={setFound}
      >
        {/* Frames the cited page without marking any of its words. */}
        {wholePage && (
          <div
            aria-hidden
            className="border-review pointer-events-none absolute inset-0 border-4 border-dashed"
          />
        )}
        {boxes.map((list, i) =>
          list.map(([left, top, right, bottom], j) => (
            <button
              key={`${i}-${j}`}
              type="button"
              tabIndex={j === 0 ? 0 : -1}
              aria-label={t("openPart", { number: i + 1 })}
              aria-pressed={i === selected}
              onClick={() => onSelect(i)}
              className={cn(
                "absolute cursor-pointer rounded-[2px] mix-blend-multiply transition-[outline-width]",
                TONE[highlights[i]?.status ?? "compliant"].mark,
                i === selected ? "outline-2" : "outline-0",
              )}
              style={{
                left: `${left * 100}%`,
                top: `${top * 100}%`,
                width: `${(right - left) * 100}%`,
                height: `${(bottom - top) * 100}%`,
              }}
            />
          )),
        )}
      </DocumentPage>

      {highlights.some(isHere) ? (
        <ol className="divide-border flex flex-col divide-y">
          {highlights.map((highlight, i) => {
            if (!isHere(highlight)) return null;
            const tone = highlight.status && TONE[highlight.status];
            return (
              <li key={i}>
                <button
                  type="button"
                  aria-pressed={i === selected}
                  onClick={() => onSelect(i)}
                  className={cn(
                    "focus-visible:ring-ring/40 flex w-full cursor-pointer gap-3 rounded-md px-2 py-3 text-start text-sm transition-colors outline-none focus-visible:ring-[3px]",
                    i === selected ? "bg-secondary" : "hover:bg-muted",
                  )}
                >
                  <span className="font-semibold tabular-nums">{i + 1}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                      {t("page", { page: highlight.page_number })}
                      {tone && (
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 font-semibold",
                            tone.badge,
                          )}
                        >
                          {t(`status.${tone.key}`)}
                        </span>
                      )}
                    </span>
                    <span dir="auto" className="line-clamp-3 leading-6">
                      {highlight.text}
                    </span>
                    {highlight.note && (
                      <span dir="auto" className="font-medium">
                        {highlight.note}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-muted-foreground text-sm">{t("noHighlights")}</p>
      )}
    </div>
  );
}

async function openPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  // Without wasm/ some scanned pages stay blank (scripts/copy-pdfjs.mjs).
  return pdfjs.getDocument({
    data: await file.arrayBuffer(),
    wasmUrl: "/pdfjs/wasm/",
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    cMapUrl: "/pdfjs/cmaps/",
    iccUrl: "/pdfjs/iccs/",
  });
}

/** One page of a PDF, or an image, with marks placed on top of it. */
function DocumentPage({
  file,
  name,
  documentRef,
  page,
  highlights,
  onPageCount,
  onFound,
  children,
}: {
  file: File;
  name: string;
  documentRef: string | null;
  page: number;
  highlights: DocumentHighlight[];
  onPageCount: (count: number) => void;
  /** Where each highlight is on this page; empty if it isn't here */
  onFound: (found: { page: number; boxes: Box[][] }) => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("assistant.document");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);

  useEffect(() => {
    let cancelled = false;
    let close = () => {};

    async function open() {
      if (isPdf) {
        const task = await openPdf(file);
        close = () => void task.destroy();
        if (cancelled) return close();
        const document = await task.promise;
        if (cancelled) return;
        onPageCount(document.numPages);
        setPdf(document);
      } else {
        const image = await createImageBitmap(file);
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return image.close();
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext("2d")?.drawImage(image, 0, 0);
        image.close();
        onPageCount(1);
      }
    }
    open().catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      close();
    };
  }, [file, isPdf, onPageCount]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    async function draw(document: PDFDocumentProxy) {
      const current = await document.getPage(page);
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      // Twice the panel's width keeps small print sharp.
      const width = Math.max(canvas.parentElement?.clientWidth ?? 0, 400) * 2;
      const scale = width / current.getViewport({ scale: 1 }).width;
      const viewport = current.getViewport({ scale });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      task = current.render({ canvas, viewport });
      await task.promise;
    }
    draw(pdf).catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, page]);

  useEffect(() => {
    let cancelled = false;
    async function locate() {
      const current = pdf && (await pdf.getPage(page));
      const boxes = await Promise.all(
        highlights.map(async (highlight): Promise<Box[]> => {
          if (
            highlight.scope === "page" ||
            highlight.page_number !== page ||
            (highlight.document ?? null) !== documentRef
          ) {
            return [];
          }
          // Boxes mark whole paragraphs, so the exact words come first.
          const words = current ? await findText(current, highlight.text) : [];
          return words.length ? words : (highlight.boxes ?? []);
        }),
      );
      if (!cancelled) onFound({ page, boxes });
    }
    if (pdf || !isPdf) locate().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdf, isPdf, page, highlights, documentRef, onFound]);

  if (failed) return <Notice tone="error">{t("cantOpen")}</Notice>;
  return (
    // Page positions run from the left in both languages.
    <div
      dir="ltr"
      className="relative overflow-hidden rounded-lg border bg-white shadow-md"
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={t("pageImage", { name, page })}
        className="block h-auto w-full"
      />
      {children}
    </div>
  );
}
