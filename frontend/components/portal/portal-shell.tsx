"use client";

import {
  ArrowLeftRight,
  BookUp,
  ChartColumn,
  FilePlus2,
  ListChecks,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  TextSearch,
  UserRound,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { CheckPattern, Wordmark } from "@/components/brand/elements";
import { LanguageSwitcher } from "@/components/landing/language-switcher";
import type { Role } from "@/config/roles";
import { siteConfig } from "@/config/site";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const NAV = {
  employee: [
    { href: "/employee/requests/new", key: "newRequest", Icon: FilePlus2 },
    { href: "/employee/requests", key: "myRequests", Icon: ListChecks },
  ],
  officer: [
    { href: "/officer/dashboard", key: "dashboard", Icon: ChartColumn },
    { href: "/officer/requests", key: "requests", Icon: ListChecks },
    { href: "/officer/assistant", key: "assistant", Icon: TextSearch },
    { href: "/officer/regulations", key: "regulations", Icon: BookUp },
  ],
} as const;

const PORTAL_NAME = {
  employee: "employeePortal",
  officer: "officerPortal",
} as const;

const ROLE_ICON = { employee: UserRound, officer: ShieldCheck } as const;

const SIDEBAR_KEY = "tibyan-sidebar";
function onSidebarChange(change: () => void) {
  window.addEventListener(SIDEBAR_KEY, change);
  window.addEventListener("storage", change);
  return () => {
    window.removeEventListener(SIDEBAR_KEY, change);
    window.removeEventListener("storage", change);
  };
}

function onScroll(change: () => void) {
  window.addEventListener("scroll", change, { passive: true });
  return () => window.removeEventListener("scroll", change);
}

/** Portal frame for both roles: teal sidebar, see-through top bar, gray page. */
export function PortalShell({
  role,
  waiting,
  children,
}: {
  role: Role;
  /** Number of requests waiting, shown beside "Requests" */
  waiting?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useTranslations("portal");
  const nav = useTranslations("nav");
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  // Large screens: the sidebar can shrink to icons. The choice is remembered.
  const sidebarOpen = useSyncExternalStore(
    onSidebarChange,
    () => localStorage.getItem(SIDEBAR_KEY) !== "closed",
    () => true,
  );
  // No movement when the page opens, only when the button is pressed.
  const [toggled, setToggled] = useState(false);
  const scrolled = useSyncExternalStore(
    onScroll,
    () => window.scrollY > 8,
    () => false,
  );
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const items = NAV[role];
  const RoleIcon = ROLE_ICON[role];
  // A request's detail page (/employee/requests/REQ-011) is under its list.
  const isActive = (href: string) =>
    href === pathname ||
    (href.endsWith("/requests") &&
      /^\/REQ-\d+$/.test(pathname.replace(href, "")));
  const current = items.find((item) => isActive(item.href));

  // Close the mobile menu on navigation.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    drawerRef.current?.querySelector<HTMLElement>("a,button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const active = items.findIndex((item) => isActive(item.href));

  /** `rail`: icons only, with each name shown on hover or focus. */
  const sidebar = (rail: boolean) => {
    const label = rail
      ? "bg-foreground text-background pointer-events-none absolute start-full z-50 ms-3 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      : "truncate";
    return (
      <div className="relative flex h-full flex-col">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {/* The opposite of the page headers: light edges, dark middle */}
          <div className="absolute inset-0 bg-[radial-gradient(90%_58%_at_50%_48%,color-mix(in_oklab,var(--tb-navy)_82%,var(--tb-teal))_10%,color-mix(in_oklab,var(--tb-navy)_42%,var(--tb-teal))_115%)]" />
          <CheckPattern
            tone="navy"
            background
            className="absolute inset-0 h-full w-full"
          />
        </div>

        <div
          className={cn(
            "relative flex h-28 shrink-0 items-center",
            rail ? "justify-center" : "px-6",
          )}
        >
          <Link
            href="/"
            aria-label={t("homeLink")}
            className="focus-visible:ring-ring/60 rounded-md outline-none focus-visible:ring-[3px]"
          >
            <Wordmark
              tone="navy"
              className={rail ? "h-auto w-13" : "h-16 w-auto"}
              label={null}
            />
          </Link>
        </div>

        <nav aria-label={t("navLabel")} className="relative flex-1 px-3">
          <ul className="relative flex flex-col gap-1">
            {/* Slides to the page that is open */}
            <li
              aria-hidden
              className={cn(
                "absolute inset-x-0 top-0 h-11 rounded-lg bg-(--tb-navy)/75 transition-[translate,opacity] duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)]",
                active < 0 && "opacity-0",
              )}
              style={{ translate: `0 ${Math.max(0, active) * 3}rem` }}
            >
              <span className="bg-brand absolute inset-y-2.5 start-0 w-1 rounded-full" />
            </li>
            {items.map(({ href, key, Icon }, i) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={i === active ? "page" : undefined}
                  className={cn(
                    "group focus-visible:ring-ring/60 relative flex h-11 items-center gap-3 rounded-lg text-sm transition-colors outline-none focus-visible:ring-[3px]",
                    rail ? "justify-center" : "px-4",
                    i === active
                      ? "text-foreground font-semibold"
                      : "text-foreground font-medium hover:bg-white/10",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-5 shrink-0 transition-[color,scale] duration-300 group-hover:scale-110",
                      i === active && "text-brand",
                    )}
                    aria-hidden
                  />
                  <span className={label}>{t(`nav.${key}`)}</span>
                  {key === "requests" && waiting && (
                    <span
                      className={cn(
                        "bg-brand text-brand-foreground flex items-center justify-center rounded-full font-semibold tabular-nums empty:hidden",
                        rail
                          ? "absolute end-1 top-0.5 h-4 min-w-4 px-1 text-[10px]"
                          : "ms-auto h-5 min-w-5 px-1.5 text-xs",
                      )}
                    >
                      {waiting}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="relative p-3">
          <Link
            href={siteConfig.getStartedUrl}
            className={cn(
              "group border-border focus-visible:ring-ring/60 relative flex items-center gap-3 rounded-xl border bg-(--tb-navy)/50 transition-colors outline-none hover:bg-(--tb-navy)/75 focus-visible:ring-[3px]",
              rail ? "h-12 justify-center" : "p-3",
            )}
          >
            <span className="bg-brand/15 text-brand flex size-9 shrink-0 items-center justify-center rounded-full">
              <RoleIcon className="size-5" aria-hidden />
            </span>
            {rail ? (
              <span className={label}>{t("changeRole")}</span>
            ) : (
              <>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold">
                    {t(`roles.${role}`)}
                  </span>
                  <span className="text-foreground/85 group-hover:text-foreground text-xs transition-colors">
                    {t("changeRole")}
                  </span>
                </span>
                <ArrowLeftRight
                  className="text-foreground/80 group-hover:text-brand ms-auto size-4 shrink-0 transition-colors"
                  aria-hidden
                />
              </>
            )}
          </Link>
        </div>
      </div>
    );
  };

  return (
    <div className="portal bg-background min-h-svh lg:flex">
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
      >
        {t("skipToContent")}
      </a>

      <aside
        id="portal-sidebar"
        className={cn(
          // Above the page, so the names in the narrow sidebar are not covered
          "section-navy border-border sticky top-0 z-40 hidden h-svh shrink-0 border-e lg:block",
          sidebarOpen ? "w-64" : "w-18",
          toggled &&
            "transition-[width] duration-300 ease-[cubic-bezier(0.2,0.7,0.2,1)]",
        )}
      >
        {sidebar(!sidebarOpen)}
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="bg-primary/40 absolute inset-0"
            aria-hidden
            onClick={() => setMenuOpen(false)}
          />
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={t("navLabel")}
            className="section-navy animate-in slide-in-from-left rtl:slide-in-from-right absolute inset-y-0 start-0 w-72 max-w-[85vw] shadow-xl"
          >
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                menuButtonRef.current?.focus();
              }}
              aria-label={nav("closeMenu")}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 absolute end-3 top-3 z-10 rounded-md p-2 outline-none focus-visible:ring-[3px]"
            >
              <X className="size-5" aria-hidden />
            </button>
            {sidebar(false)}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={cn(
            // See-through at the top; a soft blur once the page moves under it
            "portal-bar sticky top-0 z-30 flex h-16 items-center gap-3 border-b px-4 transition-colors duration-300 sm:px-8",
            scrolled
              ? "border-border bg-(--background)/85! backdrop-blur-md"
              : "border-transparent bg-transparent!",
          )}
        >
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label={nav("openMenu")}
            aria-expanded={menuOpen}
            className="text-foreground hover:bg-accent focus-visible:ring-ring/40 -ms-2 rounded-md p-2 outline-none focus-visible:ring-[3px] lg:hidden"
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => {
              setToggled(true);
              localStorage.setItem(
                SIDEBAR_KEY,
                sidebarOpen ? "closed" : "open",
              );
              window.dispatchEvent(new Event(SIDEBAR_KEY));
            }}
            aria-label={t(sidebarOpen ? "hideSidebar" : "showSidebar")}
            title={t(sidebarOpen ? "hideSidebar" : "showSidebar")}
            aria-controls="portal-sidebar"
            aria-expanded={sidebarOpen}
            className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring/40 -ms-2 hidden rounded-md p-2 outline-none focus-visible:ring-[3px] lg:inline-flex"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="size-5 rtl:-scale-x-100" aria-hidden />
            ) : (
              <PanelLeftOpen className="size-5 rtl:-scale-x-100" aria-hidden />
            )}
          </button>
          <p className="text-muted-foreground truncate text-sm font-medium">
            {t(PORTAL_NAME[role])}
            {current && (
              <>
                <span aria-hidden className="mx-2">
                  /
                </span>
                <span className="text-foreground">
                  {t(`nav.${current.key}`)}
                </span>
              </>
            )}
          </p>
          <LanguageSwitcher className="text-muted-foreground hover:bg-accent hover:text-foreground ms-auto" />
        </header>

        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}
