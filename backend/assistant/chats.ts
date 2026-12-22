import "server-only";

import { query, transaction } from "@backend/db";

import type {
  ChatInfo,
  ChatSummary,
  LoadedTurn,
  SavedTurn,
} from "./chat-schema";

/** The latest chats, newest first, without their messages. */
export async function listChats(): Promise<ChatSummary[]> {
  return query<ChatSummary>(
    `SELECT c.id, c.name, c.request_id AS "requestId", c.kind,
            r.request_title AS "requestTitle",
            c.viewed_version AS "viewedVersion", a.latest AS "latestVersion",
            c.regulation_ids AS "regulationIds",
            ARRAY(SELECT d.request_id || '/' || d.slot FROM chat_documents d
                  WHERE d.conversation_id = c.id ORDER BY d.slot) AS documents,
            to_char(c.updated_at AT TIME ZONE 'UTC',
                    'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "updatedAt",
            (SELECT m.question FROM chat_messages m
             WHERE m.conversation_id = c.id
             ORDER BY m.created_at LIMIT 1) AS "firstQuestion"
     FROM chat_conversations c
     LEFT JOIN requests r ON r.request_id = c.request_id
     LEFT JOIN LATERAL (
       SELECT max(analysis_version) FILTER (WHERE analysis_status = 'completed') AS latest,
              max(coalesce(generated_at, created_at)) AS changed
       FROM compliance_analysis
       WHERE c.kind = 'compliance' AND request_id = c.request_id
     ) a ON true
     -- Assessments are on the request's page, not in the chat.
     WHERE c.kind = 'general'
     ORDER BY greatest(c.updated_at, a.changed) DESC
     LIMIT 100`,
  );
}

export async function getTurns(chatId: string): Promise<LoadedTurn[]> {
  return query<LoadedTurn>(
    `SELECT id, question, file_name AS "fileName", documents, answer AS text,
            sources, highlights, status, error, created_at AS "askedAt",
            analysis_id AS "analysisId"
     FROM chat_messages
     WHERE conversation_id = $1
     ORDER BY created_at`,
    [chatId],
  );
}

type Run = Parameters<Parameters<typeof transaction>[0]>[0];

async function saveDocuments(run: Run, chat: ChatInfo) {
  await run(`DELETE FROM chat_documents WHERE conversation_id = $1`, [chat.id]);
  if (chat.documents.length === 0) return;
  await run(
    `INSERT INTO chat_documents (conversation_id, request_id, slot)
     SELECT $1, split_part(ref, '/', 1), split_part(ref, '/', 2)
     FROM unnest($2::text[]) AS ref
     ON CONFLICT DO NOTHING`,
    [chat.id, chat.documents],
  );
}

export async function updateChat(chat: ChatInfo) {
  await transaction(async (run) => {
    const [row] = await run<{ id: string }>(
      `UPDATE chat_conversations
       SET name = $2, regulation_ids = $4,
           request_id = CASE WHEN kind = 'compliance' THEN request_id ELSE $3 END
       WHERE id = $1
       RETURNING id`,
      [chat.id, chat.name, chat.requestId, chat.regulationIds],
    );
    if (row) await saveDocuments(run, chat);
  });
}

/** Saves a question and its answer, and the chat itself the first time. */
export async function saveTurn(
  chat: ChatInfo,
  turn: SavedTurn,
  /** The earlier answer, when the question was asked again */
  replaces: string | null,
) {
  await transaction(async (run) => {
    await run(
      `INSERT INTO chat_conversations (id, name, request_id, regulation_ids)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET updated_at = now()`,
      [chat.id, chat.name, chat.requestId, chat.regulationIds],
    );
    await saveDocuments(run, chat);
    if (turn.analysisId) {
      // Only a version of this conversation's own request.
      const [own] = await run(
        `SELECT 1 FROM compliance_analysis a
         JOIN chat_conversations c ON c.request_id = a.request_id AND c.kind = 'compliance'
         WHERE c.id = $1 AND a.analysis_id = $2`,
        [chat.id, turn.analysisId],
      );
      if (!own) throw new Error("ANALYSIS_NOT_IN_CONVERSATION");
    }
    if (replaces) {
      await run(
        `DELETE FROM chat_messages WHERE id = $1 AND conversation_id = $2`,
        [replaces, chat.id],
      );
    }
    await run(
      `INSERT INTO chat_messages (id, conversation_id, question, file_name,
                                  answer, sources, highlights, status, error,
                                  documents, analysis_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO UPDATE
         SET answer = EXCLUDED.answer, sources = EXCLUDED.sources,
             highlights = EXCLUDED.highlights, status = EXCLUDED.status,
             error = EXCLUDED.error
         WHERE chat_messages.conversation_id = EXCLUDED.conversation_id`,
      [
        turn.id,
        chat.id,
        turn.question,
        turn.fileName,
        turn.text,
        JSON.stringify(turn.sources),
        JSON.stringify(turn.highlights),
        turn.status,
        turn.error,
        turn.documents,
        turn.analysisId,
      ],
    );
  });
}

export async function deleteChat(chatId: string) {
  // A compliance conversation holds the request's results: it stays.
  await query(`DELETE FROM chat_conversations WHERE id = $1 AND kind = 'general'`, [chatId]);
}
