import { useTranslations } from "next-intl";

import { ContactForm } from "@/components/landing/contact-form";
import { DisplayText } from "@/components/typography/arabic-display";
import { LinkButton } from "@/components/ui/link-button";
import { Section } from "@/components/ui/section";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

export function Contact({ className }: { className?: string }) {
  const t = useTranslations("contact");
  const common = useTranslations("common");
  const email = siteConfig.links.email;

  return (
    <Section
      id="contact"
      className={cn(
        "relative scroll-mt-8 [--line-width:0] sm:py-20 md:pt-24 md:pb-14",
        className,
      )}
    >
      <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="flex flex-col items-start gap-6">
          <h2 className="tb-headline text-3xl leading-tight font-semibold text-balance sm:text-5xl sm:leading-tight">
            <DisplayText text={t("title")} />
          </h2>
          <p className="tb-reading text-muted-foreground max-w-[46ch] text-base leading-relaxed sm:text-xl">
            {t("description")}
          </p>
          {email && (
            <a
              href={`mailto:${email}`}
              dir="ltr"
              className="text-brand text-lg font-semibold underline-offset-4 hover:underline"
            >
              {email}
            </a>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-white/10 pt-6">
            <span className="text-muted-foreground text-sm sm:text-base">
              {t("try")}
            </span>
            <LinkButton
              variant="default"
              size="lg"
              href={siteConfig.getStartedUrl}
            >
              {common("getStarted")}
            </LinkButton>
          </div>
        </div>
        <ContactForm />
      </div>
    </Section>
  );
}
