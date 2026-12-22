import type {
  ChatInfo,
  ChatSummary,
  LoadedTurn,
} from "@backend/assistant/chat-schema";

/** A question and its answer, which may still be arriving. */
export interface Turn extends Omit<LoadedTurn, "status"> {
  status: LoadedTurn["status"] | "streaming";
}

export interface Conversation
  extends ChatInfo,
    Pick<
      ChatSummary,
      "kind" | "requestTitle" | "latestVersion" | "viewedVersion"
    > {
  firstQuestion: string | null;
  /** When it last changed, as an ISO time. Missing on a new one. */
  updatedAt?: string;
  /** Null until opened: saved messages are loaded one chat at a time */
  turns: Turn[] | null;
}
