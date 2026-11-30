import { useTranslations } from "next-intl";

import { Section } from "@/components/ui/section";
import { siteConfig } from "@/config/site";

/** "Assessed against" row. Hidden until config/site.ts lists the regulations. */
export function Regulations({ className }: { className?: string }) {
  const t = useTranslations("logos");
  const regulations = siteConfig.regulations;
  if (regulations.length === 0) return null;

  return (
    <Section className={className}>
      <div className="max-w-container mx-auto flex flex-col items-center gap-8 text-center">
        <h2 className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">
          {t("title")}
        </h2>
        <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4">
          {regulations.map((name) => (
            <li
              key={name}
              className="text-foreground text-base font-semibold sm:text-lg"
            >
              {name}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
