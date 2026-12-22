import { useLocale } from "next-intl";

import {
  Approved,
  Decision,
  Gap,
  type Request,
  Revision,
} from "@/components/brand/elements";
import type { RequestStatus } from "@/components/brand/status-badge";
import { Ticker } from "@/components/dashboard/live";
import { cn } from "@/lib/utils";

/** The statuses a submitted request can have, in order. */
export const STAGES = [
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

/** Inside of a card: icon, number and what it counts. */
export function StageCount({
  Icon,
  tone,
  count,
  label,
}: {
  Icon: typeof Request;
  tone: string;
  count: number;
  label: string;
}) {
  const locale = useLocale();
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-xl",
          tone,
        )}
      >
        <Icon className="size-6" label={null} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-2xl leading-7 font-semibold tabular-nums">
          <Ticker value={count} locale={locale} />
        </span>
        <span className="text-muted-foreground text-sm">{label}</span>
      </span>
    </>
  );
}
