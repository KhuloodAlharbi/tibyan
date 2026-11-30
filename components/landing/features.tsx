import { useTranslations } from "next-intl";
import type { ComponentType } from "react";

import {
  AiCheck,
  Analytics,
  Decision,
  Request,
  Revision,
  Source,
} from "@/components/brand/elements";
import {
  Item,
  ItemDescription,
  ItemIcon,
  ItemTitle,
} from "@/components/ui/item";
import { Section } from "@/components/ui/section";
import { cn } from "@/lib/utils";

type Icon = ComponentType<{ className?: string; label?: string | null }>;

// Icons are decorative: each title already says the same thing.
const ITEMS: { key: string; Icon: Icon }[] = [
  { key: "preAssessment", Icon: AiCheck },
  { key: "cited", Icon: Source },
  { key: "fixFlags", Icon: Revision },
  { key: "hosting", Icon: Request },
  { key: "officerDecides", Icon: Decision },
  { key: "analytics", Icon: Analytics },
];

export function Features({ className }: { className?: string }) {
  const t = useTranslations("features");

  return (
    <Section id="features" className={cn(className)}>
      <div className="max-w-container mx-auto flex flex-col items-center gap-6 sm:gap-20">
        <h2 className="tb-headline max-w-[640px] text-center text-3xl leading-tight font-semibold sm:text-5xl sm:leading-tight">
          {t("title")}
        </h2>
        <div className="grid auto-rows-fr grid-cols-1 gap-0 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {ITEMS.map(({ key, Icon }) => (
            <Item key={key}>
              <ItemTitle className="flex items-center gap-2">
                <ItemIcon>
                  <Icon className="size-6" label={null} />
                </ItemIcon>
                {t(`${key}.title`)}
              </ItemTitle>
              <ItemDescription className="max-w-[320px]">
                {t(`${key}.description`)}
              </ItemDescription>
            </Item>
          ))}
        </div>
      </div>
    </Section>
  );
}
