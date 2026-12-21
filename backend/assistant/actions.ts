"use server";

import { z } from "zod";

import {
  complianceRequest,
  complianceThread,
  ensureComplianceChats,
  markViewed,
} from "../compliance-agent/chat";
import { checkReadiness } from "../compliance-agent/readiness";
import { assessIfReady } from "../compliance-agent/worker";
import {
  type ChatInfo,
  chatInfoSchema,
  type LoadedTurn,
  type SavedTurn,
  savedTurnSchema,
} from "./chat-schema";
import { deleteChat, getTurns, listChats, saveTurn, updateChat } from "./chats";

/** Runs a change. False if it was invalid or the database refused it. */
async function attempt(change: () => Promise<void>) {
  try {
    await change();
    return true;
  } catch (error) {
    console.error("[assistant] couldn't save the chat", error);
    return false;
  }
}

/** A chat's messages, or null if they can't be read. */
export async function loadTurnsAction(
  chatId: string,
): Promise<LoadedTurn[] | null> {
  try {
    return await getTurns(z.uuid().parse(chatId));
  } catch (error) {
    console.error("[assistant] couldn't read the chat", error);
    return null;
  }
}

export async function saveTurnAction(
  chat: ChatInfo,
  turn: SavedTurn,
  replaces: string | null,
) {
  return attempt(async () =>
    saveTurn(
      chatInfoSchema.parse(chat),
      savedTurnSchema.parse(turn),
      z.uuid().nullable().parse(replaces),
    ),
  );
}

export async function updateChatAction(chat: ChatInfo) {
  return attempt(async () => updateChat(chatInfoSchema.parse(chat)));
}

export async function deleteChatAction(chatId: string) {
  return attempt(async () => deleteChat(z.uuid().parse(chatId)));
}

/**
 * What the page asks for every few seconds: the compliance conversations and,
 * if one is open, its results. Reading this never starts an assessment.
 */
export async function complianceStateAction(
  chatId: string | null,
  language: "ar" | "en",
) {
  try {
    await ensureComplianceChats();
    const chats = (await listChats()).filter((c) => c.kind === "compliance");
    const thread = chatId
      ? await complianceThread(z.uuid().parse(chatId), z.enum(["ar", "en"]).parse(language))
      : null;
    return { chats, thread };
  } catch (error) {
    console.error("[assistant] couldn't read the assessments", error);
    return null;
  }
}

export async function markViewedAction(chatId: string, version: number) {
  return attempt(async () =>
    markViewed(z.uuid().parse(chatId), z.number().int().positive().parse(version)),
  );
}

/** The officer's explicit retry of a failed version. Runs in the background. */
export async function retryAssessmentAction(chatId: string, version: number, selective: boolean) {
  try {
    const requestId = await complianceRequest(z.uuid().parse(chatId));
    if (!requestId) return "not-retryable" as const;
    const readiness = await checkReadiness(requestId, false);
    if (readiness.state !== "ready") return "not-ready" as const;
    void assessIfReady(requestId, z.number().int().positive().parse(version), z.boolean().parse(selective)).catch(
      (error) => console.error("[assistant] retry failed", error instanceof Error ? error.name : "unknown"),
    );
    return "started" as const;
  } catch (error) {
    console.error("[assistant] couldn't retry", error);
    return "failed" as const;
  }
}
