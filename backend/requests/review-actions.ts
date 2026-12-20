"use server";

import { revalidatePath } from "next/cache";

import {
  type DecisionInput,
  type DecisionResult,
  decisionSchema,
} from "./decision";
import { recordDecision } from "./store";

/** Saves the officer's decision. No accounts, so anyone can call it. */
export async function decideAction(
  input: DecisionInput,
): Promise<DecisionResult> {
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };

  try {
    const outcome = await recordDecision(parsed.data);
    // Both portals show the new status.
    revalidatePath("/", "layout");
    return outcome === "saved" ? { ok: true } : { ok: false, reason: outcome };
  } catch (error) {
    console.error("[requests] couldn't save the decision", error);
    return { ok: false, reason: "storage" };
  }
}
