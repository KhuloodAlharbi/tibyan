// Fake backend for the forgot password page.
// TODO(backend): replace with the real API (see docs/backend.md).

/** Same answer whether or not the email exists. */
export async function requestPasswordReset(_email: string) {
  await new Promise((r) => setTimeout(r, 700));
  return { ok: true as const };
}
