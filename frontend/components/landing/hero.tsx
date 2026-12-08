import { ArrowRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Assessment, DataPattern } from "@/components/brand/elements";
import { DisplayHeading } from "@/components/typography/arabic-display";
import Glow from "@/components/ui/glow";
import { LinkButton } from "@/components/ui/link-button";
import { Section } from "@/components/ui/section";
import { siteConfig } from "@/config/site";
import { arabicDisplay } from "@/config/typography";
import { cn } from "@/lib/utils";

export function Hero({ className }: { className?: string }) {
  const t = useTranslations("hero");
  const common = useTranslations("common");

  return (
    <Section
      id="top"
      className={cn(
        // Fills the first screen; top padding clears the fixed navbar
        "section-navy relative flex min-h-svh flex-col overflow-hidden border-b-0 pt-28 pb-0 sm:pt-30 sm:pb-0 md:pt-32 md:pb-0",
        className,
      )}
    >
      <DataPattern
        tone="navy"
        className="fade-bottom pointer-events-none absolute inset-0 h-full w-full"
        background
      />
      <div className="max-w-container relative mx-auto flex w-full flex-1 flex-col">
        <div className="flex flex-1 flex-col items-center gap-5 text-center sm:gap-6">
          <DisplayHeading
            as="h1"
            text={t("title")}
            {...arabicDisplay.heroTitle}
            decorateFrom="always"
            className="animate-appear relative z-10 inline-block text-4xl leading-tight font-semibold text-balance sm:text-6xl sm:leading-tight md:text-6xl md:leading-tight"
          />
          <p className="tb-reading text-md animate-appear text-muted-foreground relative z-10 max-w-[740px] font-medium text-balance opacity-0 delay-100 sm:text-xl">
            {t("description")}
          </p>
          <div className="animate-appear relative z-10 flex justify-center gap-4 opacity-0 delay-300">
            <LinkButton
              variant="default"
              size="lg"
              href={siteConfig.getStartedUrl}
            >
              {common("getStarted")}
            </LinkButton>
            <LinkButton
              variant="glow"
              size="lg"
              href="#how-it-works"
              iconRight={
                <ArrowRightIcon className="ms-2 size-4 rtl:rotate-180" />
              }
            >
              {t("howItWorks")}
            </LinkButton>
          </div>
          {/* Decorative: the headline carries the message */}
          <div className="relative flex w-full flex-1 flex-col justify-center pt-2 pb-12 sm:pb-16">
            <Glow
              variant="center"
              className="animate-appear-zoom opacity-0 delay-1000"
            />
            <div className="animate-appear relative z-10 opacity-0 delay-700">
              <Assessment
                tone="navy"
                animated
                label={null}
                className="mx-auto h-auto w-full max-w-[800px]"
              />
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}
