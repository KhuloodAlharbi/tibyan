"use client";

import { AlertCircle, CheckCircle2, Clock, Info } from "lucide-react";
import * as React from "react";

import { DisplayText } from "@/components/typography/arabic-display";
import { cn } from "@/lib/utils";

export function AuthHeading({
  title,
  description,
  headingRef,
}: {
  title: string;
  description?: React.ReactNode;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="mb-8 flex flex-col gap-2">
      <h1
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className="tb-headline text-3xl font-semibold outline-none sm:text-4xl xl:text-5xl"
      >
        <DisplayText text={title} />
      </h1>
      {description && (
        <p className="text-muted-foreground text-base sm:text-lg">
          {description}
        </p>
      )}
    </header>
  );
}

const NOTICE_TONES = {
  error: {
    className: "bg-noncompliant-tint text-noncompliant-foreground",
    icon: AlertCircle,
  },
  pending: {
    className: "bg-review-tint text-review-foreground",
    icon: Clock,
  },
  info: { className: "bg-info-tint text-info-foreground", icon: Info },
  success: {
    className: "bg-compliant-tint text-compliant-foreground",
    icon: CheckCircle2,
  },
} as const;

/** Inline message. Errors are read out right away by screen readers. */
export const Notice = React.forwardRef<
  HTMLDivElement,
  {
    tone: keyof typeof NOTICE_TONES;
    title?: string;
    children: React.ReactNode;
    className?: string;
  }
>(function Notice({ tone, title, children, className }, ref) {
  const { className: toneClass, icon: Icon } = NOTICE_TONES[tone];
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex gap-3 rounded-lg px-4 py-3 text-sm outline-none",
        toneClass,
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex flex-col gap-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
});

/** Solid navy for primary buttons (the default button is a lighter gradient). */
export const AUTH_PRIMARY = "bg-primary hover:bg-primary/90 bg-none";
