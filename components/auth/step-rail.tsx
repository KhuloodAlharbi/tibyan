"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ComponentType, useState } from "react";

import { CheckCite, Officer, Submit } from "@/components/brand/elements";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

type Illustration = ComponentType<{
  className?: string;
  tone?: "light" | "navy";
  label?: string | null;
}>;

const STEPS: {
  key: "submit" | "check" | "officer";
  Illustration: Illustration;
}[] = [
  { key: "submit", Illustration: Submit },
  { key: "check", Illustration: CheckCite },
  { key: "officer", Illustration: Officer },
];

/**
 * Vertical 3-step rail. Each step is highlighted for ~3s while a teal line
 * draws down beside it; finished steps get a check; after the last step the
 * rail holds briefly and loops. Timing is driven by CSS animations
 * (onAnimationEnd), so hovering pauses everything with animation-play-state.
 * Under prefers-reduced-motion it renders static. The rail draws top to
 * bottom, so it reads the same in RTL; the grid puts markers on the start side.
 */
export function StepRail({ className }: { className?: string }) {
  const t = useTranslations("auth");
  const reduced = useReducedMotion();
  // 0..2 = step in progress, 3 = all done (short hold before looping)
  const [active, setActive] = useState(0);
  const [cycle, setCycle] = useState(0);
  const [paused, setPaused] = useState(false);

  const playState = paused ? "paused" : "running";

  return (
    <ol
      className={cn("relative flex flex-col", className)}
      aria-label={t("railLabel")}
      data-rail
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {STEPS.map(({ key, Illustration }, index) => {
        const isActive = !reduced && index === active;
        const isDone = !reduced && index < active;
        const isLast = index === STEPS.length - 1;

        return (
          <li
            key={key}
            aria-current={isActive ? "step" : undefined}
            className="grid grid-cols-[2rem_1fr] gap-x-4"
          >
            {/* Marker + rail segment */}
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold transition-colors duration-300",
                  isDone
                    ? "border-brand-teal bg-brand-teal text-brand-navy"
                    : isActive
                      ? "border-brand-teal text-white"
                      : "border-white/25 text-white/70",
                  reduced && "border-white/40 text-white",
                )}
              >
                {isDone ? (
                  <Check className="size-4" strokeWidth={3} aria-hidden />
                ) : (
                  index + 1
                )}
                {isDone && <span className="sr-only">{t("stepDone")}</span>}
              </span>
              <span
                aria-hidden
                className={cn(
                  "relative my-2 w-0.5 flex-1 overflow-hidden rounded-full bg-white/15",
                  isLast && "min-h-6",
                )}
              >
                {!reduced && (isActive || isDone) && (
                  <span
                    key={`${cycle}-${index}`}
                    className="bg-brand-teal absolute inset-0 origin-top rounded-full"
                    style={
                      isActive
                        ? {
                            animation: "tb-rail-fill 3s linear both",
                            animationPlayState: playState,
                          }
                        : undefined
                    }
                    onAnimationEnd={
                      isActive ? () => setActive((a) => a + 1) : undefined
                    }
                  />
                )}
              </span>
            </div>

            {/* Content */}
            <div
              className={cn(
                "flex items-start gap-4 pb-6 transition-opacity duration-300",
                !reduced && !isActive && "opacity-60",
              )}
            >
              <div className="w-24 shrink-0 rounded-lg border border-white/10 bg-white/[0.04] p-1.5">
                <Illustration
                  tone="navy"
                  label={null}
                  className="h-auto w-full"
                />
              </div>
              <p className="pt-1 text-sm leading-snug font-medium text-white">
                {t(`steps.${key}`)}
              </p>
            </div>
          </li>
        );
      })}

      {/* Hold after the last step, then loop (pauses with the rail). */}
      {!reduced && active === STEPS.length && (
        <span
          key={`hold-${cycle}`}
          aria-hidden
          className="sr-only"
          style={{
            animation: "tb-rail-hold 1.4s linear both",
            animationPlayState: playState,
          }}
          onAnimationEnd={() => {
            setActive(0);
            setCycle((c) => c + 1);
          }}
        />
      )}
    </ol>
  );
}
