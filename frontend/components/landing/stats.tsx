import { useLocale, useTranslations } from "next-intl";

import { Scene } from "@/components/landing/scene";
import { Section } from "@/components/ui/section";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

// Facts from the product design, not usage numbers.
// TODO: replace with real figures once the pilot runs.
const STATS = [
  { key: "cited", value: 1, percent: true },
  { key: "aiDecisions", value: 0 },
  { key: "documents", value: 4 },
  { key: "roles", value: 2 },
] as const;

export function Stats({ className }: { className?: string }) {
  const t = useTranslations("stats");
  const locale = useLocale();

  return (
    <Section
      className={cn(
        "relative pt-0 [--line-width:0] sm:pt-0 md:pt-0",
        className,
      )}
    >
      <div className="container mx-auto max-w-[960px]">
        <Scene className="grid grid-cols-2 gap-12 sm:grid-cols-4">
          {STATS.map((item, i) => (
            <div
              key={item.key}
              className="flex flex-col items-start gap-3 text-start"
            >
              <div className="text-foreground text-4xl font-medium sm:text-5xl md:text-6xl">
                {formatNumber(
                  locale,
                  item.value,
                  "percent" in item ? { style: "percent" } : undefined,
                )}
              </div>
              <div
                aria-hidden
                data-f="draw"
                style={{ "--d": `${i * 0.15}s` } as React.CSSProperties}
                className="bg-brand h-0.5 w-12 rounded-full"
              />
              <div className="text-muted-foreground text-sm font-semibold text-pretty">
                {t(item.key)}
              </div>
            </div>
          ))}
        </Scene>
      </div>
    </Section>
  );
}
