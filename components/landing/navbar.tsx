"use client";

import { Menu, X } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { siteConfig } from "@/config/site";
import { useScrollSpy } from "@/hooks/use-scroll-spy";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { LanguageSwitcher } from "./language-switcher";

/** Section ids on the landing page and their label keys in messages ("nav.*"). */
export const NAV_LINKS = [
  { id: "how-it-works", key: "howItWorks" },
  { id: "features", key: "features" },
  { id: "about", key: "about" },
  { id: "contact", key: "contact" },
] as const;

const NAV_IDS = NAV_LINKS.map((link) => link.id);

// Collapse the bar below this width. Driven by matchMedia so the state is
// explicit and cannot be defeated by a single Tailwind breakpoint prefix.
const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribeDesktop(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/** Server render assumes desktop; the client corrects it right after hydration. */
function useIsDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );
}

// Teal glow on hover (was oklch(var(--accent)/x), where accent meant teal).
const SIGN_IN_GLOW =
  "hover:shadow-[0_0_0_1px_color-mix(in_oklab,var(--color-brand-teal)_70%,transparent),0_8px_24px_-8px_color-mix(in_oklab,var(--color-brand-teal)_55%,transparent)]";

export function Navbar({
  signInUrl = siteConfig.signInUrl,
}: {
  signInUrl?: string;
}) {
  const t = useTranslations("nav");
  const common = useTranslations("common");
  const locale = useLocale();
  const links = NAV_LINKS.map((link) => ({ id: link.id, label: t(link.key) }));
  const isDesktop = useIsDesktop();
  const { activeId, scrolled } = useScrollSpy(NAV_IDS);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const firstMobileLinkRef = useRef<HTMLAnchorElement>(null);
  const wasOpen = useRef(false);
  const [indicator, setIndicator] = useState({
    start: 0,
    width: 0,
    visible: false,
  });

  const indicatorTarget = hoveredId ?? activeId;

  // Position the gliding teal rule under the hovered or active link.
  // Measured from the inline start edge so it also works in RTL.
  const measure = useCallback(() => {
    const el = indicatorTarget ? itemRefs.current[indicatorTarget] : null;
    const list = listRef.current;
    if (!el || !list) {
      setIndicator((prev) => ({ ...prev, visible: false }));
      return;
    }
    const elRect = el.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    const rtl = getComputedStyle(list).direction === "rtl";
    setIndicator({
      start: rtl ? listRect.right - elRect.right : elRect.left - listRect.left,
      width: elRect.width,
      visible: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-measure when the locale changes text widths
  }, [indicatorTarget, locale]);

  useLayoutEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, isDesktop]);

  // Close the mobile panel when the viewport grows to desktop
  // (state adjusted during render when isDesktop changes, not in an effect).
  const [prevIsDesktop, setPrevIsDesktop] = useState(isDesktop);
  if (prevIsDesktop !== isDesktop) {
    setPrevIsDesktop(isDesktop);
    if (isDesktop) setMobileOpen(false);
  }

  // Close the mobile panel on Escape.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  // Focus management: into the panel when it opens, back to the menu button
  // when it closes.
  useEffect(() => {
    if (mobileOpen) {
      firstMobileLinkRef.current?.focus();
    } else if (wasOpen.current) {
      menuButtonRef.current?.focus({ preventScroll: true });
    }
    wasOpen.current = mobileOpen;
  }, [mobileOpen]);

  return (
    <header
      data-ocid="nav.header"
      className={cn(
        "transition-smooth fixed inset-x-0 top-0 z-50",
        scrolled || mobileOpen
          ? "bg-primary/95 shadow-subtle border-b border-white/10 backdrop-blur-md"
          : "border-b border-transparent bg-transparent",
      )}
    >
      <div
        className={cn(
          "mx-auto flex w-full max-w-[1200px] items-center justify-between px-6 transition-all duration-300 lg:px-8",
          scrolled ? "h-16" : "h-20",
        )}
      >
        <a
          href="#top"
          data-ocid="nav.wordmark_link"
          aria-label={common("homeLink")}
          className="animate-nav-reveal transition-smooth focus-visible:ring-brand-teal rounded-md hover:opacity-90 focus-visible:ring-2 focus-visible:outline-none"
          style={{ animationDelay: "0ms" }}
        >
          {/* Original logo PNG (234x132), never redrawn. */}
          <Image
            src="/brand/tibyan-logo-white.png"
            alt={common("brand")}
            width={234}
            height={132}
            loading="eager"
            className={cn(
              "w-auto transition-all duration-300",
              scrolled ? "h-10" : "h-12",
            )}
          />
        </a>

        {/* Desktop links */}
        {isDesktop ? (
          <nav aria-label={t("primary")}>
            <ul
              ref={listRef}
              className="relative flex items-center gap-1"
              onMouseLeave={() => setHoveredId(null)}
            >
              {links.map((link, index) => (
                <li key={link.id}>
                  <a
                    ref={(el) => {
                      itemRefs.current[link.id] = el;
                    }}
                    href={`#${link.id}`}
                    data-ocid={`nav.link.${index + 1}`}
                    aria-current={activeId === link.id ? "true" : undefined}
                    onMouseEnter={() => setHoveredId(link.id)}
                    onFocus={() => setHoveredId(link.id)}
                    onBlur={() => setHoveredId(null)}
                    className={cn(
                      "animate-nav-reveal transition-smooth focus-visible:ring-brand-teal relative block rounded-md px-4 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none",
                      activeId === link.id
                        ? "text-primary-foreground"
                        : "text-primary-foreground/70 hover:text-primary-foreground",
                    )}
                    style={{ animationDelay: `${120 + index * 60}ms` }}
                  >
                    {link.label}
                  </a>
                </li>
              ))}
              <span
                aria-hidden="true"
                className={cn(
                  "bg-brand-teal pointer-events-none absolute -bottom-0.5 h-[2px] rounded-full transition-all duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
                  indicator.visible ? "opacity-100" : "opacity-0",
                )}
                style={{
                  insetInlineStart: `${indicator.start}px`,
                  width: `${indicator.width}px`,
                }}
              />
            </ul>
          </nav>
        ) : null}

        <div className="flex items-center gap-2">
          {isDesktop && (
            <LanguageSwitcher
              className="animate-nav-reveal"
              style={{ animationDelay: "380ms" }}
            />
          )}
          {isDesktop ? (
            <Link
              href={signInUrl}
              data-ocid="nav.signin_button"
              className={cn(
                "animate-nav-reveal group bg-primary text-primary-foreground transition-smooth focus-visible:ring-brand-teal relative inline-flex items-center justify-center rounded-full px-5 py-2.5 text-sm font-medium ring-1 ring-white/15 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:outline-none active:translate-y-px",
                SIGN_IN_GLOW,
              )}
              style={{ animationDelay: "420ms" }}
            >
              {common("signIn")}
            </Link>
          ) : (
            <button
              ref={menuButtonRef}
              type="button"
              data-ocid="nav.menu_toggle"
              aria-label={mobileOpen ? t("closeMenu") : t("openMenu")}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-panel"
              onClick={() => setMobileOpen((open) => !open)}
              className="text-primary-foreground transition-smooth focus-visible:ring-brand-teal focus-visible:ring-offset-primary inline-flex size-11 items-center justify-center rounded-full ring-1 ring-white/15 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              {mobileOpen ? (
                <X className="size-5" aria-hidden="true" />
              ) : (
                <Menu className="size-5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Mobile panel */}
      {!isDesktop ? (
        <div
          id="mobile-nav-panel"
          data-ocid="nav.sheet"
          className={cn(
            "bg-primary overflow-hidden border-b border-white/10",
            mobileOpen ? "animate-panel-drop block" : "hidden",
          )}
        >
          <nav aria-label={t("mobile")} className="px-6 pt-2 pb-6">
            <ul className="flex flex-col">
              {links.map((link, index) => (
                <li key={link.id}>
                  <a
                    ref={index === 0 ? firstMobileLinkRef : undefined}
                    href={`#${link.id}`}
                    data-ocid={`nav.mobile_link.${index + 1}`}
                    aria-current={activeId === link.id ? "true" : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "animate-nav-reveal transition-smooth focus-visible:ring-brand-teal flex items-center justify-between rounded-sm border-b border-white/10 py-3.5 text-base font-medium focus-visible:ring-2 focus-visible:outline-none",
                      activeId === link.id
                        ? "text-primary-foreground"
                        : "text-primary-foreground/75 hover:text-primary-foreground",
                    )}
                    style={{ animationDelay: `${index * 60}ms` }}
                  >
                    {link.label}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "bg-brand-teal size-1.5 rounded-full transition-opacity",
                        activeId === link.id ? "opacity-100" : "opacity-0",
                      )}
                    />
                  </a>
                </li>
              ))}
            </ul>
            <Link
              href={signInUrl}
              data-ocid="nav.mobile_signin_button"
              onClick={() => setMobileOpen(false)}
              className="animate-nav-reveal bg-primary text-primary-foreground transition-smooth hover:ring-brand-teal/70 focus-visible:ring-brand-teal mt-5 flex w-full items-center justify-center rounded-full px-5 py-3 text-sm font-medium ring-1 ring-white/20 focus-visible:ring-2 focus-visible:outline-none active:translate-y-px"
              style={{ animationDelay: `${links.length * 60}ms` }}
            >
              {common("signIn")}
            </Link>
            <LanguageSwitcher
              onSwitch={() => setMobileOpen(false)}
              className="animate-nav-reveal mt-3 w-full justify-center"
              style={{ animationDelay: `${(links.length + 1) * 60}ms` }}
            />
          </nav>
        </div>
      ) : null}
    </header>
  );
}
