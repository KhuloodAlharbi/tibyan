# TIBYAN

AI regulatory assessment for bank requests, in English and Arabic.

- **Bank employee:** submits a request with its documents and tracks it.
- **Compliance officer:** reviews the AI findings and decides.

The AI only advises, and every finding cites its regulation.

## Status

| Part                                                   | State                                                    |
| ------------------------------------------------------ | -------------------------------------------------------- |
| Landing page, sign in, request access, forgot password | Done                                                     |
| Employee portal: new request, My requests              | Done                                                     |
| Submitting a request (documents + `request.json`)      | **Real**: written to Azure Storage for the data pipeline |
| Accounts, sessions, My requests list                   | Mock (in server memory)                                  |
| Compliance officer workspace                           | Placeholder                                              |
| AI review                                              | Not built                                                |

Details: [docs/backend.md](docs/backend.md).

## Quick start

1. **Fonts.** Download Thmanyah from https://thmanyah.com and copy these 10 files into `app/fonts/thmanyah/`:
   - `thmanyahsans-Light.woff2`, `-Regular`, `-Medium`, `-Bold`, `-Black`
   - `thmanyahseriftext-Light.woff2`, `-Regular`, `-Medium`, `-Bold`, `-Black`
2. **Azure Storage.** Follow [docs/azure-setup.md](docs/azure-setup.md) once (about 10 minutes).
3. **Run:**
   ```bash
   npm install
   cp .env.example .env.local   # set AZURE_STORAGE_ACCOUNT and AZURE_STORAGE_CONTAINER
   az login
   npm run dev
   ```
4. Open http://localhost:3000 and sign in with a test account.

### Test accounts

| Role to pick       | Email                            | Password                                  |
| ------------------ | -------------------------------- | ----------------------------------------- |
| Bank employee      | `sara.alnouri@example.com`       | `Employee#2026`                           |
| Compliance officer | `officer@examplebank.sa`         | `Officer#2026`                            |
| Compliance officer | `pending.officer@examplebank.sa` | `Pending#2026` (shows "pending approval") |

These accounts live in `lib/auth/mock-accounts.ts`, not in Azure. Request access doesn't create real accounts yet.

### Font license

The font files are licensed and **not in this repository**. Never commit, share or upload them, don't put them in `public/`, and don't modify or rename them. `app/fonts/thmanyah/` is git-ignored. `npm run dev` and `npm run build` stop with instructions if a file is missing.

## Scripts

| Command             | What it does            |
| ------------------- | ----------------------- |
| `npm run dev`       | Dev server on port 3000 |
| `npm run build`     | Production build        |
| `npm run lint`      | ESLint                  |
| `npm run typecheck` | TypeScript check        |
| `npm run format`    | Format with Prettier    |

Run `lint`, `typecheck` and `build` before you push.

## Project structure

```
app/[locale]/            Every page, under /en or /ar
  page.tsx               Landing page
  (auth)/                Sign in, request access, forgot password
  employee/              Employee portal (employees only)
  officer/               Officer placeholder (officers only)
  brand/                 All brand elements on one page
components/              UI, grouped by area (landing, auth, portal, requests, brand, ui)
config/                  Settings: auth, requests and storage paths, site, typography
lib/
  auth/                  Sign in, sessions, mock accounts
  azure/storage.ts       All Azure Storage access (server only)
  requests/              Form rules, submit actions, request.json builder, upload
messages/                en.json, ar.json, ar.review.md (Arabic to review)
docs/                    Backend handoff, Azure setup, request.json contract + schema
proxy.ts                 Language routing; sends signed-out users to /signin
```

## Conventions

- **Text:** only in `messages/en.json` and `messages/ar.json`, never hardcoded. Add new Arabic strings to `messages/ar.review.md`.
- **Right to left:** logical classes only (`ms-`/`me-`, `ps-`/`pe-`, `start-`/`end-`, `text-start`), never `left`/`right`.
- **Colors:** tokens from `app/globals.css`. Teal is an accent, never text on white.
- **Statuses:** always `<StatusBadge>`.
- **Access:** call `requireRole()` or `getSessionUser()` on the server in every protected page and action. `proxy.ts` is only a first check.
- **Numbers and dates:** `lib/format.ts` (Western digits in both languages).
- **Azure:** only through `lib/azure/storage.ts`. Never account keys, connection strings, or logging upload links.
- **The data contract** ([docs/request-json.md](docs/request-json.md)) is agreed with the data team. Change it with them, and bump `schema_version`.

## Credits

Built on [Launch UI](https://github.com/launch-ui/launch-ui) by Mikołaj Dobrucki (MIT, see `LICENSE.md`).
