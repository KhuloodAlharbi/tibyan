import { useLocale, useTranslations } from "next-intl";

import { LogoNavy } from "@/components/brand/elements";
import {
  Footer as FooterLayout,
  FooterBottom,
  FooterColumn,
  FooterContent,
} from "@/components/ui/footer";
import { siteConfig } from "@/config/site";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export function Footer({ className }: { className?: string }) {
  const t = useTranslations("footer");
  const nav = useTranslations("nav");
  const common = useTranslations("common");
  const locale = useLocale();
  const year = formatNumber(locale, new Date().getFullYear(), {
    useGrouping: false,
  });

  const columns = [
    {
      title: t("product"),
      links: [
        { text: nav("howItWorks"), href: "#how-it-works" },
        { text: nav("features"), href: "#features" },
      ],
    },
    {
      title: t("company"),
      links: [
        { text: nav("about"), href: "#about" },
        { text: nav("contact"), href: "#contact" },
      ],
    },
  ];
  // TODO: add Privacy Policy / Terms once the pages exist

  return (
    <footer className={cn("bg-background w-full px-4", className)}>
      <div className="max-w-container mx-auto">
        <FooterLayout>
          <FooterContent>
            <FooterColumn className="col-span-2 sm:col-span-3 md:col-span-1">
              <Link
                href="/"
                aria-label={common("homeLink")}
                className="-ms-2 w-fit"
              >
                <LogoNavy className="h-16 w-auto" alt={common("brand")} />
              </Link>
              <p className="text-muted-foreground max-w-[240px] text-sm">
                {t("tagline")}
              </p>
            </FooterColumn>
            {columns.map((column) => (
              <FooterColumn key={column.title}>
                <h3 className="text-md pt-1 font-semibold">{column.title}</h3>
                {column.links.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    className="text-muted-foreground hover:text-foreground text-sm"
                  >
                    {link.text}
                  </a>
                ))}
                {column === columns[0] && (
                  <Link
                    href={siteConfig.getStartedUrl}
                    className="text-muted-foreground hover:text-foreground text-sm"
                  >
                    {common("getStarted")}
                  </Link>
                )}
              </FooterColumn>
            ))}
          </FooterContent>
          <FooterBottom>
            <div>{t("copyright", { year })}</div>
          </FooterBottom>
        </FooterLayout>
      </div>
    </footer>
  );
}
