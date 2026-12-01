"use client";

import { FileText, ImageIcon, UploadCloud, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { useFormField } from "@/components/ui/form";
import { requestConfig } from "@/config/requests";
import { formatNumber } from "@/lib/format";
import { type FileMeta, fileProblem } from "@/lib/requests/schema";
import { cn } from "@/lib/utils";

const ACCEPT = [
  ...requestConfig.files.extensions.map((e) => `.${e}`),
  ...requestConfig.files.mimeTypes,
].join(",");

// TODO(backend): keep the File objects too and upload them on submit.
// For now only the name, size and type are kept.
const toMeta = (file: File): FileMeta => ({
  name: file.name,
  size: file.size,
  type: file.type,
});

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

  return (
    <div className="border-border bg-background flex items-center gap-3 rounded-xl border px-4 py-3">
      <span className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <bdi className="truncate text-sm font-semibold">{file.name}</bdi>
        <span className="text-muted-foreground text-xs">
          {size} · {t("attached")}
        </span>
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t("removeNamed", { name: file.name })}
        className="text-noncompliant-foreground hover:bg-noncompliant-tint focus-visible:ring-ring/40 inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-sm font-semibold outline-none focus-visible:ring-[3px]"
      >
        <X className="size-4" aria-hidden />
        <span className="max-sm:sr-only">{t("remove")}</span>
      </button>
    </div>
  );
}
