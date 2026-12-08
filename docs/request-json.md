
# App request record (version 1.0)

How a request submitted in the TIBYAN app lands in Azure, aligned with the team's
existing data (`raw/requests/requests.json`, `employees.json`).

- JSON Schema: [`schemas/request.v1.schema.json`](schemas/request.v1.schema.json)
- Example: [`schemas/request.v1.example.json`](schemas/request.v1.example.json)

## Rule: data in JSON, documents as files

The JSON record holds the form's structured data only. Documents never go inside it.
Each request is stored as an independent JSON file, while its supporting documents
are stored in a separate request-specific folder.

The record points to its documents folder through `submitted_document_path`.

## Where things go

```
tibyan-data/
    raw/
        requests/
            REQ-011.json
            REQ-012.json
            REQ-013.json
            submitted_documents/
                REQ-011/
                    risk_assessment.pdf
                    sla.pdf
                    compliance_statement.pdf
                    additional_01.png
                REQ-012/
                    risk_assessment.pdf
                    sla.pdf
                    compliance_statement.pdf
                REQ-013/
                    risk_assessment.pdf
                    sla.pdf
                    compliance_statement.pdf
```

- **Separate request records:** Each request is stored as an independent JSON
  file named `{request_id}.json` directly under `raw/requests/`.

- **Documents per request:** Supporting documents are stored under
  `raw/requests/submitted_documents/{request_id}/`, without an employee-level
  folder.

- **Employee identification:** The `employee_id` remains inside the JSON
  record and is not included in the storage path.

- **Fixed file names:** Tell the pipeline which document is which. The original
  file name uploaded by the employee is not needed by the pipeline.

- **Additional documents:** Optional, up to 10 files, using supported
  `.pdf`, `.png`, or `.jpg` formats.

- **Independent submissions:** Every new request must receive a unique
  request ID and a separate JSON file.

- **No overwriting:** Existing JSON records cannot be overwritten.
  The backend uses conditional writes to prevent replacing an existing
  request record.

- **JSON format:** Each request file contains one JSON object on one line,
  consistent with the existing request data format.

## Write order

1. The browser uploads the documents to
   `raw/requests/submitted_documents/{request_id}/`
   using temporary, document-specific SAS URLs.

2. The backend checks that every required document has arrived and
   validates its file type and size (maximum 10 MB).

3. The backend generates the structured request record and validates
   it against the JSON Schema.

4. The backend writes `raw/requests/{request_id}.json` **LAST**.

The creation of the request JSON file acts as a readiness signal
for the data pipeline.

The ADF storage event trigger is intended to watch for newly created
request JSON files under `raw/requests/`.

Because the record is written last, the readiness signal is generated
only after the supporting documents have been uploaded and validated.

The pipeline should process only the newly submitted request rather
than reprocessing all previously submitted requests.

## Fields

### Same as the existing `requests.json`

| Field | Example | From the app |
| --- | --- | --- |
| `request_id` | `REQ-011` | Assigned by the backend, continuing the existing sequence. |
| `employee_id` | `EMP-TEST-001` | The signed-in employee. Must exist in `employees.json`. |
| `request_title` | `Document archive cloud hosting outsourcing` | New field in the form. |
| `request_description` | free text | Service description. |
| `third_party_name` | `SecureCloud IT Services LLC` | Provider name. |
| `request_date` | `2026-12-01` | Date only, Riyadh time, like the existing records. |
| `request_status` | `Pending` | Always `Pending` when the app writes it. |
| `submitted_document_path` | `raw/requests/submitted_documents/REQ-011/` | Request-specific documents folder. Ends with `/`. |

### Added by the app

