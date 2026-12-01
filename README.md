# TIBYAN

AI regulatory assessment for bank requests (outsourcing, new products).

- **Bank employee:** submits requests, tracks their status and fixes what the AI flags.
- **Compliance officer:** reviews the AI findings and decides.

The AI is advisory only, and every finding cites its regulation.

**Status:** in English and Arabic:

- Done: the landing page, the auth flow and the employee portal (new outsourcing request, My requests).
- Placeholder: the compliance officer workspace.
- Not built yet: the AI review.

Auth and requests run on mocks; see [docs/backend.md](docs/backend.md) to connect the real API.

Test accounts (mock): `employee@examplebank.sa` / `Employee#2026`, `officer@examplebank.sa` / `Officer#2026`. Pick the matching role on the sign-in page.

## Stack

Next.js 16 (App Router), TypeScript, Tailwind CSS v4, shadcn/ui, next-intl, react-hook-form + zod.

## Setup

### 1. Fonts (required)

TIBYAN uses the **Thmanyah** fonts: Sans for the interface, Serif Text for Arabic headlines. The files are licensed and **not in this repository**, so every developer downloads their own copy:

1. Download the Thmanyah font family from https://thmanyah.com
2. Copy these 10 woff2 files into `app/fonts/thmanyah/`:
   - `thmanyahsans-Light.woff2`, `-Regular`, `-Medium`, `-Bold`, `-Black`
   - `thmanyahseriftext-Light.woff2`, `-Regular`, `-Medium`, `-Bold`, `-Black`

License rules:

- Never commit, share or upload the font files. `app/fonts/thmanyah/` is git-ignored; keep it that way.
- Don't put them in `public/` or any other service.
- Don't modify, convert or rename them.

`npm run dev` and `npm run build` stop with instructions if any file is missing.

### 2. Run

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. It goes to `/en`, or to `/ar` if you chose Arabic before.

### Scripts

| Command             | What it does                   |
| ------------------- | ------------------------------ |
| `npm run dev`       | Start the dev server           |
| `npm run build`     | Production build               |
| `npm run lint`      | ESLint                         |
| `npm run typecheck` | TypeScript check               |
| `npm run format`    | Format all files with Prettier |

## Project structure

```
app/
  [locale]/              Every page lives under /en or /ar
    page.tsx             Landing page
    (auth)/              Sign in, request access, status, forgot password
    employee/            Employee portal (signed-in employees only)
    officer/             Compliance officer placeholder (signed-in officers only)
    brand/               Internal page showing all brand elements
  globals.css            Design tokens and global styles
components/
  landing/               Landing page sections and navbar
  auth/                  Auth forms and the shared auth layout
  portal/                Employee portal frame (sidebar, top bar, sign out)
  requests/              Request form, file drop zones, confirmation, My requests table
  brand/                 Logos, icons, illustrations, StatusBadge
  typography/            Arabic display headings (kashida, swash, marks)
  ui/                    Base components (shadcn/ui, Launch UI)
config/                  Site, auth, request and typography settings
hooks/                   Scroll spy, reduced motion
i18n/  proxy.ts          Language routing; proxy.ts also sends signed-out users to /signin
lib/
  auth/                  Auth API used by the UI: server-side sessions, mock accounts
  requests/              Request form rules (shared), server actions, mock store
  fonts.ts  format.ts    Fonts, number and date formatting
messages/                en.json, ar.json, Arabic review list
docs/backend.md          Backend handoff
scripts/check-fonts.mjs  Font check before dev and build
```

## Conventions

- **Text:** all interface text lives in `messages/en.json` and `messages/ar.json`. Never hardcode text in components. `messages/ar.review.md` lists the Arabic strings that need a native review.
- **Right to left:** use logical classes (`ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-`, `text-start`), never `left`/`right`, so Arabic mirrors correctly.
- **Colors:** use the tokens in `app/globals.css`. Teal is an accent only; never use it for text on white.
- **Statuses:** always use `<StatusBadge>`.
- **Access:** check the session on the server with `requireRole()` (`lib/auth/session.ts`) in every protected layout, page and server action. `proxy.ts` is only a quick first check.
- **Numbers and dates:** use `lib/format.ts` (Western digits in both languages).

## Credits

Built on [Launch UI](https://github.com/launch-ui/launch-ui) by Mikołaj Dobrucki (MIT, see `LICENSE.md`).
