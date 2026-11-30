# TIBYAN

AI regulatory assessment for bank requests (outsourcing, new products).

- **Bank employee:** submits requests, tracks their status and fixes what the AI flags.
- **Compliance officer:** reviews the AI findings and decides.

The AI is advisory only, and every finding cites its regulation.

## Stack

Next.js (App Router), TypeScript, Tailwind CSS v4, shadcn/ui.

## Run locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Project layout

- `app/globals.css`: TIBYAN design tokens (light theme, navy / teal / slate)
- `app/page.tsx`: landing page
- `components/sections/`: landing page sections
- `components/ui/status-badge.tsx`: the one badge for every request status
- `config/site.ts`: name, navigation, regulations list, contact

## Credits

The landing page is built on [Launch UI](https://github.com/launch-ui/launch-ui) by Mikołaj Dobrucki (MIT license, see `LICENSE.md`).
