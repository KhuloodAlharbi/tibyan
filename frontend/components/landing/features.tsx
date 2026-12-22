import { useTranslations } from "next-intl";
import type { ComponentType } from "react";

import {
  AnalyticsScene,
  AssessmentScene,
  CitedScene,
  DecisionScene,
  DocumentsScene,
  FollowScene,
} from "@/components/landing/feature-scenes";
import { Scene } from "@/components/landing/scene";
import { DisplayText } from "@/components/typography/arabic-display";
import Glow from "@/components/ui/glow";
import { Section } from "@/components/ui/section";
import { cn } from "@/lib/utils";

// Wide and narrow cards take turns, so the rows don't look the same.
const ITEMS: { key: string; Picture: ComponentType; wide?: boolean }[] = [
  { key: "assessment", Picture: AssessmentScene, wide: true },
  { key: "cited", Picture: CitedScene },
  { key: "follow", Picture: FollowScene },
  { key: "documents", Picture: DocumentsScene, wide: true },
  { key: "officerDecides", Picture: DecisionScene, wide: true },
  { key: "analytics", Picture: AnalyticsScene },
];

export function Features({ className }: { className?: string }) {
  const t = useTranslations("features");

  return (
    <Section
      id="features"
      className={cn(
        "relative pt-0 [--line-width:0] sm:pt-0 md:pt-0",
        className,
      )}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <Glow variant="center" />
      </div>
      {/* The request's path carries on from the section above */}
      <Scene className="relative mx-auto mb-8 h-24 w-px sm:h-32">
        <span
          aria-hidden
          data-f="drop"
          className="to-brand block h-full w-px bg-linear-to-b from-transparent"
        />
      </Scene>
      <div className="relative mx-auto flex max-w-6xl flex-col items-center gap-10 sm:gap-14">
        <h2 className="tb-headline max-w-[640px] text-center text-3xl leading-tight font-semibold text-balance sm:text-5xl sm:leading-tight">
          <DisplayText text={t("title")} />
        </h2>
        <ul className="grid w-full grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ITEMS.map(({ key, Picture, wide }) => (
            <li key={key} className={cn("flex", wide && "lg:col-span-2")}>
              <Scene className="hover:border-brand/40 flex w-full flex-col gap-6 rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition-colors duration-300 sm:p-6">
                <div aria-hidden className="h-52">
                  <Picture />
                </div>
                <div className="flex flex-col gap-2">
                  <h3 className="text-lg font-semibold">{t(`${key}.title`)}</h3>
                  <p className="text-muted-foreground max-w-[52ch] text-sm leading-relaxed text-pretty sm:text-base">
                    {t(`${key}.description`)}
                  </p>
                </div>
              </Scene>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
