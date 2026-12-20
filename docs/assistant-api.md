# Assistant API

What the API behind Ask TIBYAN (`/officer/assistant`) receives and returns.

## Connect it

Set these in `frontend/.env.local` and restart the app:

```
ASSISTANT_API_URL=https://your-api/ask
ASSISTANT_API_KEY=        # optional, sent as "Authorization: Bearer ..."
```

Without a URL the page says the assistant isn't connected. The browser only calls `/api/assistant` in this app, so the URL and key never leave the server.

## Request

`POST` as `multipart/form-data`:

- `ask`: the question, as JSON (below).
- `file`: the attached document, if there is one. PDF, PNG or JPG, up to 10 MB. It is sent again with every question in the conversation, so the API doesn't need to keep it.

```json
{
  "question": "Can a provider use subcontractors?",
  "history": [
    { "role": "user", "content": "..." },
    { "role": "assistant", "content": "..." }
  ],
  "language": "en",
  "request_id": "REQ-021",
  "regulation_ids": ["SAMA-CYBER-SECURITY-FRAMEWORK"],
  "documents": ["REQ-021/contract"]
}
```

- `history`: the last 10 messages at most, oldest first, without the current question.
- `language`: `en` or `ar`, the language to answer in.
- `request_id`: the request the officer chose, or `null`.
- `documents`: the request's documents the officer put in the chat, as `{request_id}/{stored name}`. The API reads them from storage.
- `regulation_ids`: search only these, or `null` for all. From `rag.regulation_chunks.regulation_id`.

## Response

Stream one JSON object per line (`application/x-ndjson`), or the same objects as server-sent events (`data: {...}`):

```
{"type":"sources","sources":[{"chunk_id":"...","regulation_id":"...","chunk_text":"..."}]}
{"type":"highlights","highlights":[{"page_number":12,"text":"...","status":"needs-review"}]}
{"type":"text","text":"Only with the bank's "}
{"type":"text","text":"**written approval** [1]."}
{"type":"done"}
```

- Send `sources` once, before the text, best match first. `[1]` in the text points to the first source, and `[1, 3]` to two of them.
- Send `highlights` when a document was attached. `[D1]` in the text points to the first one.
- In a highlight, `document` is the request document it is in (as in `documents`), or `null` for the attached file.
- Always end with `done`. If the stream closes without it, the page says the answer may be incomplete.
- If something fails, send `{"type":"error"}`, or return an HTTP error.
- Text can use Markdown headings, bold, and numbered or bulleted lists. Tables and code blocks are shown as plain text.

An API that doesn't stream can return `application/json` instead: `{"answer": "...", "sources": [...], "highlights": [...]}`.

## Highlighting the document

The page shows the document the user sent, with these parts marked. The file itself is never changed.

| Field         | Needed | Used for                                                                                                         |
| ------------- | ------ | ---------------------------------------------------------------------------------------------------------------- |
| `page_number` | Yes    | The page, starting at 1 (`Clause.page_number` in the notebook)                                                   |
| `text`        | Yes    | The words exactly as in the document (`Clause.text`)                                                             |
| `boxes`       | No     | Where they are: a list of `[left, top, right, bottom]`, each from 0 to 1 of the page, measured from the top left |
| `status`      | No     | Color: `compliant`, `needs-review` or `non-compliant`                                                            |
| `note`        | No     | Why it matters, in the answer's language                                                                         |

The page first searches the PDF for `text`, ignoring spaces, diacritics and letter variants, and marks the exact words. If they aren't found it marks `boxes`. Scanned PDFs and images have no text to search, so they need `boxes` (for example from OCR).

## Source fields

The passage fields returned by hybrid retrieval. Extra fields are ignored.

| Field                             | Needed | Used for                                                             |
| --------------------------------- | ------ | -------------------------------------------------------------------- |
| `chunk_id`, `regulation_id`       | Yes    | Identity, and the map                                                |
| `chunk_text`                      | Yes    | The passage                                                          |
| `regulation_title_ar`             | No     | Title (falls back to `regulation_id`)                                |
| `article_label`, `article_number` | No     | Article name                                                         |
| `page_start`, `page_end`          | No     | Pages                                                                |
| `official_source_url`             | No     | Link to the official text                                            |
| `rrf_score`                       | No     | Reciprocal rank fusion score                                         |
| `quote`                           | No     | Exact words from `chunk_text` to highlight. Not in the notebook yet. |

The contract is checked by `backend/assistant/types.ts`.
