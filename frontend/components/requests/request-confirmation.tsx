"use client";

import type { RequestSummary } from "@backend/requests/types";
import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { AUTH_PRIMARY } from "@/components/auth/auth-ui";
import { Wordmark } from "@/components/brand/elements";
import { StatusBadge } from "@/components/brand/status-badge";
import { NavyPage } from "@/components/portal/navy-page";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";

/** Shown in place of the form once a request is submitted. */
export function RequestConfirmation({
  request,
  onStartAnother,
}: {
  request: RequestSummary;
  onStartAnother: () => void;
}) {
  const t = useTranslations("requests.confirmation");
  const f = useTranslations("requests.form.fields");
  const locale = useLocale();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move focus here so screen readers announce the result.
  useEffect(() => headingRef.current?.focus(), []);

  const rows: [string, React.ReactNode][] = [
    [f("requestTitle"), <bdi key="t">{request.requestTitle}</bdi>],
    [f("providerName"), <bdi key="p">{request.providerName}</bdi>],
    [
      f("requestDescription"),
      <bdi key="desc" className="whitespace-pre-line">
        {request.requestDescription}
      </bdi>,
    ],
    [
      t("documents"),
      <ul key="d" className="flex flex-col gap-0.5">
        {request.documentNames.map((name, i) => (
          <li key={`${name}-${i}`}>
            <bdi>{name}</bdi>
          </li>
        ))}
      </ul>,
    ],
  ];

  return (
    <NavyPage
      title={t("title")}
      description={t("body", { id: request.id })}
      headingRef={headingRef}
    >
      <div className="relative">
        <div
          aria-hidden
          className="absolute inset-0 rotate-[1.2deg] rounded-sm bg-[#e4d9c0]"
        />
        <section className="section-light relative rounded-sm bg-[#fdfaf2] px-6 pt-6 pb-8 shadow-[0_24px_60px_-12px_rgb(4_14_28/0.6)] sm:px-10 sm:pt-8 sm:pb-10">
          <header className="border-brand-navy/80 flex items-end justify-between gap-4 border-b-2 pb-4">
            <Wordmark className="h-12 w-auto" label={null} />
            <div className="flex flex-col items-end gap-1.5">
              <bdi dir="ltr" className="font-semibold">
                {request.id}
              </bdi>
              <StatusBadge status="submitted" />
            </div>
          </header>
          <h2 className="sr-only">{t("summary")}</h2>
          <dl className="divide-border mt-4 divide-y text-sm">
            <Row label={t("submittedOn")}>
              {request.submittedAt &&
                formatDate(locale, new Date(request.submittedAt), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
            </Row>
            {rows.map(([label, value]) => (
              <Row key={label} label={label}>
                {value}
              </Row>
            ))}
          </dl>
          <div
            aria-hidden
            className="animate-in fade-in zoom-in-150 fill-mode-both ms-auto mt-6 w-fit delay-300 duration-300 motion-reduce:animate-none"
          >
            <div className="flex size-24 -rotate-12 flex-col items-center justify-center rounded-full border-4 border-double border-[#0e6a63] bg-[#2ec4b6]/15 leading-tight font-bold text-[#0e5f59]">
              <Check className="size-6" strokeWidth={3} />
              {t("stamp")}
            </div>
          </div>
        </section>
      </div>

      <div className="section-navy mt-4 flex flex-col gap-3 bg-transparent! sm:flex-row sm:justify-center">
        <Button asChild size="lg" className={AUTH_PRIMARY}>
          <Link href="/employee/requests">{t("viewRequests")}</Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="bg-transparent"
          onClick={onStartAnother}
        >
          {t("another")}
        </Button>
      </div>
    </NavyPage>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
