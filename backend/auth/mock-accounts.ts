// Test accounts for the mock sign-in. Server only. See docs/backend.md.
// TODO(backend): delete this file once sign-in calls the real API.

import "server-only";

import type { Role } from "./types";

interface MockAccount {
  id: string;
  email: string;
  password: string;
  firstName: string;
  fullName: string;
  role: Role;
  status: "active" | "pending-approval";
}

const MOCK_ACCOUNTS: readonly MockAccount[] = [
  {
    // Same employee_id as the test employee in employees.json.
    id: "EMP-TEST-001",
    email: "sara.alnouri@example.com",
    password: "Employee#2026",
    firstName: "Sara",
    fullName: "Sara Al-Nouri",
    role: "employee",
    status: "active",
  },
  {
    id: "u-officer",
    email: "officer@examplebank.sa",
    password: "Officer#2026",
    firstName: "Omar",
    fullName: "Omar Al-Harbi",
    role: "officer",
    status: "active",
  },
  {
    id: "u-pending",
    email: "pending.officer@examplebank.sa",
    password: "Pending#2026",
    firstName: "Lina",
    fullName: "Lina Al-Qahtani",
    role: "officer",
    status: "pending-approval",
  },
];

/** The account, only if the email and password both match. */
export function findAccount(email: string, password: string) {
  const account = MOCK_ACCOUNTS.find(
    (a) => a.email === email.trim().toLowerCase(),
  );
  return account && account.password === password ? account : null;
}
