// Auth settings.
export const authConfig = {
  // TODO: the bank's real work-email domain(s).
  /** Allowed work-email domains. */
  allowedEmailDomains: ["examplebank.sa"],

  /** Where each role lands after signing in. */
  homeByRole: {
    employee: "/employee/requests/new",
    officer: "/officer",
  },

  /** Name of the httpOnly session cookie. proxy.ts checks it exists. */
  sessionCookie: "tibyan_session",

  /** Session length in seconds: a working day, or 30 days with "Keep me signed in". */
  sessionSeconds: { short: 60 * 60 * 8, long: 60 * 60 * 24 * 30 },

  /** Department ids. Names are in messages (auth.register.departments). */
  departments: ["retail", "operations", "corporate", "digital", "other"],

  /** Seconds before "Resend email" can be used again. */
  resendCooldownSeconds: 30,
} as const;

export type Role = keyof typeof authConfig.homeByRole;

export const roles = Object.keys(authConfig.homeByRole) as Role[];

export function isAllowedWorkEmail(email: string) {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return authConfig.allowedEmailDomains.some((d) => domain === d);
}
