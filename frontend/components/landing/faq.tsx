import { useTranslations } from "next-intl";

import { DisplayText } from "@/components/typography/arabic-display";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Section } from "@/components/ui/section";

const ITEMS = ["what", "decide", "source", "who", "info"] as const;

export function Faq({ className }: { className?: string }) {
  const t = useTranslations("faq");

  return (
    <Section id="about" className={className}>
      <div className="max-w-container mx-auto flex flex-col items-center gap-8">
        <h2 className="tb-headline text-center text-3xl font-semibold sm:text-5xl">
          <DisplayText text={t("title")} />
        </h2>
        <Accordion type="single" collapsible className="w-full max-w-[800px]">
          {ITEMS.map((key) => (
            <AccordionItem key={key} value={key}>
              <AccordionTrigger>{t(`${key}.q`)}</AccordionTrigger>
              <AccordionContent>
                <p className="tb-reading text-muted-foreground mb-4 max-w-[640px] text-base text-balance">
                  {t(`${key}.a`)}
                </p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </Section>
  );
}
