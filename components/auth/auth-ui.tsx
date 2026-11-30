"use client";

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Info,
  Loader2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
        className="text-3xl font-semibold tracking-tight outline-none"
      >
        {title}
      </h1>
      {description && (
        <p className="text-muted-foreground text-base">{description}</p>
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

/** Password field with a show/hide button. */
export function PasswordInput({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  const t = useTranslations("auth");
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        className={cn("pe-11", className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? t("hidePassword") : t("showPassword")}
        aria-pressed={visible}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 absolute inset-y-0 end-0 flex w-10 items-center justify-center rounded-e-md outline-none focus-visible:ring-[3px]"
      >
        {visible ? (
          <EyeOff className="size-4" aria-hidden />
        ) : (
          <Eye className="size-4" aria-hidden />
        )}
      </button>
    </div>
  );
}

/** Solid navy for auth buttons (the default button is a lighter gradient). */
export const AUTH_PRIMARY = "bg-primary hover:bg-primary/90 bg-none";

/** Full-width navy primary button with a loading state. */
export function SubmitButton({
  loading,
  loadingText,
  children,
  className,
}: {
  loading: boolean;
  loadingText: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Button
      type="submit"
      size="lg"
      disabled={loading}
      aria-busy={loading}
      className={cn("w-full", AUTH_PRIMARY, className)}
    >
      {loading ? (
        <>
          <Loader2 className="animate-spin" aria-hidden />
          {loadingText}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

export function OrDivider() {
  const t = useTranslations("common");
  return (
    <div className="text-muted-foreground flex items-center gap-3 text-xs font-medium tracking-wide uppercase">
      <span className="bg-border h-px flex-1" />
      {t("or")}
      <span className="bg-border h-px flex-1" />
    </div>
  );
}

/** Shared link style for auth footers. */
export const AUTH_LINK =
  "text-foreground focus-visible:ring-ring/40 rounded-sm font-semibold underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:outline-none";

/** An email address inside a translated sentence, kept left to right. */
export function EmailText({ children }: { children: React.ReactNode }) {
  return (
    <bdi dir="ltr" className="text-foreground font-semibold break-all">
      {children}
    </bdi>
  );
}

/** Email inputs: typed left to right, aligned to the end on Arabic pages. */
export const EMAIL_INPUT_PROPS = {
  type: "email",
  autoComplete: "email",
  inputMode: "email",
  dir: "ltr",
  className: "rtl:text-end",
} as const;
