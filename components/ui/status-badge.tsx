import { Check, Clock, Loader2, PenLine, Send, X } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * One badge for every request status in TIBYAN.
 * Icon + label every time, so the compliant teal never reads as decoration.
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
    label: "Approved internally",
    icon: Check,
    className: "bg-compliant-tint text-compliant-foreground",
  },
  "needs-review": {
    label: "Needs revision",
    icon: Clock,
    className: "bg-review-tint text-review-foreground",
  },
  "non-compliant": {
    label: "Rejected",
    icon: X,
    className: "bg-noncompliant-tint text-noncompliant-foreground",
  },
  "ai-running": {
    label: "AI review running",
    icon: Loader2,
    className: "bg-info-tint text-info-foreground [&>svg]:animate-spin",
  },
  "with-officer": {
    label: "With compliance officer",
    icon: Send,
    className: "bg-info-tint text-info-foreground",
  },
  draft: {
    label: "Draft",
    icon: PenLine,
    className: "bg-draft-tint text-draft-foreground",
  },
} satisfies Record<
  RequestStatus,
  { label: string; icon: typeof Check; className: string }
>;

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: RequestStatus;
  /** Override the default label, e.g. for Arabic */
  label?: string;
  className?: string;
}) {
  const { label: defaultLabel, icon: Icon, className: tone } = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        tone,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {label ?? defaultLabel}
    </span>
  );
}
