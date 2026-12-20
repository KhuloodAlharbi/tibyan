# Tibyan retrieval design

## Boundaries

Databricks handles ingestion, OCR, cleaning, chunking and document embeddings.
It supplies the populated PostgreSQL table `rag.regulation_chunks` and
processed submission pages in Azure. Database schema and index management
stay outside application startup.

| Location | Responsibility |
|---|---|
| `app/main.py`, `routes.py`, `schemas.py` | FastAPI lifecycle, HTTP contracts and safe failure messages |
| `app/workflow.py` | Separate chatbot and outsourcing workflows |
| `app/infrastructure/` | Settings, database reads, Azure storage and shared resources |
| `app/llm/` | Structured calls and the four original notebook prompts |
| `app/rag/` | Internal evidence models, repository SQL and query embeddings |
| `app/rag/retrieval/` | Semantic, article, keyword, hybrid and multi-query retrieval, plus reranking |
| `app/rag/understanding/` | Clause and requirement extraction, persistent requirements and query origins |
| `qa/search.ts` | FastAPI adapter, following chunks and PDF regions |
| `qa/answer.ts` | Answer generation and citation validation |

## Chatbot

1. The Next.js QA handler sends the original question once through
   `searchRegulations()`. Conversation history remains available to the answer
   model. The chatbot bypasses question rewriting and multi-query retrieval.
2. The adapter calls `POST /retrieve` with the question, selected regulations,
   30 candidates per method and the requested final limit (normally 10).
   The incoming abort signal is forwarded. A failed retrieval surfaces an
   error without falling back to the old search.
3. Python returns ranked passages. The adapter validates the response and
   follows ascending `final_rank`. It retains `reranker_score` and optional
   `similarity_score` separately. A keyword-only hit can rank first.
4. TypeScript reads the original metadata. For a passage ending in a colon,
   it may append up to two subsequent chunks of the same document, updating
   page end and block references. This PostgreSQL read preserves list context
   after ranking. It does not select or rerank candidates.
5. `storedFile()` resolves the original PDF name in the source blob folder.
   `toRegions()` handles array or JSON-string block references, groups boxes by
   page and preserves PDF point dimensions. The adapter accepts both
   `block_refs` and `block_refs_json`.
6. The existing answer module validates cited chunk IDs and builds numbered
   references. The QA handler serves JSON answers with citations or streams
   sources, text and completion events for the assistant. The source field
   `similarity` contains only cosine similarity or null.

## Shared ranking

Both search methods restrict candidates to current, indexable chunks and
apply optional regulation filters. The query embedding endpoint receives the
notebook instruction. Python checks dimensions and finite values, normalizes
the vector and ranks by pgvector cosine distance. Direct article lookup is
separate and returns an exact regulation/article match in document order.

BM25 preserves identifiers, removes Arabic diacritics and tatweel, filters
selected stop words and stems Arabic tokens. The approved stop-word list
keeps negation and obligation terms. Restricted searches score selected
positions with the same corpus statistics. Only positive matches contribute.

Reciprocal Rank Fusion adds `1 / (60 + rank)` for each list containing a
chunk. The hybrid stage deduplicates by chunk ID. Each nonempty query sends
its query-passage pairs to hosted Qwen3 in one ordered `dataframe_records`
batch. The endpoint owns the prompt and activation. The client requires one
probability in [0, 1] per candidate and maps predictions by input position.
Descending reranker score determines final Top-K, with chunk ID breaking
ties. The original fusion rank remains available as `rank`.

## Outsourcing compliance

`POST /compliance/retrieve` takes four processed page paths. The service
checks page quality and retains each document ID and original page numbers.
For a selected regulation it reads validated UTF-8 JSON from
`backend/.cache/requirements/<sha256-of-regulation-id>.json`. On a miss,
it extracts requirements from eligible chunks and checks citations and
quotations. Only nonempty, issue-free results are published atomically.
Invalid existing files raise an error. There is no automatic refresh.

Each submission produces clause queries and queries for applicable
requirements. Origins preserve document ID, path and the corresponding
clause or requirement ID. Only identical whitespace-normalized questions
merge across documents. Each unique query gets one hybrid search and
reranking pass. Document views share evidence and retain local origins.
Failures and timings belong to individual queries. No cross-query ranking
or compliance verdict is generated.

## Resource lifecycle

Each FastAPI worker shares one HTTP session for embeddings and reranking,
opens an Azure credential and builds BM25. Structured LLM initialization is lazy.
Python opens a read-only PostgreSQL pool before building BM25. Each worker
keeps one connection ready, grows to five and waits up to ten seconds for
a checkout. Extra idle connections expire after five minutes and connections
rotate within an hour. Each read returns its connection after commit or
rollback, before model inference. Standalone reads outside a pool scope
still close their connection. TypeScript uses its separate existing pool for
PDF continuations. Shutdown closes the Python pool, managed session and
credential and clears cached references. Each worker has its own memory
footprint. The JSON cache survives restarts when its directory is persistent.

See [README.md](README.md) for setup and example requests.
