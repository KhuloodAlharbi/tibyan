-- Assessment completion no longer means a report exists: an analysis is
-- "completed" once its validated findings are saved. The report is made later,
-- only when an officer asks for it.
BEGIN;

-- What the assessment saw (request details, document readiness, limitations,
-- error codes), kept for chat and for a report made later.
ALTER TABLE compliance_analysis
  ADD COLUMN assessment_context jsonb CHECK (jsonb_typeof(assessment_context) = 'object');

-- The two table checks and the status check from 008.
ALTER TABLE compliance_analysis
  DROP CONSTRAINT compliance_analysis_analysis_status_check,
  DROP CONSTRAINT compliance_analysis_check,
  DROP CONSTRAINT compliance_analysis_check1;

-- Its findings were already validated; only the PDF was outstanding.
UPDATE compliance_analysis SET analysis_status = 'completed'
  WHERE analysis_status = 'pending_pdf';

ALTER TABLE compliance_analysis
  ADD CONSTRAINT compliance_analysis_status CHECK (analysis_status IN
    ('running', 'waiting_for_documents', 'completed', 'failed')),
  ADD CONSTRAINT compliance_analysis_completed CHECK (analysis_status <> 'completed' OR
    (findings IS NOT NULL AND jsonb_array_length(findings) > 0 AND generated_at IS NOT NULL)),
  ADD CONSTRAINT compliance_analysis_report CHECK (analysis_report_path IS NULL OR
    (analysis_status = 'completed' AND executive_summary IS NOT NULL AND summary_source IS NOT NULL));

-- The submitted files a version was made from (hashes), so the same submission
-- is never assessed twice by itself. created_at orders the chat timeline.
ALTER TABLE compliance_analysis
  ADD COLUMN input_identity text,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

-- One compliance conversation per request, shared by all its versions.
-- viewed_version is the last result an officer opened (no accounts: shared).
ALTER TABLE chat_conversations
  ADD COLUMN kind text NOT NULL DEFAULT 'general' CHECK (kind IN ('general', 'compliance')),
  ADD COLUMN viewed_version integer,
  ADD CONSTRAINT chat_conversations_compliance CHECK (kind = 'general' OR request_id IS NOT NULL);
CREATE UNIQUE INDEX chat_conversations_compliance_request ON chat_conversations (request_id)
  WHERE kind = 'compliance';

-- The analysis version a compliance question was asked about.
ALTER TABLE chat_messages ADD COLUMN analysis_id uuid REFERENCES compliance_analysis;

DROP INDEX compliance_analysis_active;
CREATE UNIQUE INDEX compliance_analysis_active ON compliance_analysis (request_id)
  WHERE analysis_status IN ('running', 'waiting_for_documents');

COMMIT;
