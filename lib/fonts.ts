import localFont from "next/font/local";

// Thmanyah fonts. The files are licensed and git-ignored: never commit,
// share, convert or rename them, or put them in public/. See README.

/** Sans: the whole interface, in both languages. */
export const thmanyah = localFont({
  src: [
    {
      path: "../app/fonts/thmanyah/thmanyahsans-Light.woff2",
      weight: "300",
      style: "normal",
    },
    {
      path: "../app/fonts/thmanyah/thmanyahsans-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../app/fonts/thmanyah/thmanyahsans-Medium.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../app/fonts/thmanyah/thmanyahsans-Bold.woff2",
      weight: "700",
      style: "normal",
    },
    {
      path: "../app/fonts/thmanyah/thmanyahsans-Black.woff2",
      weight: "900",
      style: "normal",
    },
  ],
  display: "swap",
  variable: "--font-thmanyah",
  fallback: ["system-ui", "sans-serif"],
});

/** Serif Text: Arabic headlines and longer Arabic reading text only. */
export const thmanyahSerif = localFont({
  src: [
    {
      path: "../app/fonts/thmanyah/thmanyahseriftext-Light.woff2",
      weight: "300",
      style: "normal",
    },
    {
      path: "../app/fonts/thmanyah/thmanyahseriftext-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../app/fonts/thmanyah/thmanyahseriftext-Medium.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../app/fonts/thmanyah/thmanyahseriftext-Bold.woff2",
      weight: "700",
      style: "normal",
    },
    {
      path: "../app/fonts/thmanyah/thmanyahseriftext-Black.woff2",
      weight: "900",
      style: "normal",
    },
  ],
  display: "swap",
  variable: "--font-thmanyah-serif",
  fallback: ["serif"],
});
