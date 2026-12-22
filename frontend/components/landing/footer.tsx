import { ArrowUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { LanguageSwitcher } from "@/components/landing/language-switcher";
import { Scene } from "@/components/landing/scene";
import { siteConfig } from "@/config/site";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const LINK =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring/60 w-fit rounded-sm py-1 text-base transition-colors outline-none focus-visible:ring-[3px]";

/** Sits on the same navy as the contact section above it. */
export function Footer({ className }: { className?: string }) {
  const t = useTranslations("footer");
  const nav = useTranslations("nav");
  const common = useTranslations("common");
  const locale = useLocale();
  const year = formatNumber(locale, new Date().getFullYear(), {
    useGrouping: false,
  });
  const links = [
    { text: nav("howItWorks"), href: "#how-it-works" },
    { text: nav("features"), href: "#features" },
    { text: nav("about"), href: "#about" },
    { text: nav("contact"), href: "#contact" },
  ];
  // TODO: add Privacy Policy / Terms once the pages exist

  return (
    <footer className={cn("relative px-4", className)}>
      <div className="relative z-10 mx-auto flex max-w-6xl flex-col gap-4 border-t border-white/10 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          <nav
            aria-label={t("links")}
            className="flex flex-wrap items-center gap-x-6 gap-y-1"
          >
            {links.map((link) => (
              <a key={link.href} href={link.href} className={LINK}>
                {link.text}
              </a>
            ))}
            <Link
              href={siteConfig.getStartedUrl}
              className={cn(LINK, "text-brand font-semibold")}
            >
              {common("getStarted")}
            </Link>
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <a
              href="#top"
              className="text-muted-foreground hover:border-brand hover:text-foreground focus-visible:ring-ring/60 group flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px]"
            >
              {t("top")}
              <ArrowUp
                aria-hidden
                className="size-4 transition-transform duration-300 group-hover:-translate-y-0.5"
              />
            </a>
          </div>
        </div>
        <div className="text-muted-foreground flex flex-wrap justify-between gap-x-8 gap-y-1 text-sm">
          <p>{t("tagline")}</p>
          <p>{t("copyright", { year })}</p>
        </div>
      </div>
      {/* The name, behind the text, large and faint; its check draws itself */}
      <Scene className="pointer-events-none mx-auto -mt-12 max-w-2xl pb-4 sm:-mt-28">
        <svg
          aria-hidden
          viewBox="-3 11 237 100"
          className="block w-full font-sans text-white"
        >
          <text
            data-f="rise"
            x="231"
            y="88"
            direction="rtl"
            textAnchor="start"
            fontSize="100"
            fontWeight="700"
            fill="currentColor"
            fillOpacity="0.07"
          >
            تِبيّــاں
          </text>
          <path
            data-f="check"
            style={{ "--d": "0.6s" } as React.CSSProperties}
            d="m15 34 10 10 19-21"
            pathLength={1}
            fill="none"
            stroke="currentColor"
            strokeWidth="9"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity="0.3"
            className="text-brand-teal"
          />
        </svg>
      </Scene>
    </footer>
  );
}
