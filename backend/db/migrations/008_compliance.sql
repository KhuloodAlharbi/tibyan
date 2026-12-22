BEGIN;

CREATE TABLE compliance_analysis (
  analysis_id uuid PRIMARY KEY,
  request_id text NOT NULL REFERENCES requests(request_id),
  analysis_version integer NOT NULL CHECK (analysis_version > 0),
  analysis_status text NOT NULL CHECK (analysis_status IN
    ('running', 'waiting_for_documents', 'pending_pdf', 'completed', 'failed')),
  language text NOT NULL CHECK (language IN ('ar', 'en')),
  findings jsonb CHECK (jsonb_typeof(findings) = 'array'),
  executive_summary text,
  summary_source text CHECK (summary_source IN ('llm', 'deterministic')),
  analysis_report_path text UNIQUE,
  generated_at timestamptz,
  UNIQUE (request_id, analysis_version),
  UNIQUE (request_id, analysis_id),
  CHECK (analysis_status NOT IN ('completed', 'pending_pdf') OR
    (findings IS NOT NULL AND jsonb_array_length(findings) > 0
     AND executive_summary IS NOT NULL AND summary_source IS NOT NULL AND generated_at IS NOT NULL)),
  CHECK ((analysis_status = 'completed') = (analysis_report_path IS NOT NULL))
);

CREATE UNIQUE INDEX compliance_analysis_active ON compliance_analysis (request_id)
  WHERE analysis_status IN ('running', 'waiting_for_documents', 'pending_pdf');

CREATE TABLE compliance_response (
  response_id uuid PRIMARY KEY REFERENCES request_decisions(id),
  request_id text NOT NULL REFERENCES requests(request_id),
  analysis_id uuid NOT NULL,
  decision request_status NOT NULL CHECK (decision <> 'Pending Review'),
  response_summary text NOT NULL,
  comments_path text,
  recommendations_path text,
  reviewed_at timestamptz NOT NULL,
  FOREIGN KEY (request_id, analysis_id) REFERENCES compliance_analysis(request_id, analysis_id)
);
CREATE INDEX compliance_response_analysis ON compliance_response (analysis_id, reviewed_at);
GRANT SELECT, INSERT, UPDATE ON compliance_analysis TO tibyan_team;
GRANT SELECT, INSERT ON compliance_response TO tibyan_team;

COMMIT;
