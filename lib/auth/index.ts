// Auth API used by the UI.
// - signIn / signOut: server actions in ./actions (session cookie).
// - The rest: ./mock for now. Implement the same functions against the
//   real API and export them here instead. The UI does not need to change.
// Server-only helpers (getSessionUser, requireRole) are in ./session.
// See docs/backend.md.

export { signIn, signOut } from "./actions";
export { readSubmittedRequest, rememberSubmittedRequest } from "./handoff";
export {
  requestAccess,
  requestPasswordReset,
  resendVerificationEmail,
  signInWithMicrosoft,
} from "./mock";
export type * from "./types";
