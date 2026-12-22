"use client";

import { requestConfig } from "@backend/config/requests";
import { type FileMeta, fileProblem } from "@backend/requests/schema";
import { Check, Plus, RotateCcw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { createContext, use, useId, useRef, useState } from "react";

import { FormLabel, FormMessage, useFormField } from "@/components/ui/form";
import { formatNumber } from "@/lib/format";
import { dropPreview, usePagePreview } from "@/lib/page-preview";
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

/** Forgets an attached file and its picture. */
export function releaseFile(file: FileMeta) {
  attached.delete(file.key);
  dropPreview(file.key);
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
  /** The server is checking the uploaded files. */
  checking: boolean;
  onRetry: () => void;
}>({ uploads: {}, locked: false, checking: false, onRetry: () => {} });

/** The star beside a mandatory field's name. */
export function RequiredMark({ className }: { className?: string }) {
  const t = useTranslations("requests.form");
  return (
    <span className={cn("text-destructive font-bold", className)}>
      <span aria-hidden>*</span>
      <span className="sr-only">{t("required")}</span>
    </span>
  );
}

/** Where a document goes: an empty page, then the file's own first page. */
export function DocumentSlot({
  label,
  value,
  onChange,
}: {
  label: string;
  value: FileMeta | null;
  onChange: (value: FileMeta | null) => void;
}) {
  const t = useTranslations("requests.files");
  const zoneRef = useRef<HTMLButtonElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (value) {
    return (
      <AttachedPage
        label={label}
        file={value}
        onRemove={() => {
          releaseFile(value);
          onChange(null);
          // The empty page comes back; keep focus where the user was.
          requestAnimationFrame(() => zoneRef.current?.focus());
        }}
      />
    );
  }
  return (
    <EmptyPage
      ref={zoneRef}
      label={label}
      problem={problem}
      onFiles={(files) => {
        const file = files[0];
        if (!file) return;
        const meta = toMeta(file);
        const issue = fileProblem(meta);
        setProblem(issue ? t(`errors.${issue}`, { name: file.name }) : null);
        if (issue) releaseFile(meta);
        else onChange(meta);
      }}
    />
  );
}

const PAGE = "relative block aspect-[1/1.3] w-full rounded-sm";

function EmptyPage({
  ref,
  label,
  problem,
  onFiles,
}: {
  ref: React.Ref<HTMLButtonElement>;
  label: string;
  /** Wrong type or size, shown under the page */
  problem: string | null;
  onFiles: (files: File[]) => void;
}) {
  const t = useTranslations("requests.files");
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
    <div className="flex min-w-0 flex-col gap-2.5">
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
          PAGE,
          "group focus-visible:ring-ring/60 border-2 border-dashed transition duration-300 ease-[cubic-bezier(0.2,0.7,0.2,1)] outline-none focus-visible:ring-[3px] motion-reduce:transition-none",
          dragging
            ? "border-brand-teal bg-brand-teal/20 -translate-y-1.5 scale-[1.03]"
            : "hover:border-brand-teal hover:bg-brand-teal/10 border-white/35 bg-white/5 hover:-translate-y-1",
          invalid && "border-review",
        )}
      >
        <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 px-2 text-center">
          <span className="bg-brand-teal text-brand-navy flex size-10 items-center justify-center rounded-full transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none">
            <Plus className="size-5" strokeWidth={2.5} aria-hidden />
          </span>
          <span className="text-muted-foreground text-xs leading-relaxed">
            {dragging ? t("drop") : t("choose")}
          </span>
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        hidden
        tabIndex={-1}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          // Allow picking the same file again after removing it.
          e.target.value = "";
        }}
      />
      <div className="flex flex-col gap-1 text-center">
        <FormLabel className="data-[error=true]:text-review justify-center leading-snug font-semibold">
          <span>
            {label}&nbsp;
            <RequiredMark className="text-review" />
          </span>
        </FormLabel>
        {problem ? (
          <p
            id={problemId}
            role="alert"
            className="text-review text-xs break-words"
          >
            {problem}
          </p>
        ) : (
          <FormMessage className="text-review text-xs" />
        )}
      </div>
    </div>
  );
}

