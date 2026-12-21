"use client";

import type { RequestSummary } from "@backend/requests/types";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { NoRequests, Request } from "@/components/brand/elements";
import type { RequestStatus } from "@/components/brand/status-badge";
import { cn } from "@/lib/utils";

import { RequestsTable } from "./requests-table";
import { StageCount, STAGES } from "./stages";

export function RequestReviews({
  requests,
  initialFilter = null,
  unread,
}: {
  requests: RequestSummary[];
  initialFilter?: RequestStatus | null;
  /** Requests whose assessment result has not been opened */
  unread?: string[];
}) {
  const t = useTranslations("officer.requests");
  const status = useTranslations("status");
  const [filter, setFilter] = useState<RequestStatus | null>(initialFilter);

  const withStatus = (wanted: RequestStatus) =>
    requests.filter((r) => r.status === wanted);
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
              <StageCount
                Icon={option.Icon}
                tone={option.tone}
                count={option.count}
                label={option.label}
              />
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
        <RequestsTable requests={shown} officer unread={unread} />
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
