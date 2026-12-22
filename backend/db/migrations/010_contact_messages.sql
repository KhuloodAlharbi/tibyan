-- Messages sent from the "Contact us" form on the landing page.
BEGIN;
CREATE TABLE contact_messages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic      text NOT NULL CHECK (topic IN ('trial', 'question', 'support')),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  email      text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  bank       text CHECK (char_length(bank) BETWEEN 1 AND 150),
  message    text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contact_messages_created_at ON contact_messages (created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON contact_messages TO tibyan_team;
COMMIT;
