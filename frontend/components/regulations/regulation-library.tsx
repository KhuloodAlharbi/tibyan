"use client";

import {
  regulationConfig,
  type RegulationFile,
  type RegulationGroup,
} from "@backend/regulations/config";
import { CheckCircle2, FileText, Lock, Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { formatDate, formatNumber } from "@/lib/format";
import { matches } from "@/lib/plain-text";
import { cn } from "@/lib/utils";

import { DeleteRegulation } from "./delete-regulation";
import { UpdateRegulation } from "./update-regulation";

const titleOf = (file: RegulationFile) =>
  file.name.replace(/\.pdf$/i, "").replaceAll("_", " ");

/** Every regulation file, with search and one filter per issuer. */
export function RegulationLibrary({ files }: { files: RegulationFile[] }) {
  const t = useTranslations("officer.regulations");
  const locale = useLocale();
  const [group, setGroup] = useState<RegulationGroup | "all">("all");
  const [search, setSearch] = useState("");

  const found = files.filter((file) => matches(titleOf(file), search));
  // Files still being processed come first: they are what just changed.
  const shown = found
    .filter((file) => group === "all" || file.group === group)
    .sort((a, b) => Number(a.regulations > 0) - Number(b.regulations > 0));
  const ready = files.filter((file) => file.regulations > 0).length;

  return (
    <section
      aria-labelledby="regulation-files"
      className="bg-card shadow-raised min-w-0 overflow-hidden rounded-2xl"
    >
      <div className="flex flex-col gap-4 p-6 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="regulation-files" className="text-lg font-semibold">
            {t("list")}
          </h2>
          <p className="text-muted-foreground text-sm">
            {t("summary", {
              ready: formatNumber(locale, ready),
              total: formatNumber(locale, files.length),
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-48 flex-1">
            <Search
              className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={t("search")}
              placeholder={t("search")}
              className="h-10 ps-9"
            />
          </div>
          <div
            role="group"
            aria-label={t("filter")}
            className="bg-muted flex rounded-lg p-1"
          >
            {(["all", ...regulationConfig.groups] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={group === value}
                onClick={() => setGroup(value)}
                className={cn(
                  "focus-visible:ring-ring/40 flex h-8 items-center gap-1.5 rounded-md px-3 text-sm transition-colors outline-none focus-visible:ring-[3px]",
                  group === value
                    ? "bg-primary text-primary-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground font-medium",
                )}
              >
                {value === "all" ? t("all") : t(`groups.${value}.name`)}
                <span className="text-xs tabular-nums opacity-75">
                  {formatNumber(
                    locale,
                    value === "all"
                      ? found.length
                      : found.filter((file) => file.group === value).length,
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {shown.length === 0 ? (
        <p role="status" className="text-muted-foreground border-t p-6 text-sm">
          {t(files.length === 0 ? "empty" : "noMatch")}
        </p>
      ) : (
        <ul className="divide-border divide-y border-t">
          {shown.map((file) => {
            const title = titleOf(file);
            const done = file.regulations > 0;
            return (
              <li
                key={file.path}
                className="hover:bg-muted/50 flex items-start gap-4 px-6 py-4 text-sm transition-colors"
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-lg",
                    done
                      ? "bg-compliant-tint text-compliant-foreground"
                      : "bg-review-tint text-review-foreground",
                  )}
                >
                  <FileText className="size-5" aria-hidden />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <a
                    href={`/api/regulations/file?path=${encodeURIComponent(file.path)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="focus-visible:ring-ring/40 w-fit max-w-full rounded-sm font-semibold break-words underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
                  >
                    <bdi>{title}</bdi>
                  </a>
                  <span className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                    <span className="text-foreground font-medium">
                      {t(`groups.${file.group}.name`)}
                    </span>
                    <span>
                      {formatDate(locale, new Date(file.uploadedAt), {
                        dateStyle: "medium",
                      })}
                    </span>
                    <span>
                      {t("size", {
                        size: formatNumber(
                          locale,
                          Math.max(0.1, file.size / 1024 / 1024),
                          { maximumFractionDigits: 1 },
                        ),
                      })}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 flex items-center gap-1.5 text-xs font-medium",
                      done
                        ? "text-compliant-foreground"
                        : "text-review-foreground",
                    )}
                  >
                    {done ? (
                      <CheckCircle2 className="size-3.5" aria-hidden />
                    ) : (
                      <span aria-hidden className="relative flex size-2">
                        <span className="bg-review absolute inset-0 rounded-full motion-safe:animate-ping" />
                        <span className="bg-review relative size-2 rounded-full" />
                      </span>
                    )}
                    {t(done ? "ready" : "waiting")}
                  </span>
                </span>
                {file.deletable ? (
                  <span className="flex shrink-0 items-start gap-1">
                    <UpdateRegulation path={file.path} title={title} />
                    <DeleteRegulation path={file.path} title={title} />
                  </span>
                ) : (
                  <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 py-1 text-xs">
                    <Lock className="size-3.5" aria-hidden />
                    {t("original")}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
