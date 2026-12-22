"use client";

import {
  pdfProblem,
  regulationConfig,
  type RegulationGroup,
  UPLOAD_PROBLEMS,
  type UploadProblem,
} from "@backend/regulations/config";
import { Check, CheckCircle2, FileText, UploadCloud } from "lucide-react";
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
      aria-labelledby="regulation-upload"
      className="bg-card shadow-raised flex flex-col gap-6 rounded-2xl p-6 lg:sticky lg:top-20"
    >
      <h2 id="regulation-upload" className="text-lg font-semibold">
        {t("add")}
      </h2>

      <fieldset disabled={busy} className="flex flex-col">
        <legend className="mb-3">
          <Step number={formatNumber(locale, 1)} done={group !== null}>
            {t("group")}
          </Step>
        </legend>
        <div className="flex flex-col gap-2">
          {regulationConfig.groups.map((value) => (
            <label
              key={value}
              className={cn(
                "has-focus-visible:ring-ring/40 flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 transition-colors has-focus-visible:ring-[3px]",
                group === value
                  ? "border-brand bg-compliant-tint/60"
                  : "hover:border-brand/60 hover:bg-muted",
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
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-semibold">
                  {t(`groups.${value}.name`)}
                </span>
                <span className="text-muted-foreground text-xs">
                  {t(`groups.${value}.body`)}
                </span>
              </span>
              <span
                aria-hidden
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                  group === value &&
                    "bg-brand text-brand-foreground border-transparent",
                )}
              >
                {group === value && <Check className="size-3.5" />}
              </span>
            </label>
          ))}
        </div>
        {problem === "group" && (
          <p role="alert" className="text-destructive mt-2 text-sm">
            {t("problems.group")}
          </p>
        )}
      </fieldset>

      <div className="flex flex-col gap-3">
        <Step number={formatNumber(locale, 2)} done={file !== null}>
          {t("file")}
        </Step>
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
            "group focus-visible:ring-ring/40 flex min-h-40 w-full flex-col items-center justify-center gap-3 rounded-xl border-2 px-4 py-5 text-center transition-colors outline-none focus-visible:ring-[3px]",
            file ? "border-brand border-solid" : "border-dashed",
            dragging
              ? "border-brand bg-compliant-tint"
              : !file &&
                  "border-input bg-muted/60 hover:border-brand hover:bg-compliant-tint/60",
          )}
        >
          <span
            className={cn(
              "bg-brand/15 text-brand-navy flex size-12 items-center justify-center rounded-full transition-transform duration-300 group-hover:-translate-y-1",
              dragging && "-translate-y-1 scale-110",
            )}
          >
            {file ? (
              <FileText className="size-6" aria-hidden />
            ) : (
              <UploadCloud className="size-6" aria-hidden />
            )}
          </span>
          <span className="flex max-w-full min-w-0 flex-col gap-1">
            <bdi className="line-clamp-2 text-sm font-semibold break-words">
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
        {problem && problem !== "group" && (
          <p role="alert" className="text-destructive text-sm">
            {t(`problems.${problem}`, { size: maxSize })}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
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
              className="bg-brand h-full rounded-full transition-[width]"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        )}
        <Button
          type="submit"
          size="lg"
          disabled={busy}
          className="bg-brand text-brand-foreground hover:bg-brand/85 focus-visible:ring-ring/40 h-12 w-full rounded-xl bg-none text-base font-semibold shadow-none focus-visible:ring-[3px]"
        >
          {!busy && <UploadCloud className="size-5!" aria-hidden />}
          {busy
            ? `${t("uploading")} ${formatNumber(locale, progress, { style: "percent" })}`
            : t("upload")}
        </Button>
        <p role="status" className="text-sm empty:hidden">
          {saved && (
            <span className="bg-compliant-tint text-compliant-foreground flex items-start gap-2 rounded-lg p-3">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">
                {t.rich("saved", {
                  file: () => <bdi className="font-semibold">{saved}</bdi>,
                })}
              </span>
            </span>
          )}
        </p>
      </div>
    </form>
  );
}

/** A step's name, with its number until it is done. */
function Step({
  number,
  done,
  children,
}: {
  number: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <span className="flex items-center gap-2.5 text-sm font-semibold">
      <span
        aria-hidden
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums transition-colors duration-300",
          done
            ? "bg-brand text-brand-foreground"
            : "bg-secondary text-secondary-foreground",
        )}
      >
        {done ? <Check className="size-3.5" /> : number}
      </span>
      {children}
    </span>
  );
}
