"use client";

import { requestConfig } from "@backend/config/requests";
import { type FileMeta, fileProblem } from "@backend/requests/schema";
import {
  CheckCircle2,
  FileText,
  ImageIcon,
  RotateCcw,
  UploadCloud,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { createContext, use, useId, useRef, useState } from "react";

import { useFormField } from "@/components/ui/form";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const ACCEPT = [
  ...requestConfig.files.extensions.map((e) => `.${e}`),
  ...requestConfig.files.mimeTypes,
].join(",");

// The form keeps only file details (FileMeta). The File objects stay here,
// in this tab, until they're uploaded straight to storage on submit.
const attached = new Map<string, File>();

/** The File for an attached document, if this tab still has it. */
export function attachedFile(key: string) {
  return attached.get(key);
}

function toMeta(file: File): FileMeta {
  const key = crypto.randomUUID();
  attached.set(key, file);
  return { key, name: file.name, size: file.size, type: file.type };
}

function release(file: FileMeta) {
  attached.delete(file.key);
}

/** Upload progress of one file, shown in its row. */
export type FileUpload =
  | { phase: "waiting" }
  | { phase: "uploading"; progress: number }
  | { phase: "done" }
  /** Didn't upload (network, link expired, cancelled): retry it. */
  | { phase: "failed" }
  /** The server checked it and refused it: replace it. */
  | { phase: "rejected"; problem: "type" | "size" };

export const UploadContext = createContext<{
  uploads: Record<string, FileUpload>;
  /** True while uploading or checking: files can't be removed. */
  locked: boolean;
  onRetry: () => void;
}>({ uploads: {}, locked: false, onRetry: () => {} });

/** One required document: a drop zone, then the attached file. */
export function DocumentSlot({
  value,
  onChange,
}: {
  value: FileMeta | null;
  onChange: (value: FileMeta | null) => void;
}) {
  const t = useTranslations("requests.files");
  const zoneRef = useRef<HTMLButtonElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (value) {
    return (
      <FileRow
        file={value}
        onRemove={() => {
          release(value);
          onChange(null);
          // The drop zone comes back; keep focus where the user was.
          requestAnimationFrame(() => zoneRef.current?.focus());
        }}
      />
    );
  }
  return (
    <DropZone
      ref={zoneRef}
      title={t("dropOne")}
      problem={problem}
      onFiles={(files) => {
        const file = files[0];
        if (!file) return;
        const meta = toMeta(file);
        const issue = fileProblem(meta);
        setProblem(issue ? t(`errors.${issue}`, { name: file.name }) : null);
        if (!issue) onChange(meta);
      }}
    />
  );
}

/** Optional extra files: a drop zone that takes several, and the list. */
export function AdditionalFiles({
  value,
  onChange,
}: {
  value: FileMeta[];
  onChange: (value: FileMeta[]) => void;
}) {
  const t = useTranslations("requests.files");
  const zoneRef = useRef<HTMLButtonElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { maxAdditional } = requestConfig.files;

  return (
    <div className="flex flex-col gap-3">
      {value.length > 0 && (
        <ul className="flex flex-col gap-2">
          {value.map((file, i) => (
            <li key={`${file.name}-${i}`}>
              <FileRow
                file={file}
                onRemove={() => {
                  release(file);
                  onChange(value.filter((_, j) => j !== i));
                  requestAnimationFrame(() => zoneRef.current?.focus());
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {value.length < maxAdditional && (
        <DropZone
          ref={zoneRef}
          multiple
          title={t("dropMany")}
          problem={problem}
          onFiles={(files) => {
            const accepted: FileMeta[] = [];
            const issues: string[] = [];
            for (const file of files) {
              const meta = toMeta(file);
              const issue = fileProblem(meta);
              if (issue) issues.push(t(`errors.${issue}`, { name: file.name }));
              else accepted.push(meta);
            }
            const room = maxAdditional - value.length;
            if (accepted.length > room) {
              issues.push(t("errors.tooMany", { max: maxAdditional }));
              accepted.slice(room).forEach(release);
            }
            setProblem(issues.length ? issues.join(" ") : null);
            if (accepted.length)
              onChange([...value, ...accepted.slice(0, room)]);
          }}
        />
      )}
    </div>
  );
}

function DropZone({
  ref,
  title,
  multiple = false,
  problem,
  onFiles,
}: {
  ref: React.Ref<HTMLButtonElement>;
  title: string;
  multiple?: boolean;
  /** Wrong type or size, shown under the zone */
  problem: string | null;
  onFiles: (files: File[]) => void;
}) {
  const t = useTranslations("requests.files");
  const locale = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const [dragging, setDragging] = useState(false);
  // Wires the label, required error and aria-invalid from <FormField>.
  const { formItemId, formMessageId, error } = useFormField();
  const invalid = Boolean(error || problem);
  const describedBy =
    [error && formMessageId, problem && problemId].filter(Boolean).join(" ") ||
    undefined;

  return (
    <div className="flex flex-col gap-2">
      <button
        ref={ref}
        id={formItemId}
        type="button"
        // aria-invalid isn't valid on a button; the error is in aria-describedby.
        // data-invalid lets the form find the first error.
        data-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFiles([...e.dataTransfer.files]);
        }}
        className={cn(
          "focus-visible:ring-ring/40 flex w-full items-center gap-4 rounded-xl border-2 border-dashed px-5 py-4 text-start transition-colors outline-none focus-visible:ring-[3px]",
          dragging
            ? "border-brand-teal bg-compliant-tint"
            : "border-input bg-muted/60 hover:border-brand-teal hover:bg-compliant-tint/60",
          invalid && "border-destructive",
        )}
      >
        <UploadCloud className="text-brand-teal size-7 shrink-0" aria-hidden />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">{title}</span>
          <span className="text-muted-foreground text-xs">
            {t("hint", {
              size: formatNumber(
                locale,
                requestConfig.files.maxBytes / 1024 / 1024,
              ),
            })}
          </span>
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple={multiple}
        hidden
        tabIndex={-1}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          // Allow picking the same file again after removing it.
          e.target.value = "";
        }}
      />
      {problem && (
        <p id={problemId} role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      )}
    </div>
  );
}

function FileRow({ file, onRemove }: { file: FileMeta; onRemove: () => void }) {
  const t = useTranslations("requests.files");
  const locale = useLocale();
  const { uploads, locked, onRetry } = use(UploadContext);
  const upload = uploads[file.key];
  const problemId = useId();
  const isPdf = file.name.toLowerCase().endsWith(".pdf");
  const Icon = isPdf ? FileText : ImageIcon;
  const mb = file.size / 1024 / 1024;
  const size =
    mb >= 1
      ? t("sizeMb", {
          size: formatNumber(locale, mb, { maximumFractionDigits: 1 }),
        })
      : t("sizeKb", {
          size: formatNumber(locale, Math.max(1, Math.round(file.size / 1024))),
        });
  const percent = (fraction: number) =>
    formatNumber(locale, fraction, { style: "percent" });

  const status = !upload
    ? t("attached")
    : upload.phase === "waiting"
      ? t("upload.waiting")
      : upload.phase === "uploading"
        ? t("upload.uploading", { percent: percent(upload.progress) })
        : upload.phase === "done"
          ? t("upload.done")
          : upload.phase === "failed"
            ? t("upload.failed")
            : t("upload.rejectedShort");
  const bad = upload?.phase === "failed" || upload?.phase === "rejected";

  return (
    <div
      // Lets the form find the first problem file after a submit.
      data-invalid={bad || undefined}
      aria-describedby={bad ? problemId : undefined}
      className={cn(
        "border-border bg-background flex flex-col gap-2 rounded-xl border px-4 py-3",
        bad && "border-destructive",
      )}
    >
      <div className="flex items-center gap-3">
        <span className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <bdi className="truncate text-sm font-semibold">{file.name}</bdi>
          <span
            className={cn(
              "text-muted-foreground flex items-center gap-1 text-xs",
              upload?.phase === "done" && "text-compliant-foreground",
            )}
          >
            {upload?.phase === "done" && (
              <CheckCircle2 className="size-3.5" aria-hidden />
            )}
            {size} · {status}
          </span>
        </span>
        {upload?.phase === "failed" && !locked && (
          <button
            type="button"
            onClick={onRetry}
            aria-label={t("upload.retryNamed", { name: file.name })}
            className="text-primary hover:bg-secondary focus-visible:ring-ring/40 inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-sm font-semibold outline-none focus-visible:ring-[3px]"
          >
            <RotateCcw className="size-4" aria-hidden />
            <span className="max-sm:sr-only">{t("upload.retry")}</span>
          </button>
        )}
        {!locked && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={t("removeNamed", { name: file.name })}
            className="text-noncompliant-foreground hover:bg-noncompliant-tint focus-visible:ring-ring/40 inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-sm font-semibold outline-none focus-visible:ring-[3px]"
          >
            <X className="size-4" aria-hidden />
            <span className="max-sm:sr-only">{t("remove")}</span>
          </button>
        )}
      </div>
      {(upload?.phase === "uploading" || upload?.phase === "waiting") && (
        <div
          role="progressbar"
          aria-label={t("upload.progressLabel", { name: file.name })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={
            upload.phase === "uploading" ? Math.round(upload.progress * 100) : 0
          }
          className="bg-muted h-1.5 overflow-hidden rounded-full"
        >
          <div
            className="bg-brand-teal h-full rounded-full transition-[width]"
            style={{
              width: `${upload.phase === "uploading" ? upload.progress * 100 : 0}%`,
            }}
          />
        </div>
      )}
      {bad && (
        <p id={problemId} role="alert" className="text-destructive text-sm">
          {upload.phase === "rejected"
            ? t(`upload.rejected.${upload.problem}`)
            : t("upload.failedHelp")}
        </p>
      )}
    </div>
  );
}
