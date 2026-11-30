import { Check, Clock, Loader2, PenLine, Send, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

/**
 * One badge for every request status in TIBYAN.
 * Icon + label every time, so the compliant teal never reads as decoration.
 * Labels come from messages/{locale}.json ("status.*").
 */
export type RequestStatus =
  | "compliant"
  | "needs-review"
  | "non-compliant"
  | "ai-running"
  | "with-officer"
  | "draft";

const STATUS = {
  compliant: {
    key: "compliant",
    icon: Check,
    className: "bg-compliant-tint text-compliant-foreground",
  },
  "needs-review": {
    key: "needsReview",
    icon: Clock,
    className: "bg-review-tint text-review-foreground",
  },
  "non-compliant": {
    key: "nonCompliant",
    icon: X,
    className: "bg-noncompliant-tint text-noncompliant-foreground",
  },
  "ai-running": {
    key: "aiRunning",
    icon: Loader2,
    className: "bg-info-tint text-info-foreground [&>svg]:animate-spin",
  },
  "with-officer": {
    key: "withOfficer",
    icon: Send,
    className: "bg-info-tint text-info-foreground",
  },
  draft: {
    key: "draft",
    icon: PenLine,
    className: "bg-draft-tint text-draft-foreground",
  },
} satisfies Record<
  RequestStatus,
  { key: string; icon: typeof Check; className: string }
>;

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: RequestStatus;
  /** Override the default (translated) label, e.g. "Pending approval" */
  label?: string;
  className?: string;
}) {
  const t = useTranslations("status");
  const { key, icon: Icon, className: tone } = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        tone,
        className,
      )}
    >
      {/* Status icons (check, clock, x, spinner, send, pen) are not
          directional, so they do not flip in RTL. */}
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {label ?? t(key)}
    </span>
  );
}
