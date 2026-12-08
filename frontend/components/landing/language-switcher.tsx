"use client";

import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";

import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/** Switches language on the same page. next-intl remembers the choice in a cookie. */
export function LanguageSwitcher({
  className,
  onSwitch,
  style,
}: {
  className?: string;
  onSwitch?: () => void;
  style?: React.CSSProperties;
}) {
  const t = useTranslations("common.language");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const next =
    routing.locales.find((l) => l !== locale) ?? routing.defaultLocale;

  return (
    <button
      type="button"
      onClick={() => {
        onSwitch?.();
        startTransition(() => {
          // Keep the same page and section.
          router.replace(`${pathname}${window.location.hash}`, {
            locale: next,
            scroll: false,
          });
        });
      }}
      disabled={pending}
      aria-label={t("switchLabel")}
      className={cn(
        "transition-smooth focus-visible:ring-brand-teal inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-white/80 hover:text-white focus-visible:ring-2 focus-visible:outline-none disabled:opacity-60",
        className,
      )}
      style={style}
    >
      <Languages className="size-4" aria-hidden />
      <span lang={t("switchToLang")}>{t("switchTo")}</span>
    </button>
  );
}
