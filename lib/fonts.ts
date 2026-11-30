import localFont from "next/font/local";

/**
 * Thmanyah Sans (Arabic + Latin, both digit styles), used for both languages.
 *
 * LICENSE: the files in app/fonts/thmanyah/ are licensed to this project and
 * are git-ignored. Never commit, copy, convert, subset or rename them, and
 * never move them to public/. next/font bundles them with hashed names.
 * Each developer downloads their own copy (see README).
 */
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

/**
 * Thmanyah Serif Text: Arabic headlines (Bold, the default headline weight)
 * and longer Arabic reading text on the landing page (Regular).
 * Exposed to CSS as --font-display (see globals.css). App UI (forms, tables,
 * buttons, badges, navbar, anything under 16px) stays on Thmanyah Sans.
 * Same license rules as above.
 */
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
