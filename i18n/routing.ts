import { defineRouting } from "next-intl/routing";

export const locales = ["en", "ar"] as const;
export type Locale = (typeof locales)[number];

export const routing = defineRouting({
  locales,
  defaultLocale: "en",
  // Every page lives under /en/... or /ar/...
  localePrefix: "always",
  // Remember the user's choice for a year.
  localeCookie: {
    name: "NEXT_LOCALE",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  },
});

export const dirOf = (locale: string) => (locale === "ar" ? "rtl" : "ltr");
