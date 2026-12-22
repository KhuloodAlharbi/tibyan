/** pdf.js, loaded only when a PDF has to be drawn. */
export async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  return pdfjs;
}

/**
 * Copied from pdfjs-dist by scripts/copy-pdfjs.mjs: without wasm/ a scanned
 * page (CCITT, JBIG2, JPEG 2000) stays blank.
 */
export const PDFJS_FILES = {
  wasmUrl: "/pdfjs/wasm/",
  standardFontDataUrl: "/pdfjs/standard_fonts/",
  cMapUrl: "/pdfjs/cmaps/",
  iccUrl: "/pdfjs/iccs/",
};
