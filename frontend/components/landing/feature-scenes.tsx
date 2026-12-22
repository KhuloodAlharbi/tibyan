import { Check, FileText, Landmark, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

/**
 * Small moving pictures of what TIBYAN does, one per feature. They are
 * decorative (the card's text says the same), so they are hidden from
 * screen readers. Each [data-f] part starts after its --d delay.
 */
const after = (seconds: number, more?: React.CSSProperties) =>
  ({ "--d": `${seconds}s`, ...more }) as React.CSSProperties;

const DOCUMENTS = [
  "contract",
  "riskAssessment",
  "commercialRegistration",
  "practiceLicense",
] as const;

function Line({ width, className }: { width: string; className?: string }) {
  return (
    <span
      className={cn("block h-1.5 rounded-full bg-white/15", className)}
      style={{ width }}
    />
  );
}

function Tick({ delay }: { delay: number }) {
  return (
    <span
      data-f="pop"
      style={after(delay)}
      className="bg-brand text-brand-foreground flex size-5 shrink-0 items-center justify-center rounded-full"
    >
      <Check className="size-3" strokeWidth={3} />
    </span>
  );
}

/** A light passes over the page and leaves each clause checked. */
export function AssessmentScene() {
  const t = useTranslations("features.scenes");
  const widths = ["78%", "62%", "84%", "54%"];
  return (
    <div className="relative mx-auto flex h-full w-full max-w-md flex-col justify-between overflow-hidden rounded-xl border border-white/10 bg-white/5 p-5">
      {widths.map((width, i) => (
        <div key={width} className="flex items-center gap-4">
          {i === 2 ? (
            <span
              data-f="pop"
              style={after(0.5 + i * 0.45)}
              className="bg-review-tint text-review-foreground flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold"
            >
              !
            </span>
          ) : (
            <Tick delay={0.5 + i * 0.45} />
          )}
          <div className="flex flex-1 flex-col gap-1.5">
            <Line width={width} />
            <Line width={`${40 + i * 6}%`} className="bg-white/8" />
          </div>
          {i === 2 && (
            <span
              data-f="in"
              style={after(1.7)}
              className="bg-review-tint text-review-foreground rounded-full px-2.5 py-1 text-xs font-medium"
            >
              {t("gap")}
            </span>
          )}
        </div>
      ))}
      <span
        data-f="sweep"
        style={after(0.2)}
        className="to-brand/25 border-brand absolute inset-x-0 top-0 h-14 border-b-2 bg-linear-to-b from-transparent"
      />
    </div>
  );
}

/** The gap, then a line drawn down to the regulation it comes from. */
export function CitedScene() {
  const t = useTranslations("features.scenes");
  return (
    <div className="mx-auto flex h-full w-full max-w-xs flex-col items-stretch justify-center">
      <div
        data-f="in"
        className="bg-review-tint text-review-foreground flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium"
      >
        <span aria-hidden className="bg-review size-2 rounded-full" />
        {t("gap")}
      </div>
      <span
        data-f="drop"
        style={after(0.6)}
        className="bg-brand ms-6 h-10 w-0.5"
      />
      <div
        data-f="in"
        style={after(1)}
        className="border-brand/60 flex items-start gap-3 rounded-lg border bg-white/5 p-3"
      >
        <Landmark className="text-brand mt-0.5 size-4 shrink-0" />
        <div className="flex flex-1 flex-col gap-2">
          <span className="text-sm leading-snug font-medium">
            {t("regulation")}
          </span>
          <span
            data-f="draw"
            style={after(1.5)}
            className="bg-brand/60 block h-1.5 w-11/12 rounded-full"
          />
          <span
            data-f="draw"
            style={after(1.8)}
            className="bg-brand/60 block h-1.5 w-3/5 rounded-full"
          />
        </div>
      </div>
    </div>
  );
}

/** The request's status moves down to the decision. */
export function FollowScene() {
  const t = useTranslations("status");
  const steps = ["submitted", "withOfficer", "compliant"] as const;
  return (
    <div className="relative mx-auto flex h-full w-fit flex-col justify-center gap-7">
      {steps.map((step, i) => (
        <div key={step} className="relative flex items-center gap-3">
          {i < steps.length - 1 && (
            <span className="absolute start-[9px] top-5 h-7 w-0.5 bg-white/15">
              <span
                data-f="drop"
                style={after(0.5 + i * 0.8)}
                className="bg-brand block size-full"
              />
            </span>
          )}
          <Tick delay={0.2 + i * 0.8} />
          <span
            data-f="in"
            style={after(0.3 + i * 0.8)}
            className="text-sm font-medium"
          >
            {t(step)}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Four separate pages close up into one file. */
export function DocumentsScene() {
  const t = useTranslations("roles.documents");
  return (
    <div className="flex h-full items-center justify-center">
      <div className="flex w-full max-w-lg justify-center gap-2 sm:gap-3">
        {DOCUMENTS.map((key, i) => (
          <div
            key={key}
            data-f="gather"
            style={after(i * 0.12, {
              "--x": `${[-28, -10, 10, 28][i]}px`,
              "--y": `${[14, -12, 16, -8][i]}px`,
              "--r": `${[-7, 4, -4, 7][i]}deg`,
            } as React.CSSProperties)}
            className="relative flex aspect-[3/4] min-w-0 flex-1 flex-col gap-2 rounded-lg border border-white/12 bg-white/7 p-2.5 sm:p-3"
          >
            <FileText className="text-brand size-4" />
            <Line width="90%" />
            <Line width="70%" />
            <span className="mt-auto text-[11px] leading-tight font-medium sm:text-xs">
              {t(key)}
            </span>
            <span className="absolute -end-2 -top-2">
              <Tick delay={1.3 + i * 0.18} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The officer looks at the three choices and takes one. */
export function DecisionScene() {
  const t = useTranslations("officer.decision.options");
  const status = useTranslations("roles");
  return (
    <div className="mx-auto flex h-full w-full max-w-md flex-col justify-center gap-5 rounded-xl border border-white/10 bg-white/5 p-5">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-1 flex-col gap-2">
          <Line width="70%" />
          <Line width="45%" className="bg-white/8" />
        </div>
        <span
          data-f="stamp"
          style={after(1.6)}
          className="border-brand text-brand rounded-md border-2 px-3 py-1 text-sm font-bold"
        >
          {status("stamp")}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-xs font-medium sm:text-sm">
        <span className="relative overflow-hidden rounded-lg border border-white/15 px-2 py-2.5">
          <span
            data-f="fade"
            style={after(1.1)}
            className="bg-brand absolute inset-0"
          />
          <span
            data-f="ink"
            style={after(1.1)}
            className="text-brand-foreground relative inline-flex items-center gap-1.5"
          >
            <Check className="size-3.5" />
            {t("approve")}
          </span>
        </span>
        <span className="rounded-lg border border-white/15 px-2 py-2.5">
          {t("adjust")}
        </span>
        <span className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 px-2 py-2.5">
          <X className="size-3.5" />
          {t("reject")}
        </span>
      </div>
    </div>
  );
}

/** Bars grow. No numbers: this is a drawing, not real figures. */
export function AnalyticsScene() {
  const heights = [34, 52, 44, 68, 60, 88];
  return (
    <div className="mx-auto flex h-full w-full max-w-xs items-end gap-3 border-b border-white/15 px-2">
      {heights.map((height, i) => (
        <span
          key={height}
          data-f="grow"
          style={after(i * 0.12, { height: `${height}%` })}
          className={cn(
            "flex-1 rounded-t-md",
            i === heights.length - 1 ? "bg-brand" : "bg-brand/35",
          )}
        />
      ))}
    </div>
  );
}
