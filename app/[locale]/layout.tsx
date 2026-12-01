import "@/app/globals.css";

import { DirectionProvider } from "@radix-ui/react-direction";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { siteConfig } from "@/config/site";
import { dirOf, routing } from "@/i18n/routing";
import { thmanyah, thmanyahSerif } from "@/lib/fonts";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({
  params,
}: Omit<Props, "children">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    title: { default: t("title"), template: `%s - ${t("title")}` },
    description: t("description"),
    metadataBase: new URL(siteConfig.url),
    openGraph: {
      type: "website",
      locale: locale === "ar" ? "ar_SA" : "en_US",
      title: t("title"),
      description: t("description"),
      siteName: t("title"),
    },
    alternates: {
      languages: Object.fromEntries(routing.locales.map((l) => [l, `/${l}`])),
    },
    icons: {
      icon: { url: "/brand/favicon.png", type: "image/png", sizes: "32x32" },
    },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html
      lang={locale}
      dir={dirOf(locale)}
      style={{ colorScheme: "light" }}
      className={`${thmanyah.variable} ${thmanyahSerif.variable}`}
    >
      <body className="bg-background font-sans antialiased">
        {/* Radix menus and selects render in a portal; tell them the direction. */}
        <DirectionProvider dir={dirOf(locale)}>
          <NextIntlClientProvider>{children}</NextIntlClientProvider>
        </DirectionProvider>
      </body>
    </html>
  );
}
