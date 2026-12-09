BEGIN;
UPDATE requests SET request_status = 'Pending Review' WHERE request_status = 'Pending';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM requests
             WHERE request_status NOT IN ('Pending Review','Needs Adjustment','Approved','Rejected')) THEN
    RAISE EXCEPTION 'Unknown request_status values, fix them first';
  END IF;
END $$;
DROP TABLE request_status_history;
DROP TABLE request_documents;
DROP TABLE request_statuses CASCADE;
CREATE TYPE request_status AS ENUM ('Pending Review','Needs Adjustment','Approved','Rejected');
ALTER TABLE requests ALTER COLUMN request_status DROP DEFAULT;
ALTER TABLE requests
  ALTER COLUMN request_status TYPE request_status USING request_status::request_status;
COMMIT;
