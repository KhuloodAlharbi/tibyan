// What is saved of a chat. Shared by the page and the server.
import { z } from "zod";

import { documentRefSchema, highlightSchema, sourceSchema } from "./types";

export const savedTurnSchema = z.object({
  id: z.uuid(),
  question: z.string().min(1).max(2000),
  /** Name of the document sent with the question. The file isn't kept. */
  fileName: z.string().max(500).nullable(),
  /** The request documents sent with the question */
  documents: z.array(documentRefSchema).max(4),
  text: z.string().max(200_000),
  sources: z.array(sourceSchema).max(200),
  highlights: z.array(highlightSchema).max(500),
  status: z.enum(["done", "stopped", "error"]),
  error: z.enum(["unavailable", "not_connected"]).nullable(),
  /** The analysis version a compliance question was about */
  analysisId: z.uuid().nullable().default(null),
});
export type SavedTurn = z.infer<typeof savedTurnSchema>;

/** A saved turn as it is read back. The database sets the time. */
export type LoadedTurn = SavedTurn & { askedAt: Date };

export const chatInfoSchema = z.object({
  id: z.uuid(),
  /** Set by the officer; otherwise the first question is shown */
  name: z.string().max(200).nullable(),
  requestId: z.string().max(50).nullable(),
  regulationIds: z.array(z.string().max(200)).max(100).nullable(),
  /** Documents of that request to use in the answers */
  documents: z.array(documentRefSchema).max(4),
});
export type ChatInfo = z.infer<typeof chatInfoSchema>;

export interface ChatSummary extends ChatInfo {
  /** "compliance": the one conversation of a request's assessments */
  kind: "general" | "compliance";
  requestTitle: string | null;
  /** Newest completed analysis version, and the newest one opened */
  latestVersion: number | null;
  viewedVersion: number | null;
  firstQuestion: string | null;
  /** When the chat last changed, as an ISO time (UTC) */
  updatedAt: string;
}
