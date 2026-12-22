"use server";

import { query } from "../db";
import {
  type MessageInput,
  type MessageResult,
  messageSchema,
} from "./message";

/** Most messages saved in ten minutes, from everyone together. */
const LIMIT = 30;

/** Saves a contact message. Public: anyone can call it. */
export async function sendMessageAction(
  input: MessageInput,
): Promise<MessageResult> {
  const parsed = messageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };

  const { topic, name, email, bank, message, website } = parsed.data;
  // Looks sent, so a bot doesn't try another way.
  if (website) return { ok: true };

  try {
    const saved = await query(
      `INSERT INTO contact_messages (topic, name, email, bank, message)
       SELECT $1, $2, $3, $4, $5
       WHERE (SELECT count(*) FROM contact_messages
              WHERE created_at > now() - interval '10 minutes') < $6
       RETURNING id`,
      [topic, name, email, bank || null, message, LIMIT],
    );
    return saved.length > 0 ? { ok: true } : { ok: false, reason: "busy" };
  } catch (error) {
    // Only the kind of error: its details can hold the person's message.
    console.error(
      `[contact] couldn't save a message: ${error instanceof Error ? error.name : "unknown"}`,
    );
    return { ok: false, reason: "storage" };
  }
}
