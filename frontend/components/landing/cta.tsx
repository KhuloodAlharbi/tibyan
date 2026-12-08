import { useTranslations } from "next-intl";

import { CheckPattern } from "@/components/brand/elements";
import Glow from "@/components/ui/glow";
import { LinkButton } from "@/components/ui/link-button";
import { Section } from "@/components/ui/section";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

export function Cta({ className }: { className?: string }) {
  const t = useTranslations("cta");
  const common = useTranslations("common");
  const email = siteConfig.links.email;

  return (
    <Section
      id="contact"
      className={cn("section-navy group relative overflow-hidden", className)}
    >
      <CheckPattern
        tone="navy"
        background
        className="fade-y pointer-events-none absolute inset-0 h-full w-full"
      />
      <div className="max-w-container relative z-10 mx-auto flex flex-col items-center gap-6 text-center sm:gap-8">
        <h2 className="tb-headline max-w-[720px] text-3xl leading-tight font-semibold text-balance sm:text-5xl sm:leading-tight">
          {t("title")}
        </h2>
        {email && (
          <p className="text-muted-foreground max-w-[600px] font-medium">
            {t("description", { email })}
          </p>
        )}
        <div className="flex justify-center gap-4">
          <LinkButton
            variant="default"
            size="lg"
            href={siteConfig.getStartedUrl}
          >
            {common("getStarted")}
          </LinkButton>
          {email && (
            <LinkButton variant="glow" size="lg" href={`mailto:${email}`}>
              {t("contact")}
            </LinkButton>
          )}
        </div>
      </div>
      <div className="absolute inset-0 translate-y-[1rem] opacity-80 transition-all duration-500 ease-in-out group-hover:translate-y-[-2rem] group-hover:opacity-100">
        <Glow variant="bottom" />
      </div>
    </Section>
  );
}
