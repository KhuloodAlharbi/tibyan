# Tibyan RAG backend handover

**20 December 2026 · Implementation complete through Task 14 · Live validation pending**

Start with [AGENTS.md](AGENTS.md), then check the current branch and working tree.
This file describes the checkout at handover. Later user instructions and the live
code take precedence. The next useful step is to verify the two retrieval workflows
on approved data before changing ranking or performance settings.

## Current state

- Branch at handover was `feature/create-py-scritpts` (spelling as recorded by Git).
- `83b453f` contains the Python refactor and performance work. `f3f2fe5` switches
  reranking to Azure Databricks Model Serving.
- Logging changes were **uncommitted** at handover. They include edits in Python
  and TypeScript, `.gitignore`, and new files `backend/app/infrastructure/events.py`,
  `backend/logs.ts` and `backend/tests/test_logging.py`. Preserve the working tree.
  A checkout of the last commit alone may lack these changes. The user handles commits.
- Last offline checks passed 11 Python tests (6 reranking and 5 logging), TypeScript
  type checking and a temporary-file check for shared Python/Node logging. These
  checks used mocks or synthetic data. They do not establish live endpoint quality,
  end-to-end latency, PDF accuracy or successful processing of four real documents.

## Where to start reading

| Question | Entry point |
|---|---|
| What runs at startup? | [FastAPI lifespan](backend/app/main.py), [worker resources](backend/app/infrastructure/dependencies.py) |
| What does each endpoint accept and return? | [Routes](backend/app/routes.py), [Pydantic contracts](backend/app/schemas.py) |
| How do the two flows differ? | [Workflow orchestration](backend/app/workflow.py), [design notes](backend/DESIGN.md) |
| How do I send a request? | [Setup, examples and troubleshooting](backend/README.md) |
| Where are citations and highlights built? | [Search adapter](backend/qa/search.ts), [answer validation](backend/qa/answer.ts) |

Databricks owns ingestion, OCR, cleaning, chunking and document embeddings.
The backend reads existing PostgreSQL/pgvector data and processed Azure blobs.
The reference for the retrieval algorithms is `notebooks/01_core_retrieval.ipynb`.
Keep the original notebook and pipeline intact.

## Completed roadmap

Paths below are relative to `backend/app/` unless otherwise indicated.

| Task | Implemented responsibility | Main files |
|---|---|---|
| 01 | Python backend layout and runtime dependencies | `backend/requirements.txt`, package initializers |
| 02 | Central configuration, read-only PostgreSQL and safe errors | `infrastructure/config.py`, `database.py`, `errors.py` |
| 03 | Evidence models, metadata and eligible chunk reads | `rag/models.py`, `rag/repository.py` |
| 04 | Databricks query embeddings, validation and normalization | `rag/embeddings.py`, `infrastructure/databricks.py` |
| 05 | Filtered cosine search and exact article lookup | `rag/retrieval/semantic.py`, `article.py` |
| 06 | Arabic tokenization, stop words, stemming and reusable BM25 | `rag/retrieval/keyword.py` |
| 07 | Hybrid retrieval and reciprocal rank fusion (RRF) | `rag/retrieval/hybrid.py` |
| 08 | Qwen3 reranking, now hosted on Databricks | `rag/retrieval/reranker.py` |
| 09 | Structured LLM calls, prompts, processed page loading, `Page` and `SubmittedDocument` | `llm/`, `infrastructure/storage.py`, `rag/understanding/models.py` |
| 10 | Clause and regulatory requirement extraction, text normalization and source validation | `rag/understanding/clauses.py`, `requirements.py`, `normalize()` in `query_builder.py` |
| 11 | Clause and requirement queries, origins and independent per-query retrieval | `rag/understanding/query_builder.py`, `rag/retrieval/multi_query.py` |
| 12 | Shared resources, persistent requirements cache and document grouping | `infrastructure/dependencies.py`, `rag/understanding/requirement_cache.py`, `workflow.py` |
| 13 | FastAPI startup, routes, request and response contracts | `main.py`, `routes.py`, `schemas.py` |
| 14 | TypeScript integration, preserved citation and PDF behavior, documentation | `backend/qa/`, `frontend/app/api/qa/route.ts`, `frontend/app/api/qa/search/route.ts`, backend docs |

