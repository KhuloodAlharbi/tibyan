import { ArrowRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { DisplayHeading } from "@/components/typography/arabic-display";
import { siteConfig } from "@/config/site";
import { arabicDisplay } from "@/config/typography";
import { cn } from "@/lib/utils";

import { Assessment, DataPattern } from "../../brand/elements";
import Glow from "../../ui/glow";
import { LinkButton } from "../../ui/link-button";
import { Section } from "../../ui/section";

export default function Hero({ className }: { className?: string }) {
  const t = useTranslations("hero");
  const common = useTranslations("common");

  return (
    <Section
      id="top"
      className={cn(
        // Fills the first screen; top padding clears the fixed navbar (h-20)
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
            <LinkButton variant="default" size="lg" href={siteConfig.signInUrl}>
              {common("signIn")}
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
          {/* Brand hero visual: a request scanned, findings linked to a
              regulation card. Decorative: the heading carries the message. */}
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
