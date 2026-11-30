// Auth API used by the UI. Today every call goes to ./mock.
// To connect the backend, implement the same functions against the real API
// and export them here instead. The UI does not need to change.
// See docs/backend.md.

export { readSubmittedRequest, rememberSubmittedRequest } from "./handoff";
export {
  requestAccess,
  requestPasswordReset,
  resendVerificationEmail,
  signIn,
  signInWithMicrosoft,
} from "./mock";
export type * from "./types";
