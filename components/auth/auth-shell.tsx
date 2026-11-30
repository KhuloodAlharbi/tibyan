import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { CheckPattern, LogoWhite } from "@/components/brand/elements";
import { DisplayHeading } from "@/components/typography/arabic-display";
import { arabicDisplay } from "@/config/typography";
import { Link } from "@/i18n/navigation";

import { StepRail } from "./step-rail";

/**
 * Shared split layout for all auth pages.
 * Start side (45%): navy brand panel. End side (55%): white, centered form.
 * Below lg the navy panel collapses to a compact header (logo + headline).
 * Grid order + logical properties mirror it automatically in RTL.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  const t = useTranslations("auth");
  const common = useTranslations("common");

  return (
    <div className="bg-background grid min-h-svh lg:grid-cols-[45fr_55fr]">
      {/* Navy brand panel */}
      <aside className="section-navy relative isolate overflow-clip">
        <CheckPattern
          tone="navy"
          background
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
        />
        <div
          aria-hidden
          className="bg-brand-teal/20 pointer-events-none absolute inset-x-0 -bottom-48 -z-10 mx-auto size-[520px] rounded-full blur-3xl"
        />

        <div className="flex flex-col gap-6 px-6 py-6 sm:px-10 lg:sticky lg:top-0 lg:h-svh lg:gap-10 lg:px-12 lg:py-10 xl:px-16">
          <Link
            href="/"
            aria-label={common("homeLink")}
            className="focus-visible:ring-brand-teal w-fit rounded-md focus-visible:ring-2 focus-visible:outline-none"
          >
            <LogoWhite className="h-12 w-auto lg:h-14" alt={common("brand")} />
          </Link>

          <div className="flex flex-col gap-4">
            <DisplayHeading
              as="p"
              text={t("headline")}
              {...arabicDisplay.authHeadline}
              // 24px on small screens, 36px from lg: decorate from lg only
              decorateFrom="lg"
              // Arabic: extra line spacing so the turmeric highlight on the
              // first line does not touch the second line.
              className="text-2xl leading-tight font-semibold text-balance lg:text-4xl rtl:leading-[1.7]"
            />
            <p className="text-muted-foreground hidden max-w-[460px] text-base lg:block">
              {t("subtext")}
            </p>
          </div>

          <StepRail className="mt-auto hidden max-w-[460px] lg:flex" />
        </div>
      </aside>

      {/* Form side */}
      <main className="flex flex-col px-4 py-6 sm:px-8 lg:py-10">
        <Link
          href="/"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-medium focus-visible:ring-[3px] focus-visible:outline-none"
        >
          {/* Directional: points "back" (start side) in both languages. */}
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
          {common("backToHome")}
        </Link>
        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>
      </main>
    </div>
  );
}
