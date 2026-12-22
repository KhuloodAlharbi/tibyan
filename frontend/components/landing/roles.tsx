import { useLocale, useTranslations } from "next-intl";

import { DisplayText } from "@/components/typography/arabic-display";
import Glow from "@/components/ui/glow";
import { Section } from "@/components/ui/section";
import { cn } from "@/lib/utils";

import { ProcessStage } from "./process-stage";

const STEPS = [
  "submit",
  "read",
  "search",
  "assess",
  "decide",
  "receive",
] as const;
const DOCUMENTS = [
  "contract",
  "riskAssessment",
  "commercialRegistration",
  "practiceLicense",
] as const;

/** "How it works": the request's path from the employee and back. */
export function Roles({ className }: { className?: string }) {
  const t = useTranslations("roles");
  return (
    <Section
      id="how-it-works"
      className={cn(
        "relative [--line-width:0] sm:py-16 md:pt-16 md:pb-10",
        className,
      )}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <Glow variant="center" />
      </div>
      <div className="relative mx-auto flex max-w-6xl flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-4 px-4 text-center">
          <h2 className="tb-headline text-3xl leading-tight font-semibold sm:text-5xl sm:leading-tight">
            <DisplayText text={t("title")} />
          </h2>
          <p className="tb-reading text-md text-muted-foreground max-w-[640px] font-medium sm:text-xl">
            {t("description")}
          </p>
        </div>
        <div className="w-full">
          <ProcessStage
            direction={useLocale() === "ar" ? "rtl" : "ltr"}
            stamp={t("stamp")}
            labels={{
              play: t("play"),
              pause: t("pause"),
              replay: t("replay"),
            }}
            documents={DOCUMENTS.map((key) => t(`documents.${key}`))}
            steps={STEPS.map((key) => ({
              who: t(`steps.${key}.who`),
              title: t(`steps.${key}.title`),
              description: t(`steps.${key}.description`),
            }))}
          />
        </div>
      </div>
    </Section>
  );
}
