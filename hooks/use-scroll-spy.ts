"use client";

import { useEffect, useState } from "react";

/** Scroll distance after which the navbar turns solid. */
const SCROLLED_AT = 24;

/**
 * Which landing section is on screen, and whether the page has scrolled.
 * A section turns active once it reaches a third of the way down the screen.
 * At the bottom of the page the last section is active, however short it is.
 */
export function useScrollSpy(ids: readonly string[]) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const idsKey = ids.join("|");

  useEffect(() => {
    const sectionIds = idsKey.split("|");
    let frame = 0;

    const read = () => {
      frame = 0;
      const y = window.scrollY;
      setScrolled(y > SCROLLED_AT);

      const sections = sectionIds
        .map((id) => document.getElementById(id))
        .filter((el): el is HTMLElement => el !== null);
      if (sections.length === 0) return;

      const doc = document.documentElement;
      const atBottom = window.innerHeight + y >= doc.scrollHeight - 2;
      if (atBottom) {
        setActiveId(sections[sections.length - 1].id);
        return;
      }

      const readLine = window.innerHeight / 3;
      let current: string | null = null;
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= readLine) {
          current = section.id;
        }
      }
      setActiveId(current);
    };

    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };

    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [idsKey]);

  return { activeId, scrolled };
}
