/**
 * Auth configuration.
 * TODO: replace the example domain with the bank's real work-email domain(s).
 */
export const authConfig = {
  /** Work emails must end in one of these domains (case-insensitive). */
  allowedEmailDomains: ["examplebank.sa"],

  /** Where each role lands after signing in. */
  homeByRole: {
    employee: "/employee",
    officer: "/officer",
  },

  /** Stable ids; display names live in messages ("auth.register.departments.*"). */
  departments: ["retail", "operations", "corporate", "digital", "other"],

  /** Seconds before "Resend email" can be used again. */
  resendCooldownSeconds: 30,
} as const;

export type Role = keyof typeof authConfig.homeByRole;

export function isAllowedWorkEmail(email: string) {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return authConfig.allowedEmailDomains.some((d) => domain === d);
}
