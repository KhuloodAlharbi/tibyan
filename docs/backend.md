# Backend handoff

What's real, what's mock, and what to replace. The pages don't need to change: replace a mock by keeping its function signature.

## Real and mock

| Part                                     | Today                                                                                                             |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Submitting: documents and `request.json` | **Real.** Azure Storage, under `raw/requests/submitted_documents/`. Contract: [request-json.md](request-json.md). |
| Request IDs (`REQ-011`, `REQ-012`, ...)  | **Partly real.** The app continues after the highest `REQ-` number in storage. Move to the backend.               |
| Sign-in, sessions, accounts              | Mock. Accounts in code, sessions in server memory.                                                                |
| Drafts and the "My requests" list        | Mock. In server memory, lost on restart. Submitted requests stay in storage.                                      |
| Password reset                           | Mock.                                                                                                             |

## Layout

- `frontend/`: the Next.js app. Run every `npm` command from here.
  - `app/` (routes, `globals.css`, fonts in `app/fonts/thmanyah/`), `components/`, `hooks/`, `styles/`, `messages/` (en/ar text), `i18n/`, `lib/` (UI helpers, browser upload), `config/` (site, typography), `public/`, `proxy.ts` (route guard).
  - `package.json`, `tsconfig.json`, `next.config.mjs`, `eslint.config.mjs` and the other configs.
- `backend/`: server code, built as part of the app. `auth/`, `azure/`, `requests/` (server actions, store, record, schema), `config/` (auth, requests).
- `docs/`: these docs and the `request.json` schema.

Imports: inside the app, `@/` is `frontend/`, `@backend/` is `backend/` and `@docs/` is `docs/`.

`backend/` uses the libraries installed in `frontend/node_modules`. `npm install` (and `npm run dev` / `build`) creates the link `backend/node_modules` → `frontend/node_modules` for that (`frontend/scripts/link-backend.mjs`, git-ignored).

## Files

| File                            | What it does                                                                                          | State         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------- |
| `backend/azure/storage.ts`      | All Azure Storage access. Refuses any path outside `raw/requests/submitted_documents/`. Upload links. | Real          |
| `backend/requests/actions.ts`   | `startSubmission`, `completeSubmission`, `saveDraftAction` (server actions).                          | Real          |
| `backend/requests/record.ts`    | `toRequestJson()`, the only place `request.json` is built, and the schema check (ajv).                | Real          |
| `backend/requests/blobs.ts`     | Stored file names and the real-type check (first bytes).                                              | Real          |
| `frontend/lib/upload.ts`        | Browser upload of one file, with progress.                                                            | Real          |
| `backend/requests/schema.ts`    | Form rules, shared by the form and the server.                                                        | Real          |
| `backend/requests/store.ts`     | `saveDraft`, `listRequests`, `getResumable`, request ID sequence.                                     | Mock          |
| `backend/auth/actions.ts`       | `signIn`, `signOut`.                                                                                  | Mock accounts |
| `backend/auth/session.ts`       | `createSession`, `getSessionUser`, `requireRole`. Keep these names.                                   | Mock store    |
| `backend/auth/mock-accounts.ts` | Test accounts. Delete when sign-in is real.                                                           | Mock          |
| `backend/auth/mock.ts`          | `requestPasswordReset`.                                                                               | Mock          |
| `backend/config/requests.ts`    | Options, file rules, first request number, storage paths.                                             |               |
| `backend/config/auth.ts`        | Email domains, role home pages, session length.                                                       |               |

Server functions return **codes**, never text. The UI turns them into English or Arabic.

## Submitting a request

Files go from the browser straight to storage, never through the Next.js server.

1. **`startSubmission(values, draftId?)`**
   - Checks the employee's session and validates with `submitSchema()`.
   - Assigns the request ID and the folder `raw/requests/submitted_documents/{employee_id}/{request_id}/`.
   - Names each file by its slot: `risk_assessment`, `sla`, `compliance_statement`, `additional_01`..`10`, plus `.pdf`, `.png` or `.jpg`.
   - Returns one upload link per file (user delegation SAS: that file only, create + write, HTTPS, 10 minutes). State: `uploading`.
2. **The browser** uploads each file (`PUT`), with progress, Retry and Cancel.
3. **`completeSubmission(requestId)`**
   - Only the same employee, only while `uploading`.
   - Each file must exist, match its declared size (max 10 MB), and really be its type (`%PDF`, PNG signature, JPEG `FF D8 FF`). A bad file is deleted and the form says why.
   - Builds the record, validates it against `docs/schemas/request.v1.schema.json`, and writes `request.json` **last**. An invalid record is never written; an existing one is never overwritten.
   - State: `submitted`. Queue the AI review here.

If uploading fails or the employee leaves, `request.json` is never written, so the pipeline never sees the request. It shows as "Upload not finished" in My requests, and **Continue** finishes it under the same ID (the files are attached again).

Azure setup: [azure-setup.md](azure-setup.md).

## Rules the server must enforce

- **Role comes from the account.** If the role picked at sign-in doesn't match, return `role-mismatch`.
- **Accounts come from the bank.** There is no self-registration. An account can be pending (shows "pending approval").
- **Don't reveal which part was wrong.** Wrong email and wrong password both return `invalid-credentials`.
- **`next` after sign in:** only paths inside the user's own area (see `safeNext` in `backend/auth/actions.ts`).
- **Check the session in every page and action**, not only in `proxy.ts`.
- **Requests belong to their owner.** Employees list, continue and submit only their own.
- **Validate again on the server:** email domain, employee ID (3 to 20 letters, digits or dashes), password strength, `submitSchema()`, and each file's real type and size.
- **Sessions:** `httpOnly`, `Secure`, `SameSite` cookies. Never tokens or passwords in `localStorage`.
- **Rate-limit** sign-in and password reset.
- **Azure:** Managed Identity, no keys. Never log upload links.

## Known limits

- An upload link stays valid for its 10 minutes after submitting, so the employee could replace their own file in that window. A content scan before the AI review should cover it.
- Two app servers could assign the same request ID. The backend must own the sequence.
- Session user IDs are `employee_id` values. The officer test account keeps a mock ID until officers have an `employee_type` (see "Needs a team decision" in [request-json.md](request-json.md)).
- `example.com` (test accounts) and `examplebank.sa` are placeholders. Set the bank's domain in `backend/config/auth.ts`.

## Still to build

- The AI review, and statuses after "Submitted, waiting for AI review".
- Request detail page.
- Compliance officer workspace (`/officer` is a placeholder).
- Real sign-in with the bank's accounts (for example Microsoft Entra ID).