| Field | Values | Notes |
| --- | --- | --- |
| `schema_version` | `1.0` | Bump when the shape changes. |
| `source` | `TIBYAN_APP` | Tells app submissions apart from the synthetic test data. |
| `submitted_at` | `2026-12-01T14:06:40+03:00` | Full timestamp, Riyadh offset, like the source CSV. |
| `language` | `en`, `ar` | Language the employee used. The AI answers in it. |
| `service_type` | `CLOUD_HOSTING`, `IT_SERVICES`, `PAYMENT_PROCESSING`, `CUSTOMER_SUPPORT`, `OTHER` | Uppercase codes, like `department` and `employee_type`. |
| `criticality` | `LOW`, `MEDIUM`, `HIGH` | |
| `criticality_justification` | text or `null` | Required when `HIGH`. |
| `hosting_location` | `INSIDE_KSA`, `OUTSIDE_KSA` | |
| `hosting_country` | text or `null` | Required when `OUTSIDE_KSA`, otherwise `null`. |
| `processes_personal_data` | `true` / `false` | |
| `subcontractors` | list of names | Empty only when declared none. |
| `no_subcontractors_declared` | `true` / `false` | "Declared none" is different from "left empty". |

Text is UTF-8 and may be Arabic. Missing values are `null`, never `""`.

The app validates everything before writing, so its records are already clean
(trimmed, consistent case, valid formats). The cleaning step should still accept
them unchanged.

## For the ADF pipeline

The following configuration describes the intended event-driven
incremental ingestion design.

### Source dataset

- Storage container: `tibyan-data`.
- Source directory: `raw/requests/`.
- File format: JSON.
- Document form: **Document per line**.
- File naming convention: `{request_id}.json`.
- Example file: `REQ-011.json`.

### Event trigger

- Trigger type: Storage event.
- Event type: Blob created.
- Container: `tibyan-data`.
- Blob path begins with: `raw/requests/`.
- Blob path ends with: `.json`.

The pipeline must additionally validate that the event refers to a
request JSON file directly under `raw/requests/` and that its file
name matches the following pattern:

```
^REQ-[0-9]{3,}\.json$
```

Other JSON files, including the existing `requests.json` file,
must not trigger request processing.

### Incremental processing

- Pass the newly created JSON file name and folder path from
  the storage event trigger to the pipeline as parameters.

- Extract the request ID from the file name.

- Read only the newly submitted request JSON file.

- Validate the record against the JSON Schema.

- Apply the required data quality checks and transformations.

- Use `submitted_document_path` to locate the associated
  supporting documents.

- Prevent duplicate processing of the same request ID through
  an idempotency mechanism.

- Fail and report invalid records instead of silently dropping fields.

### Batch processing

If all app-generated request records need to be read at once:

- Folder path: `raw/requests/`.
- Wildcard file name: `REQ-*.json`.
- Recursive reading: Disabled.

This excludes the existing aggregate `requests.json` file and
the supporting documents stored in subdirectories.

### Example

When a new request `REQ-014` is submitted:

```
Request record:
raw/requests/REQ-014.json

Supporting documents:
raw/requests/submitted_documents/REQ-014/
```

The creation of `REQ-014.json` provides the readiness signal
for the pipeline to process `REQ-014` independently.

Previously submitted requests should not be reprocessed.

## Needs a team decision

1. **Status values.** Existing data uses `Pending`, `Completed`, `Rejected`.
   The app also needs: returned to the employee for revision, AI review
   running, approved. What does `Completed` mean: approved, or just processed?

2. **Departments.** `employees.json` uses `IT`, `RISK`, `PROCUREMENT`,
   `OPERATIONS`, `FINANCE`, `LEGAL`, `COMPLIANCE`, `HR`. The app's registration
   form uses a different list and will switch to this one.

3. **Compliance officers.** Every employee is `REQUESTER`. What
   `employee_type` do officers have (for example `REVIEWER`)?
   The app's sign-in role check needs it.

4. **Resubmission.** When an employee fixes a returned request, the
   versioning strategy must be defined for both the JSON record and its
   supporting documents. Keeping previous submissions is better for audit.

## Implementation notes

- Existing request records and supporting documents stored using the
  previous directory structure are not automatically migrated.

- Request IDs must remain unique across all employees and submissions.

- Request ID allocation must prevent collisions during concurrent
  submissions.

- The ADF trigger, parameterized ingestion, and idempotency mechanism
  must be configured and tested separately.
