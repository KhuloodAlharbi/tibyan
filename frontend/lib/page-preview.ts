import { useEffect, useState } from "react";

import { loadPdfjs, PDFJS_FILES } from "./pdfjs";

const WIDTH = 360; // px; sharp at the sizes it is shown

// A small picture of each attached file's first page, by file key. Drawn in
// the browser: nothing is sent anywhere.
const previews = new Map<string, Promise<string | null>>();

async function draw(file: File) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await loadPdfjs();
    const task = pdfjs.getDocument({
      data: await file.arrayBuffer(),
      ...PDFJS_FILES,
    });
    try {
      const page = await (await task.promise).getPage(1);
      const { width } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: WIDTH / width });
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
    } finally {
      void task.destroy();
    }
  } else {
    const image = await createImageBitmap(file);
    canvas.width = WIDTH;
    canvas.height = Math.round((image.height * WIDTH) / image.width);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
  }
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, "image/jpeg", 0.85),
  );
  return blob && URL.createObjectURL(blob);
}

export function dropPreview(key: string) {
  const preview = previews.get(key);
  previews.delete(key);
  void preview?.then((src) => src && URL.revokeObjectURL(src));
}

/** The first page as an image URL; null until drawn, or if it can't be. */
export function usePagePreview(key?: string, file?: File) {
  const [shown, setShown] = useState<{ key: string; src: string | null }>();
  useEffect(() => {
    if (!key || !file) return;
    let current = true;
    let preview = previews.get(key);
    if (!preview) {
      // A damaged or locked file only loses its picture; the server checks it.
      preview = draw(file).catch(() => null);
      previews.set(key, preview);
    }
    void preview.then((src) => {
      if (current) setShown({ key, src });
    });
    return () => {
      current = false;
    };
  }, [key, file]);
  return shown && shown.key === key ? shown.src : null;
}
