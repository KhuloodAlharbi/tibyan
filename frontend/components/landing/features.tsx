import { useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";

import { Scene } from "@/components/landing/scene";
import Glow from "@/components/ui/glow";
import { Section } from "@/components/ui/section";
import { cn } from "@/lib/utils";

const after = (seconds: number) => ({ "--d": `${seconds}s` }) as CSSProperties;

/** A light passes over the word and leaves it lit. */
function Read({ children }: { children: ReactNode }) {
  return (
    <span className="relative inline-block">
      <span className="text-white/20">{children}</span>
      <span aria-hidden data-f="read" className="absolute inset-0">
        {children}
      </span>
      <span
        aria-hidden
        data-f="scan"
        className="bg-brand absolute -inset-y-1 w-1 rounded-full"
      />
    </span>
  );
}

/** The word is underlined, then gets a footnote number. */
function Cite({ children }: { children: ReactNode }) {
  return (
    <span className="relative inline-block">
      {children}
      <span
        aria-hidden
        data-f="draw"
        style={after(0.2)}
        className="bg-brand absolute inset-x-0 -bottom-2 h-1 rounded-full"
      />
      <span
        aria-hidden
        data-f="pop"
        style={after(0.8)}
        className="text-brand absolute start-full top-0 ms-2 text-[0.4em] leading-none"
      >
        1
      </span>
    </span>
  );
}

/** Three stops light up one after the other under the word. */
function Follow({ children }: { children: ReactNode }) {
  return (
    <span className="relative inline-block">
      {children}
      <span
        aria-hidden
        className="absolute inset-x-0 -bottom-4 flex h-4 items-center justify-between rtl:-bottom-7"
      >
        <span
          data-f="draw"
          style={after(0.3)}
          className="bg-brand/50 absolute inset-x-0 h-0.5"
        />
        {[0.2, 0.6, 1].map((delay) => (
          <span
            key={delay}
            data-f="pop"
            style={after(delay)}
            className="bg-brand relative size-3 rounded-full last:size-4"
          />
        ))}
      </span>
    </span>
  );
}

/** The words land as a stamp. */
function Decide({ children }: { children: ReactNode }) {
  return (
    <span
      data-f="stamp"
      style={after(0.3)}
      className="border-brand text-brand inline-block rounded-2xl border-4 px-5 py-2 text-[0.65em] whitespace-nowrap sm:px-8 sm:py-4 sm:text-[0.75em]"
    >
      {children}
    </span>
  );
}

// Each word acts out what it says, one step further along than the last.
const WORDS = [
  { key: "read", Word: Read, step: "" },
  { key: "cite", Word: Cite, step: "ms-[6%] lg:ms-[14%]" },
  { key: "follow", Word: Follow, step: "ms-[12%] lg:ms-[28%]" },
  { key: "decide", Word: Decide, step: "lg:ms-[38%]" },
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
      <div className="relative mx-auto flex max-w-6xl flex-col gap-12 sm:gap-16">
        <h2 className="text-center text-xl font-medium sm:text-2xl">
          {t("title")}
        </h2>
        <ul className="flex flex-col gap-14 sm:gap-16">
          {WORDS.map(({ key, Word, step }) => (
            <li key={key} className={step}>
              <Scene className="flex flex-col items-start gap-8">
                <h3 className="tb-headline text-5xl leading-tight font-semibold sm:text-7xl sm:leading-tight lg:text-8xl lg:leading-tight">
                  <Word>{t(`${key}.word`)}</Word>
                </h3>
                <p className="text-muted-foreground text-base sm:text-lg">
                  {t(`${key}.note`)}
                </p>
              </Scene>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