## Retrieval decisions to preserve

### Chatbot

1. The Next.js QA handler sends the **original question once** through
   `searchRegulations()` to Python `POST /retrieve`. No rewriting or multi-query
   expansion. Conversation history remains available for answer generation.
2. The TypeScript adapter requests 30 candidates per method and normally 10 final
   hits. Direct Python API defaults are 10 semantic, 10 keyword and 5 final hits.
3. TypeScript follows ascending `final_rank` and retains `reranker_score`.
   `similarity_score` is optional cosine metadata. Keyword-only hits can win.
4. For a passage ending in a colon, the adapter may attach up to two following
   chunks from the same document. Preserve source resolution, page dimensions,
   bounding boxes, block references and citation numbering. The answer module
   checks cited IDs against the supplied evidence. The chatbot never initiates
   a submitted-document compliance request.

### Outsourcing compliance (approved Option B)

1. `POST /compliance/retrieve` takes a source `regulation_id` and four distinct
   container-relative paths ending in `/pages.jsonl`. The document keys are
   `contract`, `practice_license`, `commercial_registration` and `risk_assessment`.
   Use processed pages with passing quality checks and distinct document IDs.
2. Load requirements once for the selected regulation. Extract clauses and build
   both query paths independently for each document. Apply the requirement's
   document types. Keep the outsourcing-specific prompts.
3. Merge only identical whitespace-normalized queries. Each `QueryOrigin` retains
   the document ID, path label and corresponding clause or requirement ID.
4. Run hybrid search and reranking once per unique query. Reuse evidence in all
   originating documents while keeping local origins. Never introduce semantic
   deduplication or global cross-query ranking without discussing it first.
5. Inspect document issues and individual query errors even after HTTP 200.
   The output is grouped evidence. A compliance verdict is outside this workflow.

### Shared search and ranking

- Apply `version_status = 'current'` and `metadata ->> 'indexable' = 'true'`
  before candidate selection. Both methods honor optional `regulation_ids`.
  At the Python boundary, null or omitted means all eligible regulations and
  an empty list means none. This filter is separate from the singular
  `regulation_id` used for requirements.
- BM25 runs in parallel with query embedding and semantic search. Preserve Arabic
  negation and obligation terms. Restricted BM25 scoring keeps corpus statistics.
  Exact article lookup is separate.
- Deduplicate by chunk ID and sum `1 / (60 + rank)` per contributing list.
  Preserve the fusion position as `rank`. Qwen3 determines the final order by
  descending score with chunk ID breaking ties. Apply inclusive `min_score` when
  supplied internally, then Top-K and one-based `final_rank`.
- Both model calls reuse the worker HTTP session and Databricks host and bearer
  authentication. `RERANKER_ENDPOINT` defaults to `tibyan-qwen3-reranker`.
  Send one ordered `dataframe_records` batch of query/passage pairs per nonempty
  candidate list to `/serving-endpoints/{RERANKER_ENDPOINT}/invocations`.
  Require one numeric prediction in [0, 1] per input, in input order. The endpoint
  owns the prompt and activation. Connect/read timeouts are 10/300 seconds.
  Local CrossEncoder initialization and backend Torch dependencies were removed.

## Resource lifetime and logs

- Per Python worker, a read-only PostgreSQL pool opens before BM25 construction
  (1–5 connections, 10-second checkout timeout). Reads release connections
  before inference. The worker shares a four-thread BM25 executor, HTTP session,
  Azure identity and lazy structured LLM client. TypeScript has a separate DB pool.
- BM25 is built once per worker. Restart workers after corpus changes. Automatic
  refresh is deferred.
