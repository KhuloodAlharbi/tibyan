import type { AnalysisCard } from "@backend/compliance-agent/chat-types";
import {
  CircleCheckBig,
  FileText,
  ListChecks,
  type LucideIcon,
  PenLine,
  Scale,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

type Phase = NonNullable<AnalysisCard["progress"]>["phase"];

/** The phases of an assessment, in the order they run. */
const STEPS: { key: Phase | "complete"; Icon: LucideIcon }[] = [
  { key: "reading_documents", Icon: FileText },
  { key: "extracting_clauses", Icon: ListChecks },
  { key: "retrieving", Icon: Search },
  { key: "assessing", Icon: Scale },
  { key: "verifying", Icon: ShieldCheck },
  { key: "writing", Icon: PenLine },
  { key: "complete", Icon: CircleCheckBig },
];

/** Where a running assessment is: finished steps filled, the current one dark, the rest light. */
export function AssessmentSteps({ phase }: { phase: Phase | null }) {
  const t = useTranslations("assistant.compliance.steps");
  // -1 while the phase is unknown: no step is claimed to have started
  const current = STEPS.findIndex((step) => step.key === phase);
  return (
    <ol aria-label={t("label")} className="flex">
      {STEPS.map(({ key, Icon }, index) => {
        const state = index < current ? "done" : index === current ? "current" : "waiting";
        return (
          <li
            key={key}
            aria-current={state === "current" ? "step" : undefined}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-2 px-1 text-center"
          >
            {index > 0 && (
              // The line from the previous step, filled once this one is reached
              <span
                aria-hidden
                className={cn(
                  "absolute end-1/2 top-4 h-0.5 w-full -translate-y-1/2 transition-colors",
                  index <= current ? "bg-brand-teal" : "bg-border",
                )}
              />
            )}
            <span
              className={cn(
                "relative z-10 flex size-8 items-center justify-center rounded-full transition-colors",
                state === "done" && "bg-brand-teal text-brand-navy",
                state === "current" && "bg-brand-navy ring-brand-teal/40 text-white ring-4",
                state === "waiting" && "bg-muted text-muted-foreground",
              )}
            >
              <Icon aria-hidden className="size-4" />
            </span>
            <span
              className={cn(
                "sr-only text-xs sm:not-sr-only",
                state === "current" ? "font-semibold" : "text-muted-foreground",
              )}
            >
              {t(key)}
              {state === "done" && <span className="sr-only">{` (${t("done")})`}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
