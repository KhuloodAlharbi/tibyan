import { storageError } from "@backend/azure/storage";
import { listRegulationFiles } from "@backend/regulations/store";
import { CheckCircle2, Clock, FileText } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { Submit } from "@/components/brand/elements";
import { NavyPage } from "@/components/portal/navy-page";
import { DeleteRegulation } from "@/components/regulations/delete-regulation";
import { RefreshWhileWaiting } from "@/components/regulations/refresh-while-waiting";
import { RegulationUpload } from "@/components/regulations/regulation-upload";
import { UpdateRegulation } from "@/components/regulations/update-regulation";
import { formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "officer.regulations" });
  return { title: t("title") };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("officer.regulations");
  // Read on every visit, not once at build time.
  await connection();
  const files = await listRegulationFiles().catch((error) => {
    console.error("[regulations] can't list files:", storageError(error));
    return null;
  });

  return (
    <NavyPage
      title={t("title")}
      description={t("body")}
      picture={<Submit tone="navy" label={null} className="h-auto w-48" />}
      className="gap-10"
    >
      <RegulationUpload />

      <section className="bg-card shadow-raised overflow-hidden rounded-2xl">
        <h2 className="px-6 pt-5 pb-3 text-lg font-semibold">{t("list")}</h2>
        {!files || files.length === 0 ? (
          <p
            role={files ? undefined : "alert"}
            className="text-muted-foreground px-6 pb-6 text-sm"
          >
            {t(files ? "empty" : "cantList")}
          </p>
        ) : (
          <ul className="divide-border divide-y border-t">
            {files.map((file) => {
              const ready = file.regulations > 0;
              const StatusIcon = ready ? CheckCircle2 : Clock;
              const title = file.name
                .replace(/\.pdf$/i, "")
                .replaceAll("_", " ");
              return (
                <li
                  key={file.path}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-4 text-sm"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <FileText
                      className="text-muted-foreground size-5 shrink-0"
                      aria-hidden
                    />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <a
                        href={`/api/regulations/file?path=${encodeURIComponent(file.path)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="focus-visible:ring-ring/40 rounded-sm font-semibold break-words underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
                      >
                        <bdi>{title}</bdi>
                      </a>
                      <span className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
                        <span>{t(`groups.${file.group}.name`)}</span>
                        <span>
                          {formatDate(locale, new Date(file.uploadedAt), {
                            dateStyle: "medium",
                            timeStyle: "short",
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
                        {ready && (
                          <span>
                            {t("regulations", {
                              count: file.regulations,
                              n: formatNumber(locale, file.regulations),
                            })}
                          </span>
                        )}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
                        ready
                          ? "bg-compliant-tint text-compliant-foreground"
                          : "bg-review-tint text-review-foreground",
                      )}
                    >
                      <StatusIcon className="size-3.5" aria-hidden />
                      {t(ready ? "ready" : "waiting")}
                    </span>
                    {file.deletable && (
                      <>
                        <UpdateRegulation path={file.path} title={title} />
                        <DeleteRegulation path={file.path} title={title} />
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {files?.some((file) => file.regulations === 0) && <RefreshWhileWaiting />}
    </NavyPage>
  );
}
