import { useLocale, useTranslations } from "next-intl";

import { formatNumber } from "@/lib/format";

import { Section } from "../../ui/section";

/**
 * Real numbers only. These are guarantees of the product design, not
 * usage figures; swap in measured numbers (requests assessed, median
 * review time...) once the pilot produces them.
 */
const STATS = [
  { key: "cited", value: 1, percent: true },
  { key: "aiDecisions", value: 0 },
  { key: "requestTypes", value: 2 },
  { key: "roles", value: 2 },
] as const;

export default function Stats({ className }: { className?: string }) {
  const t = useTranslations("stats");
  const locale = useLocale();

  return (
    <Section className={className}>
      <div className="container mx-auto max-w-[960px]">
        <div className="grid grid-cols-2 gap-12 sm:grid-cols-4">
          {STATS.map((item) => (
            <div
              key={item.key}
              className="flex flex-col items-start gap-3 text-start"
            >
              <div className="text-foreground text-4xl font-medium sm:text-5xl md:text-6xl">
                {/* Intl per locale, Western digits in both languages */}
                {formatNumber(
                  locale,
                  item.value,
                  "percent" in item ? { style: "percent" } : undefined,
                )}
              </div>
              <div aria-hidden className="bg-brand h-0.5 w-8 rounded-full" />
              <div className="text-muted-foreground text-sm font-semibold text-pretty">
                {t(item.key)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
