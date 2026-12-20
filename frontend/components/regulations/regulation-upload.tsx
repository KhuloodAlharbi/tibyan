"use client";

import {
  pdfProblem,
  regulationConfig,
  type RegulationGroup,
  UPLOAD_PROBLEMS,
  type UploadProblem,
} from "@backend/regulations/config";
import { CheckCircle2, FileText, UploadCloud } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Sends the PDF and reports progress. Resolves to the problem, or null. */
function send(
  file: File,
  group: RegulationGroup,
  onProgress: (fraction: number) => void,
) {
  return new Promise<UploadProblem | null>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `/api/regulations/upload?${new URLSearchParams({ group, name: file.name })}`,
    );
    xhr.setRequestHeader("Content-Type", "application/pdf");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status === 201) return resolve(null);
      const problem = (xhr.response as { problem?: string } | null)?.problem;
      resolve(UPLOAD_PROBLEMS.find((p) => p === problem) ?? "storage");
    };
    xhr.onerror = () => resolve("storage");
    xhr.send(file);
  });
}

export function RegulationUpload() {
  const t = useTranslations("officer.regulations");
  const locale = useLocale();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState<RegulationGroup | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<UploadProblem | "missing" | null>(
    null,
  );
  const [saved, setSaved] = useState<string | null>(null);
  const busy = progress !== null;
  const maxSize = formatNumber(locale, regulationConfig.maxBytes / 1024 / 1024);

  function choose(chosen: File | undefined) {
    if (!chosen || busy) return;
    const issue = pdfProblem(chosen);
    setSaved(null);
    setProblem(issue);
    setFile(issue ? null : chosen);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setSaved(null);
    if (!group) return setProblem("group");
    if (!file) return setProblem("missing");
    setProblem(null);
    setProgress(0);
    const issue = await send(file, group, setProgress);
    setProgress(null);
    if (issue) return setProblem(issue);
    setSaved(file.name);
    setFile(null);
    router.refresh();
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="bg-card shadow-raised flex flex-col gap-6 rounded-2xl p-6"
    >
      <fieldset disabled={busy} className="flex flex-col gap-3">
        <legend className="mb-3 text-lg font-semibold">{t("group")}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {regulationConfig.groups.map((value) => (
            <label
              key={value}
              className={cn(
                "has-focus-visible:ring-ring/40 flex cursor-pointer flex-col gap-0.5 rounded-xl border px-4 py-3 transition-colors has-focus-visible:ring-[3px]",
                group === value
                  ? "border-primary bg-secondary"
                  : "hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name="group"
                value={value}
                checked={group === value}
                onChange={() => {
                  setGroup(value);
                  if (problem === "group") setProblem(null);
                }}
                className="sr-only"
              />
              <span className="text-sm font-semibold">
                {t(`groups.${value}.name`)}
              </span>
              <span className="text-muted-foreground text-xs">
                {t(`groups.${value}.body`)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            choose(e.dataTransfer.files[0]);
          }}
          className={cn(
            "focus-visible:ring-ring/40 flex w-full items-center gap-4 rounded-xl border-2 border-dashed px-5 py-6 text-start transition-colors outline-none focus-visible:ring-[3px]",
            dragging
              ? "border-brand-teal bg-compliant-tint"
              : "border-input bg-muted/60 hover:border-brand-teal hover:bg-compliant-tint/60",
          )}
        >
          {file ? (
            <FileText className="text-brand-teal size-7 shrink-0" aria-hidden />
          ) : (
            <UploadCloud
              className="text-brand-teal size-7 shrink-0"
              aria-hidden
            />
          )}
          <span className="flex min-w-0 flex-col gap-0.5">
            <bdi className="truncate text-sm font-semibold">
              {file ? file.name : t("drop")}
            </bdi>
            <span className="text-muted-foreground text-xs">
              {file ? t("change") : t("hint", { size: maxSize })}
            </span>
          </span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          hidden
          tabIndex={-1}
          onChange={(e) => {
            choose(e.target.files?.[0]);
            // Allow picking the same file again.
            e.target.value = "";
          }}
        />
        {busy && (
          <div
            role="progressbar"
            aria-label={t("uploading")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="bg-muted h-1.5 overflow-hidden rounded-full"
          >
            <div
              className="bg-brand-teal h-full rounded-full transition-[width]"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        )}
        {problem && (
          <p role="alert" className="text-destructive text-sm">
            {t(`problems.${problem}`, { size: maxSize })}
          </p>
        )}
        <p role="status" className="text-sm empty:hidden">
          {saved && (
            <span className="text-compliant-foreground flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                {t.rich("saved", {
                  file: () => <bdi className="font-semibold">{saved}</bdi>,
                })}
              </span>
            </span>
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={busy}>
          {busy ? t("uploading") : t("upload")}
        </Button>
        <p className="decoration-destructive text-sm font-medium underline decoration-2 underline-offset-4">
          {t("permanent")}
        </p>
      </div>
    </form>
  );
}
