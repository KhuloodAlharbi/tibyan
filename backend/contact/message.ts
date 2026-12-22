// A message from the landing page's contact form. Shared by the form and the
// server. The limits match db/migrations/010_contact_messages.sql.
import { z } from "zod";

export const TOPICS = ["trial", "question", "support"] as const;
export type Topic = (typeof TOPICS)[number];

export const LIMITS = { name: 100, email: 254, bank: 150, message: 2000 };

export const messageSchema = z.object({
  topic: z.enum(TOPICS),
  name: z.string().trim().min(1).max(LIMITS.name),
  email: z.string().trim().max(LIMITS.email).email(),
  bank: z.string().trim().max(LIMITS.bank),
  message: z.string().trim().min(1).max(LIMITS.message),
  /** A field people can't see. Only bots fill it. */
  website: z.string().max(500),
});
export type MessageInput = z.infer<typeof messageSchema>;

export type MessageResult =
  { ok: true } | { ok: false; reason: "invalid" | "busy" | "storage" };
