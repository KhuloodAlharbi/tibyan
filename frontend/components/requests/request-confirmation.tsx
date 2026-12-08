"use client";

import type { RequestSummary } from "@backend/requests/types";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { AUTH_PRIMARY } from "@/components/auth/auth-ui";
import { Submit } from "@/components/brand/elements";
import { StatusBadge } from "@/components/brand/status-badge";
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
  const o = useTranslations("requests.options");
  const locale = useLocale();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move focus here so screen readers announce the result.
  useEffect(() => headingRef.current?.focus(), []);

  const rows: [string, React.ReactNode][] = [
    [f("requestTitle"), <bdi key="t">{request.requestTitle}</bdi>],
    [f("providerName"), <bdi key="p">{request.providerName}</bdi>],
    [
      f("serviceType"),
      request.serviceType && o(`serviceType.${request.serviceType}`),
    ],
    [
      f("criticality"),
      request.criticality && o(`criticality.${request.criticality}`),
    ],
    [
      f("hostingLocation"),
      request.hostingLocation &&
        (request.hostingLocation === "outside-ksa"
          ? `${o("hosting.outside-ksa")} (${request.hostingCountry})`
          : o(`hosting.${request.hostingLocation}`)),
    ],
    [
      f("processesPersonalData"),
      request.processesPersonalData &&
        o(`yesNo.${request.processesPersonalData}`),
    ],
    [
      f("subcontractors"),
      request.subcontractors.length
        ? request.subcontractors.join(locale === "ar" ? "، " : ", ")
        : t("none"),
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
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <section className="bg-card border-border flex flex-col items-center gap-4 rounded-2xl border p-8 text-center">
        <Submit className="h-auto w-32" label={null} />
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight outline-none sm:text-3xl"
        >
          {t("title")}
        </h1>
        <p className="text-muted-foreground max-w-prose">
          {t("body", { id: request.id })}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <bdi dir="ltr" className="text-lg font-semibold">
            {request.id}
          </bdi>
          <StatusBadge status="submitted" />
        </div>
      </section>

      <section className="bg-card border-border rounded-2xl border p-6 sm:p-8">
        <h2 className="text-lg font-semibold">{t("summary")}</h2>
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
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Button asChild size="lg" className={AUTH_PRIMARY}>
          <Link href="/employee/requests">{t("viewRequests")}</Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={onStartAnother}
        >
          {t("another")}
        </Button>
      </div>
    </div>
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
