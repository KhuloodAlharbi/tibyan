"use client";

import type { SessionUser } from "@backend/auth";
import { FilePlus2, ListChecks, Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { LogoNavy } from "@/components/brand/elements";
import { LanguageSwitcher } from "@/components/landing/language-switcher";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { SignOutButton } from "./sign-out-button";

const NAV = [
  { href: "/employee/requests/new", key: "newRequest", Icon: FilePlus2 },
  { href: "/employee/requests", key: "myRequests", Icon: ListChecks },
] as const;

/** Employee portal frame: white sidebar, white top bar, gray page. */
export function PortalShell({
  user,
  children,
}: {
  user: Pick<SessionUser, "fullName" | "role">;
  children: React.ReactNode;
}) {
  const t = useTranslations("portal");
  const nav = useTranslations("nav");
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const current = NAV.find((item) => item.href === pathname);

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

  const sidebar = (
    <div className="flex h-full flex-col gap-6 p-4">
      <div className="flex flex-col items-start gap-3 px-2 pt-2">
        <Link
          href="/"
          aria-label={t("homeLink")}
          className="focus-visible:ring-ring/40 rounded-md outline-none focus-visible:ring-[3px]"
        >
          <LogoNavy className="h-auto w-28" alt={t("brand")} />
        </Link>
        <span className="bg-secondary text-primary rounded-full px-3 py-1 text-xs font-semibold tracking-wide uppercase">
          {t("employeePortal")}
        </span>
      </div>

      <nav aria-label={t("navLabel")} className="flex-1">
        <ul className="flex flex-col gap-1">
          {NAV.map(({ href, key, Icon }) => {
            const active = href === pathname;
            return (
              <li key={href}>
                <Link
                  href={href}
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

      <div className="border-border flex items-center gap-3 border-t px-2 pt-4">
        <span
          aria-hidden
          className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
        >
          {initials(user.fullName)}
        </span>
        <div className="flex min-w-0 flex-col items-start">
          <span className="truncate text-sm font-semibold">
            {user.fullName}
          </span>
          <span className="text-muted-foreground text-xs">
            {t(`roles.${user.role}`)}
          </span>
          <SignOutButton className="text-muted-foreground hover:text-foreground mt-1 text-xs underline-offset-4 hover:underline [&_svg]:size-3.5" />
        </div>
      </div>
    </div>
  );

  return (
    <div className="bg-muted min-h-svh lg:flex">
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
      >
        {t("skipToContent")}
      </a>

      <aside className="border-border bg-sidebar sticky top-0 hidden h-svh w-64 shrink-0 border-e lg:block">
        {sidebar}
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
            {sidebar}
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
          <p className="text-muted-foreground truncate text-sm font-medium">
            {t("employeePortal")}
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
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}
