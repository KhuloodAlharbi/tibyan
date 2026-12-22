"use server";

import { z } from "zod";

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
