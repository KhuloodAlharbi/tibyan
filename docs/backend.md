# Backend handoff

The frontend is complete for the landing page and the auth flow. Every auth call goes through a mock today, so the backend work is to replace that mock with real API calls. The pages don't need to change.

## Where to plug in

| File                  | What it is                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `lib/auth/index.ts`   | The only auth API the UI imports. Swap the `./mock` exports for real ones here.                  |
| `lib/auth/types.ts`   | Request and response shapes. Keep these, or update the UI with them.                             |
| `lib/auth/mock.ts`    | The fake backend and test accounts. Delete it once the real API is in.                           |
| `lib/auth/handoff.ts` | Passes email and role from `/register` to `/register/submitted` (sessionStorage, this tab only). |
| `config/auth.ts`      | Allowed email domains, departments, role home pages, resend cooldown.                            |

## Functions to implement

| Function                                | Suggested endpoint                  | Returns                                                     |
| --------------------------------------- | ----------------------------------- | ----------------------------------------------------------- |
| `signIn(email, password, keepSignedIn)` | `POST /api/auth/sign-in`            | `{ ok: true, user, redirectTo }` or `{ ok: false, reason }` |
| `signInWithMicrosoft()`                 | Microsoft Entra ID (OIDC) redirect  | Starts the redirect. The mock returns `not-configured`.     |
| `requestAccess(request)`                | `POST /api/auth/access-requests`    | `{ next: "verify-email" \| "pending-approval" }`            |
| `resendVerificationEmail(email)`        | `POST /api/auth/verification-email` | `{ ok: true }`                                              |
| `requestPasswordReset(email)`           | `POST /api/auth/password-reset`     | `{ ok: true }`                                              |

The endpoint paths are suggestions; only the function signatures matter to the UI.

Return **codes**, not text. The UI turns `reason` and `next` into English or Arabic.

## Rules the server must enforce

The UI follows these, but only the server can guarantee them:

- **Role comes from the account.** Sign-in has no role picker. Redirect by role: employee → `/employee`, compliance officer → `/officer`.
- **Choosing a role is a request, not a grant.**
  - Employee: active after email verification.
  - Compliance officer: stays pending until an admin approves it.
  - Never let someone give themselves officer access.
- **Don't reveal which part was wrong.** A wrong email and a wrong password both return `invalid-credentials`. Return `pending-approval` only after the password is correct.
- **Password reset always answers the same,** whether or not the email exists.
- **Validate again on the server:**
  - The email domain must be allowed (`config/auth.ts` is only a client-side check).
  - Employee ID: 3 to 20 letters, digits or dashes.
  - Password: at least 8 characters, with a number, a capital letter and a symbol.
- **Sessions:** use `httpOnly`, `Secure`, `SameSite` cookies set by the server. Never put tokens or passwords in `localStorage`. `keepSignedIn` decides the session length.
- **Rate-limit** sign-in, password reset and resend email.

## Still to build

- `/employee` and `/officer` pages. Sign-in redirects there, but they don't exist yet, so you land on a 404 page.
- Protecting those routes. Check the session in `proxy.ts` (Next.js 16's replacement for middleware) or in the pages.
- Sign out.
- The admin screen for approving officer requests.
- Microsoft Entra ID sign-in.

## Test accounts (mock only)

| Email                          | Password      | Result                        |
| ------------------------------ | ------------- | ----------------------------- |
| employee@examplebank.sa        | Employee#2026 | Signs in, goes to `/employee` |
| officer@examplebank.sa         | Officer#2026  | Signs in, goes to `/officer`  |
| pending.officer@examplebank.sa | Pending#2026  | "Pending approval" notice     |

`examplebank.sa` is a placeholder. Set the bank's real domain in `config/auth.ts`.
