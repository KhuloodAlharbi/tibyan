import { useTranslations } from "next-intl";
import type { ComponentType } from "react";

import { cn } from "@/lib/utils";

import {
  AiCheck,
  Analytics,
  Decision,
  Request,
  Revision,
  Source,
} from "../../brand/elements";
import { Item, ItemDescription, ItemIcon, ItemTitle } from "../../ui/item";
import { Section } from "../../ui/section";

type Icon = ComponentType<{ className?: string; label?: string | null }>;

// TIBYAN brand icons: navy strokes, teal only where the icon itself uses it.
// Decorative here (label={null}): the title next to each says the same.
const ITEMS: { key: string; Icon: Icon }[] = [
  { key: "preAssessment", Icon: AiCheck },
  { key: "cited", Icon: Source },
  { key: "fixFlags", Icon: Revision },
  { key: "hosting", Icon: Request },
  { key: "officerDecides", Icon: Decision },
  { key: "analytics", Icon: Analytics },
];

export default function Items({ className }: { className?: string }) {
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
