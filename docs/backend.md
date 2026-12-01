# Backend handoff

What's real, what's mock, and what to replace. The pages don't need to change: replace a mock by keeping its function signature.

## Real and mock

| Part                                              | Today                                                                                                             |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Submitting: documents and `request.json`          | **Real.** Azure Storage, under `raw/requests/submitted_documents/`. Contract: [request-json.md](request-json.md). |
| Request IDs (`REQ-011`, `REQ-012`, ...)           | **Partly real.** The app continues after the highest `REQ-` number in storage. Move to the backend.               |
| Sign-in, sessions, accounts                       | Mock. Accounts in code, sessions in server memory.                                                                |
| Drafts and the "My requests" list                 | Mock. In server memory, lost on restart. Submitted requests stay in storage.                                      |
| Request access, password reset, Microsoft sign-in | Mock.                                                                                                             |

## Files

| File                        | What it does                                                                                          | State         |
| --------------------------- | ----------------------------------------------------------------------------------------------------- | ------------- |
| `lib/azure/storage.ts`      | All Azure Storage access. Refuses any path outside `raw/requests/submitted_documents/`. Upload links. | Real          |
| `lib/requests/actions.ts`   | `startSubmission`, `completeSubmission`, `saveDraftAction` (server actions).                          | Real          |
| `lib/requests/record.ts`    | `toRequestJson()`, the only place `request.json` is built, and the schema check (ajv).                | Real          |
| `lib/requests/blobs.ts`     | Stored file names and the real-type check (first bytes).                                              | Real          |
| `lib/requests/upload.ts`    | Browser upload of one file, with progress.                                                            | Real          |
| `lib/requests/schema.ts`    | Form rules, shared by the form and the server.                                                        | Real          |
| `lib/requests/store.ts`     | `saveDraft`, `listRequests`, `getResumable`, request ID sequence.                                     | Mock          |
| `lib/auth/actions.ts`       | `signIn`, `signOut`.                                                                                  | Mock accounts |
| `lib/auth/session.ts`       | `createSession`, `getSessionUser`, `requireRole`. Keep these names.                                   | Mock store    |
| `lib/auth/mock-accounts.ts` | Test accounts. Delete when sign-in is real.                                                           | Mock          |
| `lib/auth/mock.ts`          | `requestAccess`, `resendVerificationEmail`, `requestPasswordReset`, `signInWithMicrosoft`.            | Mock          |
| `config/requests.ts`        | Options, file rules, first request number, storage paths.                                             |               |
| `config/auth.ts`            | Email domains, role home pages, session length, departments.                                          |               |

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
- **Registration is a request, not a grant.** Officers stay pending until an admin approves them.
- **Don't reveal which part was wrong.** Wrong email and wrong password both return `invalid-credentials`.
- **`next` after sign in:** only paths inside the user's own area (see `safeNext` in `lib/auth/actions.ts`).
- **Check the session in every page and action**, not only in `proxy.ts`.
- **Requests belong to their owner.** Employees list, continue and submit only their own.
- **Validate again on the server:** email domain, employee ID (3 to 20 letters, digits or dashes), password strength, `submitSchema()`, and each file's real type and size.
- **Sessions:** `httpOnly`, `Secure`, `SameSite` cookies. Never tokens or passwords in `localStorage`.
- **Rate-limit** sign-in, password reset and resend email.
- **Azure:** Managed Identity, no keys. Never log upload links.

## Known limits

- An upload link stays valid for its 10 minutes after submitting, so the employee could replace their own file in that window. A content scan before the AI review should cover it.
- Two app servers could assign the same request ID. The backend must own the sequence.
- Session user IDs are `employee_id` values. The officer test account keeps a mock ID until officers have an `employee_type` (see "Needs a team decision" in [request-json.md](request-json.md)).
- `example.com` (test accounts) and `examplebank.sa` are placeholders. Set the bank's domain in `config/auth.ts`.

## Still to build

- The AI review, and statuses after "Submitted, waiting for AI review".
- Request detail page.
- Compliance officer workspace (`/officer` is a placeholder).
- Admin screen to approve officer access.
- Microsoft Entra ID sign-in.
