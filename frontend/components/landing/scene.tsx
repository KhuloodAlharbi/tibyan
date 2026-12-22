"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Plays the [data-f] parts inside it once, when it comes on screen, and again
 * when the pointer enters. The motion itself is in globals.css (.tb-scene).
 */
export function Scene({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [run, setRun] = useState(0);
  const startedAt = useRef(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        startedAt.current = performance.now();
        setSeen(true);
        observer.disconnect();
      },
      { threshold: 0.3 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      onPointerEnter={(event) => {
        // Let the first showing finish before it can start again.
        const now = performance.now();
        if (event.pointerType !== "mouse" || !seen) return;
        if (now - startedAt.current < 4000) return;
        startedAt.current = now;
        setRun((n) => n + 1);
      }}
    >
      <div
        key={run}
        className="tb-scene contents"
        data-on={seen ? "" : undefined}
      >
        {children}
      </div>
    </div>
  );
}
