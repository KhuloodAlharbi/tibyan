# Running Tibyan retrieval

The Next.js server handles the assistant UI, answers, citations and PDFs. It
calls a separate Python FastAPI service for evidence. Start Python first.
The compliance workflow is available through FastAPI. The chatbot route does
not submit compliance requests.

## Prerequisites

- A Python interpreter with wheels for the packages in requirements.txt.
  The code uses Python 3.10+ syntax. The repository's full dependency set still
  needs a live installation check. Use a dedicated environment.
- Node.js and npm for the existing Next.js project. Node 24 is available on
  the development machine. The frontend predev script checks the ten licensed
  font files in `frontend/app/fonts/thmanyah/`.
- Read access to the existing PostgreSQL database with pgvector and populated
  `rag.regulation_chunks` and enough memory for the BM25 corpus.
- Permission to invoke both Databricks serving endpoints for query embeddings
  and Qwen3 reranking. The Python service needs no local model download.

## Configuration

FastAPI loads the optional `backend/.env` at startup before initializing shared
resources. Existing process variables take precedence, including empty values.
The path is independent of the working directory. Restart the Python worker
after configuration changes. Next.js configuration remains separate.
Never commit secrets.

| Process | Names | Purpose |
|---|---|---|
| Both | `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Regulatory reads and TypeScript following-chunk lookups. Python requires a password and verified TLS. Port defaults to 5432. |
| Python | `DATABRICKS_HOST`, `DATABRICKS_TOKEN`, `EMBEDDING_ENDPOINT`, `EMBEDDING_DIMS` | Query embeddings compatible with the indexed chunks |
| Python | `RERANKER_ENDPOINT` | Optional endpoint name, defaults to `tibyan-qwen3-reranker` in the same workspace with the same authentication |
| Both | `LLM_API_KEY`, `LLM_MODEL` | Next.js answer generation and Python compliance extraction and query generation |
| Next.js | `LLM_BASE_URL` | Optional OpenAI-compatible answer endpoint |
| Both | `AZURE_STORAGE_ACCOUNT`, `AZURE_STORAGE_CONTAINER` | PDF access and processed pages. Use the appropriate container for each process. |
| Next.js | `ASSISTANT_API_URL` | Set to `http://localhost:3000/api/qa` for the local assistant |
| Next.js | `TIBYAN_RETRIEVAL_URL` | Python base URL, default `http://127.0.0.1:8000` |

Use an authorized Azure identity for blob reads. For local Azure CLI
authentication, sign in with `az login` if needed. The Python service has no
application-level authorization yet. Keep it on loopback or a trusted private
network and only use submissions approved for external model processing.

## Terminal 1 — Python

From PowerShell at the repository root, run the setup commands once.
The virtual environment below lives outside the checkout.

```powershell
python -m venv "$HOME\venvs\tibyan"
& "$HOME\venvs\tibyan\Scripts\python.exe" -m pip install -r .\backend\requirements.txt
& "$HOME\venvs\tibyan\Scripts\python.exe" -m pip check
```

Start the API from the repository root on each run.

```powershell
Set-Location .\backend
& "$HOME\venvs\tibyan\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Wait for application startup to complete. The worker loads eligible chunks
and builds BM25. Keep this terminal open. The first search with candidates
may wait for a Databricks cold start. The reranker uses a 10-second connect
timeout and a 300-second read timeout.
Check [health](http://127.0.0.1:8000/health) or [interactive API docs](http://127.0.0.1:8000/docs).

## Terminal 2 — Next.js

From a new PowerShell terminal at the repository root, run `npm.cmd ci`
inside `frontend` only for a fresh checkout without installed dependencies.

```powershell
Set-Location .\frontend
$env:ASSISTANT_API_URL = "http://localhost:3000/api/qa"
$env:TIBYAN_RETRIEVAL_URL = "http://127.0.0.1:8000"
npm.cmd run dev
```

Open [the Arabic assistant](http://localhost:3000/ar/officer/assistant) or
[the English assistant](http://localhost:3000/en/officer/assistant). If Next.js
uses a different port, update the assistant URL and restart Next.js. Stop
each process with Ctrl+C.

## API examples

Use the FastAPI docs or run this from a separate PowerShell terminal.

```powershell
$body = @{ question = "ما متطلبات حماية البيانات؟"; top_k = 5 } | ConvertTo-Json
Invoke-RestMethod -Uri http://127.0.0.1:8000/retrieve -Method Post -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes($body))
```

For the full answer and citation path, send the same question as JSON to
`POST http://localhost:3000/api/qa`. For retrieval with PDF regions alone,
use the development-only `GET /api/qa/search?q=...&k=6`. The old cosine
threshold argument and `QA_MIN_SCORE` no longer control chatbot ranking.

For `POST /compliance/retrieve`, replace these example paths with four distinct
processed blobs relative to the configured container. The inputs are validated
pages produced by the existing pipeline.

```json
{
  "regulation_id": "SAMA-OUTSOURCING-REQUIRED-DOCUMENTS",
  "documents": {
    "contract": "processed/contract/pages.jsonl",
    "practice_license": "processed/license/pages.jsonl",
    "commercial_registration": "processed/registration/pages.jsonl",
    "risk_assessment": "processed/risk/pages.jsonl"
  },
  "regulation_ids": null,
  "semantic_k": 10,
  "keyword_k": 10,
  "top_k": 5
}
```

`regulation_id` supplies requirements. Optional `regulation_ids` scopes evidence
searches. Omit the latter for all eligible regulations. An empty array matches
none at the Python boundary. Inspect document issues and per-query errors even
when the overall response is successful.

## Troubleshooting

| Symptom | Check |
|---|---|
| API unavailable during startup | Verify Python environment, PostgreSQL TLS, permissions and memory. Start with one worker. |
| Assistant disconnected | Confirm the Next.js process has the local QA URL and restart it after setting the URL. |
| QA returns 502 | Check Python health, try /retrieve, then check the TypeScript answer provider and database access for continuations. |
| Compliance returns 422 | Check distinct paths, document IDs, page records and passed quality status. |
| Missing highlights | Check source file names, document IDs, chunk indices and block references with page dimensions. |
| Stale data | Restart the worker to rebuild BM25. Requirements JSON persists separately. Review the relevant entry before manually retiring stale or invalid cache data. |

See [DESIGN.md](DESIGN.md) for ownership, ranking and cache behavior.
