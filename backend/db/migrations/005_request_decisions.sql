-- What the officer decided on a request, and why. One row per decision:
-- a request can be sent back for changes first and approved later.
-- requests.request_status holds the current status. No accounts, so the
-- officer isn't recorded.
BEGIN;
CREATE TABLE request_decisions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text NOT NULL REFERENCES requests ON DELETE CASCADE,
  decision   request_status NOT NULL CHECK (decision <> 'Pending Review'),
  note       text NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  decided_at timestamptz NOT NULL DEFAULT now(),
  -- The employee must know what to fix, or why it was refused.
  CHECK (decision = 'Approved' OR note <> '')
);
CREATE INDEX request_decisions_request ON request_decisions (request_id, decided_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON request_decisions TO tibyan_team;
COMMIT;
