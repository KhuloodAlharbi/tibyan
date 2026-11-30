"use client";

import { Mail } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { Decision } from "@/components/brand/elements";
import { StatusBadge } from "@/components/brand/status-badge";
import { Button } from "@/components/ui/button";
import { authConfig } from "@/config/auth";
import { siteConfig } from "@/config/site";
import { Link } from "@/i18n/navigation";
import {
  readSubmittedRequest,
  resendVerificationEmail,
  type SubmittedRequest,
} from "@/lib/auth";
import { formatNumber } from "@/lib/format";

import { AUTH_LINK, AuthHeading, EmailText, Notice } from "./auth-ui";

// Read the hand-off from /register once on the client (sessionStorage).
const noop = () => () => {};
function useSubmittedRequest(): SubmittedRequest | null | undefined {
  const raw = useSyncExternalStore(
    noop,
    () => JSON.stringify(readSubmittedRequest()),
    () => "pending-hydration",
  );
  return useMemo(
    () =>
      raw === "pending-hydration"
        ? undefined
        : (JSON.parse(raw) as SubmittedRequest | null),
    [raw],
  );
}

const email = (chunks: React.ReactNode) => <EmailText>{chunks}</EmailText>;

export function SubmittedStatus() {
  const t = useTranslations("auth.submitted");
  const request = useSubmittedRequest();

  if (request === undefined) return null; // first client paint

  if (request === null) {
    return (
      <>
        <AuthHeading
          title={t("genericTitle")}
          description={t("genericDescription")}
        />
        <BackToSignIn />
      </>
    );
  }

  return request.role === "officer" ? (
    <OfficerPending address={request.email} />
  ) : (
    <EmployeeVerify address={request.email} />
  );
}

function EmployeeVerify({ address }: { address: string }) {
  const t = useTranslations("auth.submitted");
  const locale = useLocale();
  // The first email was just sent, so the cooldown starts immediately.
  const [secondsLeft, setSecondsLeft] = useState<number>(
    authConfig.resendCooldownSeconds,
  );
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  async function resend() {
    setSending(true);
    await resendVerificationEmail(address);
    setSending(false);
    setResent(true);
    setSecondsLeft(authConfig.resendCooldownSeconds);
  }

  return (
    <>
      <div className="bg-secondary mb-6 flex size-14 items-center justify-center rounded-2xl">
        <Mail className="text-foreground size-7" aria-hidden />
      </div>
      <AuthHeading
        title={t("employeeTitle")}
        description={t.rich("employeeBody", { email, address })}
      />

      <div className="flex flex-col gap-4">
        {resent && <Notice tone="success">{t("resent")}</Notice>}
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          onClick={resend}
          disabled={sending || secondsLeft > 0}
          aria-busy={sending}
        >
          {sending
            ? t("sending")
            : secondsLeft > 0
              ? t("resendIn", { seconds: formatNumber(locale, secondsLeft) })
              : t("resend")}
        </Button>
        <p className="text-muted-foreground text-sm">{t("spam")}</p>
      </div>

      <BackToSignIn />
    </>
  );
}

function OfficerPending({ address }: { address: string }) {
  const t = useTranslations("auth.submitted");
  const status = useTranslations("status");
  const steps = [
    t("officerStep1"),
    t.rich("officerStep2", { email, address }),
    t("officerStep3"),
  ];

  return (
    <>
      <div className="bg-secondary mb-6 flex size-14 items-center justify-center rounded-2xl">
        <Decision className="size-8" label={null} />
      </div>
      <AuthHeading
        title={t("officerTitle")}
        description={t("officerDescription")}
      />

      <div className="flex flex-col gap-5">
        <StatusBadge
          status="needs-review"
          label={status("pendingApproval")}
          className="self-start"
        />
        <ol className="flex flex-col gap-3 text-sm">
          {steps.map((line, i) => (
            <li key={i} className="flex gap-3">
              <span className="bg-secondary flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                {i + 1}
              </span>
              <span className="pt-0.5">{line}</span>
            </li>
          ))}
        </ol>
      </div>

      <BackToSignIn />
    </>
  );
}

function BackToSignIn() {
  const common = useTranslations("common");
  return (
    <p className="text-muted-foreground mt-8 text-center text-sm">
      <Link href={siteConfig.signInUrl} className={AUTH_LINK}>
        {common("backToSignIn")}
      </Link>
    </p>
  );
}
