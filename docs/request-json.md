# App request record (version 1.0)

How a request submitted in the TIBYAN app lands in Azure, aligned with the team's
existing data (`raw/requests/requests.json`, `employees.json`).

- JSON Schema: [`schemas/request.v1.schema.json`](schemas/request.v1.schema.json)
- Example: [`schemas/request.v1.example.json`](schemas/request.v1.example.json)

## Rule: data in JSON, documents as files

The JSON record holds the form's structured data only. Documents never go inside it.
They are files in the request's folder, and the record points to that folder with
`submitted_document_path`, the same way the existing records do.

## Where things go

```
tibyan-data / raw / requests /
    submitted_documents / {employee_id} / {request_id} /
        risk_assessment.pdf
        sla.pdf
        compliance_statement.pdf
        additional_01.png            (optional, up to 10; .pdf .png or .jpg)
        request.json                 <- the record, written LAST
```

- **Change from today:** documents go in a folder **per request**, inside the
  employee's folder. Today the path is per employee
  (`submitted_documents/EMP-TEST-001/`), so REQ-001 and REQ-010 share one folder and
  their documents mix.
- **Fixed file names** tell the pipeline which document is which. The original file
  name the employee uploaded is not needed by the pipeline.
- **The record sits with its documents:** one `request.json` per request folder, one
  JSON object on one line, the same format as `requests.json`. Everything about a
  request is in one place, and no two submissions ever write to the same file.

## Write order

1. The browser uploads the documents to the request folder (temporary SAS URL, write
   only, that folder only).
2. The backend checks every required document is there (real type, max 10 MB).
3. The backend writes `request.json` in the same folder **last**.

The ADF storage event trigger watches for `request.json` files under
`raw/requests/submitted_documents/`. Because the record is written last, the pipeline never starts on a request
with missing documents.

## Fields

### Same as the existing `requests.json`

| Field | Example | From the app |
| --- | --- | --- |
| `request_id` | `REQ-011` | Assigned by the backend, continuing the existing sequence. |
| `employee_id` | `EMP-TEST-001` | The signed-in employee. Must exist in `employees.json`. |
| `request_title` | `Document archive cloud hosting outsourcing` | **New field in the form** (the form has no title today). |
| `request_description` | free text | Service description. |
| `third_party_name` | `SecureCloud IT Services LLC` | Provider name. |
| `request_date` | `2026-12-01` | Date only, Riyadh time, like the existing records. |
| `request_status` | `Pending` | Always `Pending` when the app writes it. |
| `submitted_document_path` | `raw/requests/submitted_documents/EMP-TEST-001/REQ-011/` | Ends with `/`. |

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
(trimmed, consistent case, valid formats). The cleaning step should still accept them
unchanged.

## For the ADF pipeline

- Source dataset: JSON, **Document form: Document per line** (same as `requests.json`).
- Trigger: storage event, Blob created, container `tibyan-data`,
  path begins with `raw/requests/submitted_documents/`, ends with `/request.json`.
- Reading all app records at once (batch): wildcard path
  `raw/requests/submitted_documents/*/*/request.json`.
- Validate each record against the schema; fail and report instead of dropping fields.

## Needs a team decision

1. **Status values.** Existing data uses `Pending`, `Completed`, `Rejected`. The app
   also needs: returned to the employee for revision, AI review running, approved.
   What does `Completed` mean: approved, or just processed?
2. **Departments.** `employees.json` uses `IT`, `RISK`, `PROCUREMENT`, `OPERATIONS`,
   `FINANCE`, `LEGAL`, `COMPLIANCE`, `HR`. The app's registration form uses a different
   list and will switch to this one.
3. **Compliance officers.** Every employee is `REQUESTER`. What `employee_type` do
   officers have (for example `REVIEWER`)? The app's sign-in role check needs it.
4. **Resubmission.** When an employee fixes a returned request: overwrite the folder,
   or keep the first submission (for example `REQ-011/v2/`)? Keeping it is better for
   audit.
