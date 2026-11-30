import { Section } from "../../ui/section";

interface StatItemProps {
  label?: string;
  value: string | number;
  suffix?: string;
  description?: string;
}

interface StatsProps {
  items?: StatItemProps[] | false;
  className?: string;
}

/**
 * Real numbers only. These are guarantees of the product design, not
 * usage figures; swap in measured numbers (requests assessed, median
 * review time...) once the pilot produces them.
 */
const DEFAULT_STATS: StatItemProps[] = [
  {
    value: 100,
    suffix: "%",
    description: "of AI findings cite the regulation they come from",
  },
  {
    value: 0,
    description: "decisions made by the AI. The officer always decides",
  },
  {
    value: 2,
    description: "request types: outsourcing and new products",
  },
  {
    value: 2,
    description: "roles: bank employee and compliance officer",
  },
];

export default function Stats({
  items = DEFAULT_STATS,
  className,
}: StatsProps) {
  return (
    <Section className={className}>
      <div className="container mx-auto max-w-[960px]">
        {items !== false && items.length > 0 && (
          <div className="grid grid-cols-2 gap-12 sm:grid-cols-4">
            {items.map((item) => (
              <div
                key={`${item.value}-${item.description}`}
                className="flex flex-col items-start gap-3 text-left"
              >
                {item.label && (
                  <div className="text-muted-foreground text-sm font-semibold">
                    {item.label}
                  </div>
                )}
                <div className="flex items-baseline gap-1">
                  <div className="text-foreground text-4xl font-medium sm:text-5xl md:text-6xl">
                    {item.value}
                  </div>
                  {item.suffix && (
                    <div className="text-foreground text-2xl font-semibold">
                      {item.suffix}
                    </div>
                  )}
                </div>
                <div aria-hidden className="bg-brand h-0.5 w-8 rounded-full" />
                {item.description && (
                  <div className="text-muted-foreground text-sm font-semibold text-pretty">
                    {item.description}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Section>
  );
}