- Requirements live in `backend/.cache/requirements/<sha256-of-regulation-id>.json`.
  A validated cache hit skips regulation chunk fetching and LLM requirement
  extraction. On a miss, validate source text and chunk IDs before atomically
  saving nonempty, issue-free output as UTF-8 JSON. Preserve IDs, document types,
  quotations and source IDs. Invalid files raise an error. Restarting does not
  refresh this cache. Discuss invalidation before removing any entry.
- FastAPI startup creates or appends to Git-ignored `backend/logs/`. Read
  `db.log` for pool activity and timings, `rag.log` for search stages and ranks,
  and `llm.log` for structured outputs, final answers, citations and fallback
  reasons. `warning.log` and `error.log` collect severity copies across categories.
  New entries use UTC and readable severity labels. Earlier JSON lines may remain.
  Outputs can contain confidential document text. Keep logs local and avoid
  sharing raw contents. Hidden reasoning is not recorded.

## Running locally on Windows

The user prefers to launch the app herself. These commands assume the existing
repo-local `virtual_env` and installed frontend dependencies. Start each terminal
at the repository root. See [backend setup](backend/README.md) for a fresh checkout.

**Terminal 1 — FastAPI**

```powershell
Set-Location .\backend
..\virtual_env\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Wait for startup and check [health](http://127.0.0.1:8000/health) and
[API docs](http://127.0.0.1:8000/docs). Health alone does not exercise hosted models.

**Terminal 2 — Next.js**

```powershell
Set-Location .\frontend
npm.cmd run dev
```

Open the [Arabic assistant](http://localhost:3000/ar/officer/assistant).
Stop each process with Ctrl+C. Python loads its runtime configuration through
`config.py` with existing process variables taking precedence. Next.js uses its
own runtime configuration. With that configured, no manual PowerShell exports
are needed. The local QA URL is `http://localhost:3000/api/qa` and Python base
URL is `http://127.0.0.1:8000`. See the backend README for setting names.

**Offline checks from the repository root**

```powershell
Push-Location .\backend
..\virtual_env\Scripts\python.exe -B -m unittest discover -s tests -p "test_*.py" -v
Pop-Location
Push-Location .\frontend
.\node_modules\.bin\tsc.cmd --noEmit --incremental false
Pop-Location
```

## Next session checklist

1. Recheck Git status and the offline checks. Keep existing user changes intact.
2. With the user running the services, compare a direct Arabic `/retrieve` call
   with the same question in the assistant. Check eligibility, optional filters,
   score order, citations, PDF regions and continuation chunks.
3. Run the [four-document example](backend/README.md#api-examples) using approved
   processed blob paths. Check that shared queries run once, each document retains
   its origins, and a second request reuses cached requirements. Use an uncached
   test regulation for a cold run if available. Do not delete a valid cache to test.
4. Compare first and subsequent request timings for embedding, semantic search,
   BM25, fusion, hosted reranking, following chunks and answer generation. Record
   evidence before recommending changes. Live latency improvements remain unmeasured.
5. Discuss later work separately — authentication and authorization, automatic
   BM25 and requirement refresh, broader request types, chatbot rewriting and
   multi-query evaluation. Keep FastAPI on loopback or a trusted network meanwhile.

## Working agreements

- Follow [AGENTS.md](AGENTS.md). Never inspect, display, edit or log credentials or
  environment file contents. Never access `private/` or `credentials.json`.
  Use synthetic data for offline checks.
- Avoid changes to schema, indexes, stored data, notebooks, ingestion and UI.
  Prior frontend approval covered only the two QA server handlers in Task 14.
- Explain plans before implementation. Discuss dependency installs, large
  downloads, new frameworks, algorithms or evaluation suites first. Work on
  the requested scope and wait for approval before starting the next task.
- Keep reports concise. Explain changed functions, inputs, outputs, flow,
  verification and remaining gaps. Do not commit, push or start services unless asked.
