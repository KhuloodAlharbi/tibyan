-- Ask TIBYAN chats. There are no accounts, so chats have no owner.
BEGIN;
CREATE TABLE chat_conversations (
  id             uuid PRIMARY KEY,
  name           text,                  -- set by the officer, or NULL
  request_id     text,                  -- the request it is about, or NULL
  regulation_ids text[],                -- search only these, or NULL for all
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_conversations_updated_at ON chat_conversations (updated_at DESC);

-- One row per question, with its answer. The documents aren't kept.
CREATE TABLE chat_messages (
  id              uuid PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES chat_conversations ON DELETE CASCADE,
  question        text NOT NULL,
  file_name       text,
  answer          text NOT NULL DEFAULT '',
  sources         jsonb NOT NULL DEFAULT '[]',
  highlights      jsonb NOT NULL DEFAULT '[]',
  status          text NOT NULL CHECK (status IN ('done', 'stopped', 'error')),
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_conversation ON chat_messages (conversation_id, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON chat_conversations, chat_messages TO tibyan_team;
COMMIT;
