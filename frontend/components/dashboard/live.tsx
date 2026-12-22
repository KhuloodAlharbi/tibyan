"use client";

import { useEffect, useRef, useState } from "react";

import { useRouter } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";

const EVERY = 60_000;

/** Reads the page's numbers again every minute, while the page is in view. */
export function LiveLabel({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, EVERY);
    return () => clearInterval(timer);
  }, [router]);
  return (
    <p className="text-muted-foreground flex items-center gap-2 text-sm">
      <span aria-hidden className="relative flex size-2">
        <span className="bg-brand absolute inset-0 rounded-full motion-safe:animate-ping" />
        <span className="bg-brand relative size-2 rounded-full" />
      </span>
      {children}
    </p>
  );
}

/** A number that counts from its old value to the new one when it changes. */
export function Ticker({ value, locale }: { value: number; locale: string }) {
  const [shown, setShown] = useState(value);
  const last = useRef(value);
  useEffect(() => {
    const from = last.current;
    if (from === value) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = still ? 1 : Math.min(1, (now - start) / 600);
      last.current = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      setShown(last.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{formatNumber(locale, shown)}</>;
}
