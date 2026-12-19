import type { ChatInfo, SavedTurn } from "@backend/assistant/chat-schema";

/** A question and its answer, which may still be arriving. */
export interface Turn extends Omit<SavedTurn, "status"> {
  status: SavedTurn["status"] | "streaming";
}

export interface Conversation extends ChatInfo {
  firstQuestion: string | null;
  /** Null until opened: saved messages are loaded one chat at a time */
  turns: Turn[] | null;
}
