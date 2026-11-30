# TIBYAN

AI regulatory assessment for bank requests (outsourcing, new products).

- **Bank employee:** submits requests, tracks their status and fixes what the AI flags.
- **Compliance officer:** reviews the AI findings and decides.

The AI is advisory only, and every finding cites its regulation.

## Stack

Next.js (App Router), TypeScript, Tailwind CSS v4, shadcn/ui, next-intl (English and Arabic).

## Before you run it: install the fonts

TIBYAN uses the **Thmanyah** typefaces (Sans for the interface, Serif Text for Arabic headlines and reading text). The font files are licensed and are **not in this repository**. Every developer downloads their own copy:

1. Download the Thmanyah font family from the official website: https://thmanyah.com
2. From the download, copy these 10 woff2 files into `app/fonts/thmanyah/` (create the folder):
   - `thmanyahsans-Light.woff2`, `-Regular`, `-Medium`, `-Bold`, `-Black`
   - `thmanyahseriftext-Light.woff2`, `-Regular`, `-Medium`, `-Bold`, `-Black`

Rules (from the license):

- **Never commit, share, upload or send the font files.** `app/fonts/thmanyah/` is in `.gitignore`; keep it that way.
- Don't put them in `public/`, a CDN, npm, or any other tool or service.
- Don't modify, convert, subset or rename them.

`npm run dev` and `npm run build` check for the files first and stop with instructions if any are missing. Run the check on its own with `npm run check-fonts`.

## Run locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000. It redirects to `/en` (or `/ar` if you chose Arabic before).

## Languages

- Every page exists at `/en/...` and `/ar/...`. Arabic pages render right-to-left.
- All interface text lives in `messages/en.json` and `messages/ar.json`. Don't hardcode text in components.
- `messages/ar.review.md` lists every Arabic string, with the ones that need a native reviewer marked `// review`.
- Layout uses logical properties (`ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-`, `text-start`) so it mirrors in Arabic. Don't use `left`/`right` classes.
- Numbers and dates go through `lib/format.ts` (Western digits in both languages).

## Project layout

- `app/[locale]/`: all pages (landing, auth, `/brand` test page)
- `app/globals.css`: TIBYAN design tokens (light theme, navy / teal / slate)
- `components/sections/`: landing page sections
- `components/auth/`: sign in, request access, status, forgot password
- `components/brand/`: brand elements and the status badge
- `i18n/`, `proxy.ts`: locale routing
- `lib/auth.ts`: mock auth service (replace with the real API)
- `config/`: site and auth settings

## Credits

The landing page is built on [Launch UI](https://github.com/launch-ui/launch-ui) by Mikołaj Dobrucki (MIT license, see `LICENSE.md`).
