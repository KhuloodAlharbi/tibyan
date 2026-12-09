-- Match the database to the form and record on merge/folders-and-db:
-- no accounts (employee_id optional), the 7-field record, and the
-- statuses Pending Review and Needs Adjustment.
-- One transaction: either all of it applies, or none of it.

BEGIN;

-- No accounts: requests and drafts have no employee.
ALTER TABLE requests       ALTER COLUMN employee_id DROP NOT NULL;
ALTER TABLE request_drafts ALTER COLUMN employee_id DROP NOT NULL;

-- CHECK constraints on the columns the form no longer has.
ALTER TABLE requests
  DROP CONSTRAINT IF EXISTS high_needs_justification,
  DROP CONSTRAINT IF EXISTS outside_needs_country,
  DROP CONSTRAINT IF EXISTS subcontractors_declared,
  DROP CONSTRAINT IF EXISTS requests_service_type_check,
  DROP CONSTRAINT IF EXISTS requests_criticality_check,
  DROP CONSTRAINT IF EXISTS requests_criticality_justification_check,
  DROP CONSTRAINT IF EXISTS requests_hosting_location_check,
  DROP CONSTRAINT IF EXISTS requests_hosting_country_check,
  DROP CONSTRAINT IF EXISTS requests_language_check;

-- The columns themselves (removed from request.json).
ALTER TABLE requests
  DROP COLUMN IF EXISTS schema_version,
  DROP COLUMN IF EXISTS source,
  DROP COLUMN IF EXISTS language,
  DROP COLUMN IF EXISTS service_type,
  DROP COLUMN IF EXISTS criticality,
  DROP COLUMN IF EXISTS criticality_justification,
  DROP COLUMN IF EXISTS hosting_location,
  DROP COLUMN IF EXISTS hosting_country,
  DROP COLUMN IF EXISTS processes_personal_data,
  DROP COLUMN IF EXISTS subcontractors,
  DROP COLUMN IF EXISTS no_subcontractors_declared;

-- The new request_status values (Approved and Rejected already exist).
INSERT INTO request_statuses (status, description) VALUES
  ('Pending Review',   'Submitted, waiting for review'),
  ('Needs Adjustment', 'Sent back to the employee to fix and resubmit')
ON CONFLICT (status) DO NOTHING;

COMMIT;
