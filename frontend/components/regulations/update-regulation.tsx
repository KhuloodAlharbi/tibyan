"use client";

import {
  pdfProblem,
  regulationConfig,
  UPDATE_PROBLEMS,
  type UpdateProblem,
} from "@backend/regulations/config";
import { FileUp, LoaderCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { useRouter } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";

async function send(path: string, file: File): Promise<UpdateProblem | null> {
  try {
    const response = await fetch(
      `/api/regulations/update?${new URLSearchParams({ path })}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/pdf" },
        body: file,
      },
    );
    if (response.ok) return null;
    const problem = (
      (await response.json().catch(() => null)) as { problem?: string } | null
    )?.problem;
    return UPDATE_PROBLEMS.find((p) => p === problem) ?? "storage";
  } catch {
    return "storage";
  }
}

/**
 * An icon button that uploads a new version of one regulation, in its place.
 * The status goes back to waiting until the pipeline processes it.
 */
export function UpdateRegulation({
  path,
  title,
}: {
  path: string;
  title: string;
}) {
  const t = useTranslations("officer.regulations.update");
  const locale = useLocale();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const tipId = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<UpdateProblem | null>(null);
  const maxSize = formatNumber(locale, regulationConfig.maxBytes / 1024 / 1024);

  async function choose(file: File | undefined) {
    if (!file || busy) return;
    const issue = pdfProblem(file);
    if (issue) return setProblem(issue);
    setProblem(null);
    setBusy(true);
    const failed = await send(path, file);
    setBusy(false);
    if (failed) return setProblem(failed);
    router.refresh();
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <span className="group relative">
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          aria-label={`${t("label")}: ${title}`}
          aria-describedby={tipId}
          className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/40 inline-flex size-8 items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-[3px] disabled:opacity-50"
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <FileUp className="size-4" aria-hidden />
          )}
        </button>
        <span
          id={tipId}
          role="tooltip"
          className="bg-foreground text-background pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 -translate-x-1/2 rounded-md px-2 py-1 text-xs whitespace-nowrap opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
        >
          {busy ? t("uploading") : t("label")}
        </span>
      </span>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        hidden
        tabIndex={-1}
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          // Allow picking the same file again.
          e.target.value = "";
        }}
      />
      {problem && (
        <span role="alert" className="text-destructive max-w-64 text-xs">
          {t(`problems.${problem}`, { size: maxSize })}
        </span>
      )}
    </span>
  );
}
