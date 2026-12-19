# Backend handoff

What's real, what's mock, and what to replace. The pages don't need to change: replace a mock by keeping its function signature.

## Real and mock

| Part                                    | Today                                                                                                                                                            |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Submitting: documents and the record    | **Real.** Azure Storage: documents in `raw/requests/submitted_documents/{REQ}/`, record `raw/requests/{REQ}.json`. Contract: [request-json.md](request-json.md). |
| Request IDs (`REQ-011`, `REQ-012`, ...) | **Real.** PostgreSQL sequence `request_number_seq`, moved past the highest `REQ-` number in storage.                                                             |
| Drafts and the "My requests" list       | **Real.** PostgreSQL (`request_drafts`, `requests`). Settings: `PG*` in `.env.local`.                                                                            |
| Saved chats                             | **Real.** PostgreSQL (`chat_conversations`, `chat_messages`). No accounts, so everyone sees every chat. Attached documents aren't kept.                          |
| Ask TIBYAN (`/officer/assistant`)       | **Needs the API.** The page and `/api/assistant` are ready; set `ASSISTANT_API_URL`. Contract: [assistant-api.md](assistant-api.md).                             |

## Layout

- `frontend/`: the Next.js app. Run every `npm` command from here.
  - `app/` (routes, `globals.css`, fonts in `app/fonts/thmanyah/`), `components/`, `hooks/`, `styles/`, `messages/` (en/ar text), `i18n/`, `lib/` (UI helpers, browser upload), `config/` (site, roles, typography), `public/`, `proxy.ts` (language routing).
  - `package.json`, `tsconfig.json`, `next.config.mjs`, `eslint.config.mjs` and the other configs.
- `backend/`: server code, built as part of the app. `azure/`, `requests/` (server actions, store, record, schema), `assistant/` (chat API client, saved chats), `config/` (requests).
- `docs/`: these docs and the `request.json` schema.

Imports: inside the app, `@/` is `frontend/`, `@backend/` is `backend/` and `@docs/` is `docs/`.

`backend/` uses the libraries installed in `frontend/node_modules`. `npm install` (and `npm run dev` / `build`) creates the link `backend/node_modules` → `frontend/node_modules` for that (`frontend/scripts/link-backend.mjs`, git-ignored).

## Files

| File                          | What it does                                                                                                    | State |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------- | ----- |
| `backend/azure/storage.ts`    | All Azure Storage access. Refuses any path outside `raw/requests/`. Upload and view links.                      | Real  |
| `backend/db.ts`               | PostgreSQL pool (Entra token, or `PGPASSWORD` if set) and `transaction()`.                                      | Real  |
| `backend/requests/actions.ts` | `startSubmission`, `completeSubmission`, `saveDraftAction` (server actions).                                    | Real  |
| `backend/requests/record.ts`  | `toRequestJson()`, the only place `request.json` is built, and the schema check (ajv).                          | Real  |
| `backend/requests/blobs.ts`   | Stored file names and the real-type check (first bytes).                                                        | Real  |
| `frontend/lib/upload.ts`      | Browser upload of one file, with progress.                                                                      | Real  |
| `backend/requests/schema.ts`  | Form rules, shared by the form and the server.                                                                  | Real  |
| `backend/requests/store.ts`   | `saveDraft`, `listRequests`, `getResumable`, `markSubmitted`, `getSubmitted`, request ID sequence (PostgreSQL). | Real  |
| `backend/config/requests.ts`  | Required documents, file rules, `request_status` values, first request number, storage paths.                   |       |

Server functions return **codes**, never text. The UI turns them into English or Arabic.

## Submitting a request

Files go from the browser straight to storage, never through the Next.js server.

1. **`startSubmission(values, draftId?)`**
   - Validates with `submitSchema()`.
   - Assigns the request ID and the folder `raw/requests/submitted_documents/{request_id}/`.
   - Names each of the 4 required files by its slot: `contract`, `risk_assessment`, `commercial_registration`, `practice_license`, plus `.pdf`, `.png` or `.jpg`.
   - Returns one upload link per file (user delegation SAS: that file only, create + write, HTTPS, 10 minutes). State: `uploading`.
2. **The browser** uploads each file (`PUT`), with progress, Retry and Cancel.
3. **`completeSubmission(requestId)`**
   - Only while `uploading`.
   - Each file must exist, match its declared size (max 10 MB), and really be its type (`%PDF`, PNG signature, JPEG `FF D8 FF`). A bad file is deleted and the form says why.
   - Builds the record (the 7 fields, `request_status: "Pending Review"`), validates it against `docs/schemas/request.v1.schema.json`, saves the request in PostgreSQL and writes `raw/requests/{request_id}.json` **last**, in one transaction: if writing fails, nothing is saved. An invalid record is never written; an existing one is never overwritten.
   - State: `submitted`. Queue the AI review here.

If uploading fails or the user leaves, the record is never written, so the pipeline never sees the request. It shows as "Upload not finished" in My requests, and **Continue** finishes it under the same ID (the files are attached again).

Azure setup: [azure-setup.md](azure-setup.md).

## Viewing a submitted request

`/employee/requests/{request_id}` (linked from the ID and title in My requests, submitted requests only).

- Details come from PostgreSQL (`requests`). The document list comes from the request's folder in storage, `raw/requests/submitted_documents/{request_id}/` (the 4 known names only, in form order).
- Each document shows in the page (PDF in the browser's viewer, image as a picture), one tab at a time, with "Open in new tab".
- The file comes from `GET /api/requests/{request_id}/documents/{slot}`, which redirects to a new user delegation SAS link: that file only, **read only**, HTTPS, 5 minutes, shown inline. A new link on every request; the page never holds one. Originals are never changed.

## The officer's decision

`/officer/requests/{request_id}` shows the same details and documents, with a form to approve, reject or ask for changes.

- `decideAction` (`backend/requests/review-actions.ts`) saves a row in `request_decisions` and the new `requests.request_status` in one transaction. Migration: `005_request_decisions.sql`.
- Asking for changes and rejecting need a note. The employee sees the latest decision and its note on the request.
- `Approved` and `Rejected` are final. A request in `Needs Adjustment` can still be decided.
- The status changes in PostgreSQL only: `raw/requests/{REQ}.json` stays as it was submitted.

## Rules the server must enforce

- **No accounts.** The Get started page (`/get-started`) asks "Bank employee or Compliance officer?" and opens that portal. Nothing is stored, and any page is open to anyone.
- **Requests have no owner.** My requests lists every request, and any draft or unfinished submission can be continued.
- **Validate again on the server:** `submitSchema()`, and each file's real type and size.
- **Azure:** Managed Identity, no keys. Never log upload links.

## Known limits

- An upload link stays valid for its 10 minutes after submitting, so the file could be replaced in that window. A content scan before the AI review should cover it.
- Two app servers could assign the same request ID. The backend must own the sequence.

## Still to build

- The AI review.
- Resubmitting a request after the officer asks for changes. The employee sees the note but can't edit the request yet.
- Starting the pipeline for a new regulation. The officer's Regulations page saves the PDF in `raw/regulations/{sama,pdpl}/` and shows it as ready once `rag.regulation_chunks` has its passages. The app assumes the Databricks pipeline starts by itself when a file arrives; this isn't confirmed.
