"use client";

import type { RequestSummary } from "@backend/requests/types";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import {
  Approved,
  Decision,
  Gap,
  NoRequests,
  Request,
  Revision,
} from "@/components/brand/elements";
import type { RequestStatus } from "@/components/brand/status-badge";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import { RequestsTable } from "./requests-table";

// The review doesn't set the last three yet, so they stay at 0 for now.
const STAGES = [
  {
    status: "submitted",
    key: "submitted",
    Icon: Decision,
    tone: "bg-info-tint",
    bar: "bg-brand-navy",
  },
  {
    status: "needs-review",
    key: "needsReview",
    Icon: Revision,
    tone: "bg-review-tint",
    bar: "bg-review",
  },
  {
    status: "compliant",
    key: "compliant",
    Icon: Approved,
    tone: "bg-compliant-tint",
    bar: "bg-compliant",
  },
  {
    status: "non-compliant",
    key: "nonCompliant",
    Icon: Gap,
    tone: "bg-noncompliant-tint",
    bar: "bg-noncompliant",
  },
] as const satisfies {
  status: RequestStatus;
  key: string;
  Icon: typeof Request;
  tone: string;
  bar: string;
}[];

export function RequestReviews({ requests }: { requests: RequestSummary[] }) {
  const t = useTranslations("officer.requests");
  const status = useTranslations("status");
  const locale = useLocale();
  const [filter, setFilter] = useState<RequestStatus | null>(null);

  const withStatus = (wanted: RequestStatus) =>
    requests.filter((r) => (r.status as RequestStatus) === wanted);
  const shown = filter ? withStatus(filter) : requests;
  const options = [
    {
      status: null,
      label: t("all"),
      count: requests.length,
      Icon: Request,
      tone: "bg-brand-teal",
      bar: "bg-brand-teal",
    },
    ...STAGES.map((stage) => ({
      status: stage.status,
      label: status(stage.key),
      count: withStatus(stage.status).length,
      Icon: stage.Icon,
      tone: stage.tone,
      bar: stage.bar,
    })),
  ];

  return (
    <>
      <div
        role="group"
        aria-label={t("filterLabel")}
        className="grid grid-cols-2 gap-3 lg:grid-cols-5"
      >
        {options.map((option) => {
          const active = option.status === filter;
          return (
            <button
              key={option.label}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option.status)}
              className={cn(
                "bg-card focus-visible:ring-ring relative flex cursor-pointer items-center gap-3 overflow-hidden rounded-2xl border p-4 text-start transition-shadow outline-none focus-visible:ring-[3px] max-lg:first:col-span-2",
                active ? "shadow-lg" : "shadow-sm hover:shadow-md",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-xl",
                  option.tone,
                )}
              >
                <option.Icon className="size-6" label={null} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-2xl leading-7 font-semibold tabular-nums">
                  {formatNumber(locale, option.count)}
                </span>
                <span className="text-muted-foreground text-sm">
                  {option.label}
                </span>
              </span>
              <span
                aria-hidden
                className={cn(
                  "absolute inset-x-0 bottom-0 h-1 origin-left transition-transform duration-300 rtl:origin-right",
                  option.bar,
                  !active && "scale-x-0",
                )}
              />
            </button>
          );
        })}
      </div>

      {shown.length > 0 ? (
        <RequestsTable requests={shown} readOnly />
      ) : (
        <section className="bg-card flex flex-col items-center gap-4 rounded-2xl border px-6 py-14 text-center">
          <NoRequests className="h-auto w-48" label={null} />
          <p className="text-muted-foreground">
            {filter ? t("emptyFilter") : t("empty")}
          </p>
        </section>
      )}
    </>
  );
}
