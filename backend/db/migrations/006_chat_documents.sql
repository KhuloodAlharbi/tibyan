-- The request documents an officer picked for a chat. The files stay in Azure:
-- this only says which ones to read. They belong to the chat's request_id.
BEGIN;
CREATE TABLE chat_documents (
  conversation_id uuid NOT NULL REFERENCES chat_conversations ON DELETE CASCADE,
  request_id      text NOT NULL REFERENCES requests ON DELETE CASCADE,
  slot            text NOT NULL CHECK (slot IN
    ('contract', 'risk_assessment', 'commercial_registration', 'practice_license')),
  PRIMARY KEY (conversation_id, request_id, slot)
);

-- The documents each question was asked with, e.g. {REQ-035/contract}.
ALTER TABLE chat_messages ADD COLUMN documents text[] NOT NULL DEFAULT '{}';

GRANT SELECT, INSERT, UPDATE, DELETE ON chat_documents TO tibyan_team;
COMMIT;
