// Browser upload of one file straight to Azure Storage, using the short-lived
// link from startSubmission. XHR (not fetch) for upload progress.
// Never log the URL: it contains the SAS token.

import type { UploadTarget } from "@backend/requests/types";

export type UploadOutcome = "done" | "failed" | "expired" | "cancelled";

export function uploadFile(
  file: File,
  target: Pick<UploadTarget, "url" | "contentType">,
  {
    onProgress,
    signal,
  }: { onProgress: (fraction: number) => void; signal: AbortSignal },
): Promise<UploadOutcome> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve("cancelled");
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    signal.addEventListener("abort", abort, { once: true });
    const finish = (outcome: UploadOutcome) => {
      signal.removeEventListener("abort", abort);
      resolve(outcome);
    };

    xhr.open("PUT", target.url);
    xhr.setRequestHeader("x-ms-blob-type", "BlockBlob");
    xhr.setRequestHeader("Content-Type", target.contentType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status === 201) {
        onProgress(1);
        finish("done");
      } else {
        // 403: the link expired (or was refused). A fresh start issues new links.
        finish(xhr.status === 403 ? "expired" : "failed");
      }
    };
    xhr.onerror = () => finish("failed");
    xhr.ontimeout = () => finish("failed");
    xhr.onabort = () => finish("cancelled");
    xhr.send(file);
  });
}