function AttachedPage({
  label,
  file,
  onRemove,
}: {
  label: string;
  file: FileMeta;
  onRemove: () => void;
}) {
  const t = useTranslations("requests.files");
  const locale = useLocale();
  const { uploads, locked, checking, onRetry } = use(UploadContext);
  const upload = uploads[file.key];
  const problemId = useId();
  const mb = file.size / 1024 / 1024;
  const size =
    mb >= 1
      ? t("sizeMb", {
          size: formatNumber(locale, mb, { maximumFractionDigits: 1 }),
        })
      : t("sizeKb", {
          size: formatNumber(locale, Math.max(1, Math.round(file.size / 1024))),
        });
  const sending = upload?.phase === "uploading" || upload?.phase === "waiting";
  const progress = upload?.phase === "uploading" ? upload.progress : 0;
  const bad = upload?.phase === "failed" || upload?.phase === "rejected";

  const status = !upload
    ? size
    : upload.phase === "waiting"
      ? t("upload.waiting")
      : upload.phase === "uploading"
        ? t("upload.uploading", {
            percent: formatNumber(locale, progress, { style: "percent" }),
          })
        : upload.phase === "done"
          ? t("upload.done")
          : upload.phase === "failed"
            ? t("upload.failed")
            : t("upload.rejectedShort");

  return (
    <div
      // Lets the form find the first problem file after a submit.
      data-invalid={bad || undefined}
      tabIndex={bad ? -1 : undefined}
      aria-describedby={bad ? problemId : undefined}
      className="flex min-w-0 flex-col gap-2.5 outline-none"
    >
      <div
        className={cn(
          PAGE,
          "animate-in fade-in slide-in-from-top-10 spin-in-6 shadow-[0_10px_24px_rgb(4_14_28/0.45)] duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:animate-none",
        )}
      >
        <PagePicture
          file={file}
          className={cn(
            "size-full rounded-sm transition-opacity",
            sending && "opacity-70",
          )}
        />
        {checking && !bad && (
          <span
            aria-hidden
            className="absolute inset-0 overflow-hidden rounded-sm"
          >
            <span className="from-brand-teal/0 to-brand-teal/60 border-brand-teal absolute inset-x-0 h-1/3 animate-[tb-scan_1.6s_ease-in-out_infinite] border-b-2 bg-linear-to-b motion-reduce:animate-none" />
          </span>
        )}
        {sending ? (
          <span
            role="progressbar"
            aria-label={t("upload.progressLabel", { name: file.name })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="bg-brand-navy/25 absolute inset-x-3 bottom-3 h-1.5 overflow-hidden rounded-full"
          >
            <span
              className="bg-brand-teal block h-full rounded-full transition-[width]"
              style={{ width: `${progress * 100}%` }}
            />
          </span>
        ) : (
          <span
            aria-hidden
            className={cn(
              "text-brand-navy absolute -end-2 -bottom-2 flex size-8 items-center justify-center rounded-full font-bold shadow-md",
              bad ? "bg-review" : "bg-brand-teal",
            )}
          >
            {bad ? "!" : <Check className="size-4.5" strokeWidth={3} />}
          </span>
        )}
        {!locked && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={t("removeNamed", { name: file.name })}
            title={t("remove")}
            className="bg-brand-navy focus-visible:ring-ring absolute -end-2 -top-2 flex size-8 items-center justify-center rounded-full border border-white/30 text-white shadow-md transition-transform outline-none hover:scale-110 focus-visible:ring-[3px]"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1 text-center">
        <span className="text-sm leading-snug font-semibold">
          {label}&nbsp;
          <RequiredMark className="text-review" />
        </span>
        <span className="text-muted-foreground flex min-w-0 flex-col text-xs">
          <bdi className="truncate" title={file.name}>
            {file.name}
          </bdi>
          <span>{status}</span>
        </span>
        {bad && (
          <p id={problemId} role="alert" className="text-review text-xs">
            {upload.phase === "rejected"
              ? t(`upload.rejected.${upload.problem}`)
              : t("upload.failedHelp")}
          </p>
        )}
        {upload?.phase === "failed" && !locked && (
          <button
            type="button"
            onClick={onRetry}
            aria-label={t("upload.retryNamed", { name: file.name })}
            className="text-brand-teal focus-visible:ring-ring/60 inline-flex items-center justify-center gap-1 rounded-md py-1 text-sm font-semibold outline-none hover:underline focus-visible:ring-[3px]"
          >
            <RotateCcw className="size-4" aria-hidden />
            {t("upload.retry")}
          </button>
        )}
      </div>
    </div>
  );
}

/** The file's first page, or lines on paper until it's drawn. */
function PagePicture({
  file,
  className,
}: {
  file: FileMeta;
  className?: string;
}) {
  const src = usePagePreview(file.key, attachedFile(file.key));
  return (
    <span
      aria-hidden
      className={cn("block overflow-hidden bg-[#fdfaf2]", className)}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a picture made in this tab
        <img
          src={src}
          alt=""
          draggable={false}
          className="animate-in fade-in size-full object-cover object-top duration-500"
        />
      ) : (
        <span className="block size-full bg-[repeating-linear-gradient(transparent_0_9px,rgb(15_42_71/0.14)_9px_11px)] bg-clip-content p-[14%]" />
      )}
    </span>
  );
}
