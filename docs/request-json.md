# App request record (`{request_id}.json`)

How a request submitted in the TIBYAN app lands in Azure. The record has the same
7 fields as the team's existing data (`raw/requests/requests.json`), and nothing else.

> **Changed (pipeline team: action needed).** Compared with the first app version:
>
> - The record is **only the 7 fields below**. Removed: `employee_id`,
>   `schema_version`, `source`, `submitted_at`, `language`, `service_type`,
>   `criticality`, `criticality_justification`, `hosting_location`,
>   `hosting_country`, `processes_personal_data`, `subcontractors`,
>   `no_subcontractors_declared`.
> - `request_status` is now one of `Pending Review`, `Needs Adjustment`,
>   `Approved`, `Rejected` (was `Pending`). The app writes `Pending Review`.
> - The documents folder is `submitted_documents/{request_id}/` (was
>   `submitted_documents/{employee_id}/{request_id}/`). The app has no accounts.
> - The record is `raw/requests/{request_id}.json`, outside the documents
>   folder (was `request.json` inside it).
> - The documents are now: contract, risk assessment, commercial registration,
>   practice license. No optional extra files.
>
> Older folders under `EMP-...` stay where they are.

- JSON Schema: [`schemas/request.v1.schema.json`](schemas/request.v1.schema.json)
- Example: [`schemas/request.v1.example.json`](schemas/request.v1.example.json)

## Rule: data in JSON, documents as files

The JSON record holds the form's data only. Documents never go inside it. They are
files in the request's folder, and the record points to that folder with
`submitted_document_path`.

## Where things go

```
tibyan-data / raw / requests /
    {request_id}.json                   <- the record, written LAST
    submitted_documents / {request_id} /
        contract.pdf                    (the agreement)
        risk_assessment.pdf
        commercial_registration.pdf
        practice_license.pdf
```

- **One documents folder per request**, so no two requests' documents mix.
- **All 4 documents are required.** Each is `.pdf`, `.png` or `.jpg`, max 10 MB.
  The file name says which document it is; the extension is the real file type.
- **One record per request** (for example `raw/requests/REQ-011.json`): one JSON
  object on one line, the same format as `requests.json`.

## Write order

1. The browser uploads the 4 documents to the request folder (temporary SAS URL,
   write only, that file only).
2. The backend checks every document is there (real type, max 10 MB).
3. The backend writes the record `raw/requests/{request_id}.json` **last**.

The ADF storage event trigger watches for `raw/requests/REQ-*.json`. Because the
record is written last, the pipeline never starts on a request with missing
documents.

## Fields

| Field                     | Example                                      | From the app                                               |
| ------------------------- | -------------------------------------------- | ---------------------------------------------------------- |
| `request_id`              | `REQ-011`                                    | Assigned by the backend, continuing the existing sequence. |
| `request_title`           | `Document archive cloud hosting outsourcing` | "Request title" in the form.                               |
| `request_description`     | free text                                    | "Request description" in the form.                         |
| `third_party_name`        | `SecureCloud IT Services LLC`                | "Provider name" in the form.                               |
| `request_date`            | `2026-12-01`                                 | Submission date, Riyadh time.                              |
| `request_status`          | `Pending Review`                             | See below.                                                 |
| `submitted_document_path` | `raw/requests/submitted_documents/REQ-011/`  | The request's folder. Ends with `/`.                       |

Text is UTF-8 and may be Arabic. Every field is required and never empty.

### `request_status`

| Value              | Meaning                                        | Set by            |
| ------------------ | ---------------------------------------------- | ----------------- |
| `Pending Review`   | Submitted, waiting for review.                 | The app           |
| `Needs Adjustment` | Sent back to the employee to fix and resubmit. | Review (to build) |
| `Approved`         | Approved.                                      | Review (to build) |
| `Rejected`         | Rejected.                                      | Review (to build) |

## For the ADF pipeline

- Source dataset: JSON, **Document form: Document per line** (same as `requests.json`).
- Trigger: storage event, Blob created, container `tibyan-data`,
  path begins with `raw/requests/REQ-`, ends with `.json`.
- Reading all app records at once (batch): wildcard path
  `raw/requests/REQ-*.json` (records from the first app version are at
  `raw/requests/submitted_documents/*/*/request.json` and have the old fields).
- Validate each record against the schema; fail and report instead of dropping fields.

## Needs a team decision

1. **Where status changes live.** When a request moves to `Needs Adjustment`,
   `Approved` or `Rejected`: rewrite the record, or keep it as submitted and
   record decisions elsewhere? Keeping it unchanged is better for audit.
2. **Resubmission.** When a returned request is fixed: overwrite the folder, or keep
   the first submission (for example `REQ-011/v2/`)?
