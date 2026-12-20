// The officer's decision. Shared by the form and the server.
import { z } from "zod";

export const DECISIONS = [
  "compliant",
  "needs-review",
  "non-compliant",
] as const;
export type Decision = (typeof DECISIONS)[number];

export const NOTE_MAX = 2000;

export const decisionSchema = z
  .object({
    requestId: z.string().regex(/^REQ-\d{3,}$/),
    decision: z.enum(DECISIONS),
    note: z.string().trim().max(NOTE_MAX),
  })
  // Only an approval can go without a note.
  .refine((d) => d.decision === "compliant" || d.note !== "", {
    path: ["note"],
  });
export type DecisionInput = z.infer<typeof decisionSchema>;

/** closed: the request was already approved or rejected. */
export type DecisionResult =
  | { ok: true }
  | { ok: false; reason: "invalid" | "not-found" | "closed" | "storage" };
