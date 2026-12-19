import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ComponentType } from "react";

import * as E from "@/components/brand/elements";
import {
  type RequestStatus,
  StatusBadge,
} from "@/components/brand/status-badge";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "brandPage" });
  return { title: t("metaTitle"), robots: { index: false } };
}

type Tone = "light" | "navy";
type ToneElement = ComponentType<{
  className?: string;
  tone?: Tone;
  label?: string | null;
}>;

// Internal page that shows every brand element on white and navy.

/** `name` is the component name, shown as-is in both languages. */
const GROUPS: {
  key:
    "logo" | "icons" | "patterns" | "heroSteps" | "emptyStates" | "decoration";
  entries: {
    name: string;
    El?: ToneElement;
    className?: string;
    wide?: boolean;
  }[];
}[] = [
  {
    key: "logo",
    entries: [
      { name: "Wordmark" },
      { name: "LogoMark", El: E.LogoMark, className: "size-20" },
      { name: "Favicon32", El: E.Favicon32 },
      { name: "Favicon16", El: E.Favicon16 },
    ],
  },
  {
    key: "icons",
    entries: (
      [
        "Request",
        "Upload",
        "AiCheck",
        "Regulation",
        "Gap",
        "Missing",
        "Approved",
        "Revision",
        "Decision",
        "Source",
        "Analytics",
        "Notification",
      ] as const
    ).map((name) => ({
      name,
      El: E[name] as ToneElement,
      className: "size-10",
    })),
  },
  {
    key: "patterns",
    entries: [
      {
        name: "CheckPattern",
        El: E.CheckPattern,
        className: "w-full h-auto",
        wide: true,
      },
      {
        name: "DataPattern",
        El: E.DataPattern,
        className: "w-full h-auto",
        wide: true,
      },
    ],
  },
  {
    key: "heroSteps",
    entries: [
      {
        name: "Assessment",
        El: E.Assessment,
        className: "w-full h-auto",
        wide: true,
      },
      { name: "Submit", El: E.Submit, className: "w-full h-auto" },
      { name: "CheckCite", El: E.CheckCite, className: "w-full h-auto" },
      { name: "Officer", El: E.Officer, className: "w-full h-auto" },
    ],
  },
  {
    key: "emptyStates",
    entries: ["NoRequests", "NoGaps", "ReviewRunning"].map((name) => ({
      name,
      El: E[name as "NoGaps"] as ToneElement,
      className: "w-full max-w-[220px] h-auto",
    })),
  },
  {
    key: "decoration",
    entries: [
      { name: "Divider", El: E.Divider, className: "w-full h-auto" },
      { name: "Corner", El: E.Corner, className: "w-full h-auto" },
    ],
  },
];

const STATUSES: RequestStatus[] = [
  "draft",
  "ai-running",
  "with-officer",
  "needs-review",
  "compliant",
  "non-compliant",
];

export default async function BrandPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("brandPage");
  const labels = await getTranslations("elements");
  const common = await getTranslations("common");

  const backgrounds: {
    key: string;
    label: string;
    tone: Tone;
    className: string;
  }[] = [
    {
      key: "white",
      label: t("white"),
      tone: "light",
      className: "bg-white border",
    },
    {
      key: "navy",
      label: t("plainNavy"),
      tone: "navy",
      className: "bg-brand-navy",
    },
    {
      key: "section-navy",
      label: t("sectionNavy"),
      tone: "navy",
      className: "section-navy",
    },
  ];
  const labelClass = (tone: Tone) =>
    tone === "light" ? "text-muted-foreground" : "text-white/70";

  return (
    <main className="bg-muted/50 min-h-screen px-4 py-12">
      <div className="max-w-container mx-auto flex flex-col gap-12">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold">{t("title")}</h1>
          <p className="text-muted-foreground max-w-[720px]">{t("intro")}</p>
        </header>

        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold">{t("statusBadge")}</h2>
          {backgrounds.map((bg) => (
            <div
              key={bg.key}
              className={cn("flex flex-col gap-3 rounded-xl p-5", bg.className)}
            >
              <span className={cn("text-xs font-medium", labelClass(bg.tone))}>
                {bg.label}
              </span>
              <div className="flex flex-wrap gap-2">
                {STATUSES.map((s) => (
                  <StatusBadge key={s} status={s} />
                ))}
              </div>
            </div>
          ))}
        </section>

        {GROUPS.map((group) => (
          <section key={group.key} className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold">
              {t(`groups.${group.key}`)}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.entries.map(({ name, El, className, wide }) => (
                <article
                  key={name}
                  className={cn(
                    "bg-card flex flex-col gap-3 rounded-xl border p-4",
                    wide && "sm:col-span-2 lg:col-span-3",
                  )}
                >
                  <h3
                    dir="ltr"
                    className="text-start font-mono text-sm font-semibold rtl:text-end"
                  >
                    {name}
                  </h3>
                  <div
                    className={cn(
                      "grid gap-2",
                      wide ? "lg:grid-cols-3" : "grid-cols-3",
                    )}
                  >
                    {backgrounds.map((bg) => (
                      <div
                        key={bg.key}
                        className={cn(
                          "flex min-h-28 flex-col items-center justify-center gap-2 rounded-lg p-3",
                          bg.className,
                        )}
                      >
                        {El ? (
                          <El
                            tone={bg.tone}
                            className={className}
                            label={labels(name as "Request")}
                          />
                        ) : bg.tone === "light" ? (
                          <E.Wordmark label={common("brand")} />
                        ) : (
                          <E.Wordmark tone="navy" label={common("brand")} />
                        )}
                        <span
                          className={cn("text-[10px]", labelClass(bg.tone))}
                        >
                          {bg.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
