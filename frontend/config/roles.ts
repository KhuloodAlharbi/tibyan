// The two ways to use Tibyan, and where each one starts.
// The Get started page shows one card per role, in this order.
export const roleHome = {
  employee: "/employee/requests/new",
  officer: "/officer",
} as const;

export type Role = keyof typeof roleHome;

export const roles = Object.keys(roleHome) as Role[];
