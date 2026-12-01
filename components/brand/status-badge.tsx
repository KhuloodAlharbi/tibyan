import {
  Check,
  Clock,
  Hourglass,
  Loader2,
  PenLine,
  Send,
  UploadCloud,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

export type RequestStatus =
  | "compliant"
  | "needs-review"
  | "non-compliant"
  | "submitted"
  | "uploading"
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
  submitted: {
    key: "submitted",
    icon: Hourglass,
    className: "bg-info-tint text-info-foreground",
  },
  uploading: {
    key: "uploading",
    icon: UploadCloud,
    className: "bg-review-tint text-review-foreground",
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

/** The one badge for every request status: always an icon plus a label. */
export function StatusBadge({
  status,
  label,
  className,
}: {
  status: RequestStatus;
  /** Replaces the default label, e.g. "Pending approval" */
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
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {label ?? t(key)}
    </span>
  );
}
