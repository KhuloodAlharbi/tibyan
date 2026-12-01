# Backend handoff

The frontend is complete for these parts:

- The landing page.
- The auth flow.
- The employee portal: a new outsourcing request and My requests.

Everything runs on mocks today, so the backend work is to replace each mock with real API calls. The pages don't need to change.

## Where to plug in

| File                        | What it is                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `lib/auth/actions.ts`       | `signIn` and `signOut` server actions. Calls the mock accounts today.                                                           |
| `lib/auth/session.ts`       | Server-side sessions: `createSession`, `getSessionUser`, `requireRole`. The session store is an in-memory map today.            |
| `lib/auth/mock-accounts.ts` | Test accounts. Delete once sign-in calls the real API.                                                                          |
| `lib/auth/mock.ts`          | Fake `requestAccess`, `resendVerificationEmail`, `requestPasswordReset`, `signInWithMicrosoft`.                                 |
| `lib/auth/index.ts`         | The auth API the UI imports.                                                                                                    |
| `lib/auth/handoff.ts`       | Passes email and role from `/register` to `/register/submitted` (sessionStorage, this tab only).                                |
| `lib/requests/store.ts`     | Mock request store (in server memory, resets on restart). Replace with the requests API.                                        |
| `lib/requests/actions.ts`   | `submitRequestAction` and `saveDraftAction` server actions. They check the session and validate again before calling the store. |
| `lib/requests/schema.ts`    | Form values and validation rules, shared by the form and the server.                                                            |
| `lib/requests/types.ts`     | `StoredRequest`, `RequestSummary` (what the pages show), `SaveResult`.                                                          |
| `config/auth.ts`            | Allowed email domains, role home pages, session cookie name and length, departments.                                            |
| `config/requests.ts`        | Service types, criticality levels, required documents, file rules (PDF/PNG/JPG, 10 MB).                                         |
| `proxy.ts`                  | Sends visitors without a session cookie from `/employee` and `/officer` to `/signin?next=...`.                                  |

## Functions to implement

### Auth

| Function                                                | Suggested endpoint                  | Returns                                                          |
| ------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------- |
| `signIn({ role, email, password, keepSignedIn, next })` | `POST /api/auth/sign-in`            | `{ ok: true, firstName, redirectTo }` or `{ ok: false, reason }` |
| `signOut()`                                             | `POST /api/auth/sign-out`           | Ends the session, then redirects to `/signin`.                   |
| `getSessionUser()`                                      | Session lookup / token check        | `{ id, firstName, fullName, role }` or `null`                    |
| `signInWithMicrosoft()`                                 | Microsoft Entra ID (OIDC) redirect  | Starts the redirect. The mock returns `not-configured`.          |
| `requestAccess(request)`                                | `POST /api/auth/access-requests`    | `{ next: "verify-email" \| "pending-approval" }`                 |
| `resendVerificationEmail(email)`                        | `POST /api/auth/verification-email` | `{ ok: true }`                                                   |
| `requestPasswordReset(email)`                           | `POST /api/auth/password-reset`     | `{ ok: true }`                                                   |

### Requests

| Function                                   | Suggested endpoint             | Notes                                                                           |
| ------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------- |
| `submitRequest(ownerId, values, draftId?)` | `POST /api/requests`           | Assigns the ID (e.g. `REQ-2042`), status `submitted`. Queue the AI review here. |
| `saveDraft(ownerId, values, draftId?)`     | `PUT /api/requests/drafts/:id` | Status `draft`. Only a provider name is required.                               |
| `listRequests(ownerId)`                    | `GET /api/requests?mine`       | Newest first, as `RequestSummary[]`.                                            |
| `getDraft(id, ownerId)`                    | `GET /api/requests/drafts/:id` | Only the owner's own drafts. Used by "Continue".                                |

The endpoint paths are suggestions; only the function signatures matter to the UI.

Return **codes**, not text. The UI turns `reason`, statuses and options into English or Arabic.

## Rules the server must enforce

The UI follows these, but only the server can guarantee them:

- **Role comes from the account.** The sign-in page asks which role the user is signing in as. The server checks it against the account:
  - It doesn't match: return `role-mismatch`.
  - It matches: redirect by role. Employees go to `/employee/requests/new`; compliance officers go to `/officer`.
- **Choosing a role at registration is a request, not a grant.**
  - Employee: active after email verification.
  - Compliance officer: stays pending until an admin approves it.
  - Never let someone give themselves officer access.
- **Don't reveal which part was wrong.** A wrong email and a wrong password both return `invalid-credentials`. Return `pending-approval` or `role-mismatch` only after the password is correct.
- **`next` after sign in:** only plain paths inside the user's own area (`/employee/...` or `/officer`). Anything else goes to the role's home. See `safeNext` in `lib/auth/actions.ts`.
- **Protect every page and action, not just the proxy.** `proxy.ts` only checks that a cookie exists. The layouts and server actions call `requireRole()` / `getSessionUser()`; keep doing that with the real session.
- **Requests belong to their owner.** List, read and continue only the signed-in employee's own requests.
- **Validate again on the server:**
  - Auth:
    - The email domain must be allowed (`config/auth.ts` is only a client-side check).
    - Employee ID: 3 to 20 letters, digits or dashes.
    - Password: at least 8 characters, with a number, a capital letter and a symbol.
  - Requests:
    - Use `submitSchema()` / `draftSchema` from `lib/requests/schema.ts`.
    - Check each file's real type and size (PDF, PNG, JPG; 10 MB). Don't trust the file name or the browser's MIME type.
- **Sessions:**
  - Use `httpOnly`, `Secure`, `SameSite` cookies set by the server.
  - Never put tokens or passwords in `localStorage`.
  - `keepSignedIn` decides the session length.
- **Rate-limit** sign-in, password reset and resend email.

## Files

Files are **not uploaded yet**. The form keeps only each file's name, size and type, and the store saves only that.

To add uploads:

1. Keep the `File` objects in `components/requests/file-drop.tsx` (see the TODO).
2. Upload them on submit, to object storage or `POST /api/requests/:id/files`.
3. Store the file IDs with the request.
4. Scan uploads before the AI review reads them.

Server actions accept 1 MB by default. Upload files through a separate endpoint, not the action.

## Still to build

- The AI review. After submit, the status stays "Submitted, waiting for AI review".
- Request detail and status pages, and later statuses (AI review running, needs revision, with officer, approved).
- The compliance officer workspace. `/officer` is a placeholder.
- The admin screen for approving officer requests.
- Microsoft Entra ID sign-in.

## Test accounts (mock only)

| Email                          | Password      | Role to pick       | Result                                     |
| ------------------------------ | ------------- | ------------------ | ------------------------------------------ |
| employee@examplebank.sa        | Employee#2026 | Bank employee      | Signs in, goes to `/employee/requests/new` |
| officer@examplebank.sa         | Officer#2026  | Compliance officer | Signs in, goes to `/officer`               |
| pending.officer@examplebank.sa | Pending#2026  | Compliance officer | "Pending approval" notice                  |

Picking the other role shows "This account doesn't have … access".

`examplebank.sa` is a placeholder. Set the bank's real domain in `config/auth.ts`.
