"use client";

import {
  ArrowLeftRight,
  BookUp,
  ChartColumn,
  ChevronLeft,
  FilePlus2,
  ListChecks,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  TextSearch,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { LogoNavy } from "@/components/brand/elements";
import { LanguageSwitcher } from "@/components/landing/language-switcher";
import type { Role } from "@/config/roles";
import { siteConfig } from "@/config/site";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { SidebarSlotContext } from "./sidebar-slot";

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

const ASSISTANT = "/officer/assistant";

const PORTAL_NAME = {
  employee: "employeePortal",
  officer: "officerPortal",
} as const;

/** Portal frame for both roles: white sidebar, white top bar, gray page. */
export function PortalShell({
  role,
  children,
}: {
  role: Role;
  children: React.ReactNode;
}) {
  const t = useTranslations("portal");
  const nav = useTranslations("nav");
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  // Large screens: the sidebar can be hidden to give the page more room.
  const [sidebarOpen, setSidebarOpen] = useState(true);
  // The Ask TIBYAN page swaps the menu for its conversations; "main" brings
  // the menu back (and the page's own list returns by choosing Ask TIBYAN).
  const [sideView, setSideView] = useState<"page" | "main">("page");
  const [desktopSlot, setDesktopSlot] = useState<HTMLElement | null>(null);
  const [drawerSlot, setDrawerSlot] = useState<HTMLElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const items = NAV[role];
  // A request's detail page (/employee/requests/REQ-011) is under My requests.
  const isActive = (href: string) =>
    href === pathname ||
    (href === "/employee/requests" &&
      /^\/employee\/requests\/REQ-\d+$/.test(pathname));
  const current = items.find((item) => isActive(item.href));

  // Close the mobile menu on navigation.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMenuOpen(false);
    setSideView("page");
  }
  const swapped = pathname === ASSISTANT && sideView === "page";
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const slots = useMemo(
    () => ({
      slots: [desktopSlot, drawerSlot].filter((el): el is HTMLElement => !!el),
      closeMenu,
    }),
    [desktopSlot, drawerSlot, closeMenu],
  );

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

  const renderSidebar = (setSlot: (el: HTMLElement | null) => void) => (
    <div className="flex h-full flex-col gap-6 p-4">
      {swapped ? (
        <>
          <button
            type="button"
            onClick={() => setSideView("main")}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 flex items-center gap-1.5 self-start rounded-sm px-2 pt-2 text-sm font-medium outline-none focus-visible:ring-[3px]"
          >
            <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
            {t("mainMenu")}
          </button>
          <div ref={setSlot} className="flex min-h-0 flex-1 flex-col" />
        </>
      ) : (
        <>
          <div className="flex flex-col items-start gap-3 px-2 pt-2">
            <Link
              href="/"
              aria-label={t("homeLink")}
              className="focus-visible:ring-ring/40 rounded-md outline-none focus-visible:ring-[3px]"
            >
              <LogoNavy className="h-auto w-28" alt={t("brand")} />
            </Link>
            <span className="bg-secondary text-primary rounded-full px-3 py-1 text-xs font-semibold tracking-wide uppercase">
              {t(PORTAL_NAME[role])}
            </span>
          </div>

          <nav aria-label={t("navLabel")} className="flex-1">
            <ul className="flex flex-col gap-1">
              {items.map(({ href, key, Icon }) => {
                const active = isActive(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={() => href === ASSISTANT && setSideView("page")}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "focus-visible:ring-ring/40 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px]",
                        active
                          ? "bg-secondary text-primary font-semibold"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      {t(`nav.${key}`)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </>
      )}

      <div className="border-border flex flex-col items-start gap-1 border-t px-2 pt-4">
        <span className="text-sm font-semibold">{t(`roles.${role}`)}</span>
        <Link
          href={siteConfig.getStartedUrl}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 inline-flex items-center gap-1.5 rounded-sm text-xs underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
        >
          <ArrowLeftRight className="size-3.5" aria-hidden />
          {t("changeRole")}
        </Link>
      </div>
    </div>
  );

  return (
    <SidebarSlotContext.Provider value={slots}>
      <div className="bg-muted min-h-svh lg:flex">
        <a
          href="#main"
          className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
        >
          {t("skipToContent")}
        </a>

        <aside
          id="portal-sidebar"
          className={cn(
            "border-border bg-sidebar sticky top-0 hidden h-svh w-64 shrink-0 border-e",
            sidebarOpen && "lg:block",
          )}
        >
          {renderSidebar(setDesktopSlot)}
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
              className="bg-sidebar animate-appear absolute inset-y-0 start-0 w-72 max-w-[85vw] shadow-xl"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  menuButtonRef.current?.focus();
                }}
                aria-label={nav("closeMenu")}
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/40 absolute end-3 top-3 rounded-md p-2 outline-none focus-visible:ring-[3px]"
              >
                <X className="size-5" aria-hidden />
              </button>
              {renderSidebar(setDrawerSlot)}
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="border-border bg-background sticky top-0 z-30 flex h-16 items-center gap-3 border-b px-4 sm:px-8">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={nav("openMenu")}
              aria-expanded={menuOpen}
              className="text-foreground hover:bg-muted focus-visible:ring-ring/40 -ms-2 rounded-md p-2 outline-none focus-visible:ring-[3px] lg:hidden"
            >
              <Menu className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label={t(sidebarOpen ? "hideSidebar" : "showSidebar")}
              title={t(sidebarOpen ? "hideSidebar" : "showSidebar")}
              aria-controls="portal-sidebar"
              aria-expanded={sidebarOpen}
              className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/40 -ms-2 hidden rounded-md p-2 outline-none focus-visible:ring-[3px] lg:inline-flex"
            >
              {sidebarOpen ? (
                <PanelLeftClose
                  className="size-5 rtl:-scale-x-100"
                  aria-hidden
                />
              ) : (
                <PanelLeftOpen
                  className="size-5 rtl:-scale-x-100"
                  aria-hidden
                />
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
            <LanguageSwitcher className="text-muted-foreground hover:bg-muted hover:text-foreground ms-auto" />
          </header>

          <main id="main" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
        </div>
      </div>
    </SidebarSlotContext.Provider>
  );
}
