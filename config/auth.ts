// Auth settings.
export const authConfig = {
  // TODO: the bank's real work-email domain(s). example.com is for the test
  // accounts only (it matches employees.json); remove it before release.
  /** Allowed work-email domains. The first one is shown as the example. */
  allowedEmailDomains: ["examplebank.sa", "example.com"],

  /** Where each role lands after signing in. */
  homeByRole: {
    employee: "/employee/requests/new",
    officer: "/officer",
  },

  /** Name of the httpOnly session cookie. proxy.ts checks it exists. */
  sessionCookie: "tibyan_session",

  /** Session length in seconds: a working day, or 30 days with "Keep me signed in". */
  sessionSeconds: { short: 60 * 60 * 8, long: 60 * 60 * 24 * 30 },

  /**
   * Department codes, the same as employees.json.
   * Names are in messages (auth.register.departments).
   */
  departments: [
    "IT",
    "RISK",
    "PROCUREMENT",
    "OPERATIONS",
    "FINANCE",
    "LEGAL",
    "COMPLIANCE",
    "HR",
  ],

  /** Seconds before "Resend email" can be used again. */
  resendCooldownSeconds: 30,
} as const;

export type Role = keyof typeof authConfig.homeByRole;

export const roles = Object.keys(authConfig.homeByRole) as Role[];

export function isAllowedWorkEmail(email: string) {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return authConfig.allowedEmailDomains.some((d) => domain === d);
}
