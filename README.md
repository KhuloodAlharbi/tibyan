# TIBYAN

TIBYAN is an Arabic-first regulatory compliance assistant for outsourcing requests.

An employee submits an outsourcing request with four documents:

- the contract
- the practice licence
- the commercial registration
- the risk assessment

The documents are extracted with OCR, cleaned and validated. TIBYAN then checks them against the
regulations (for example SAMA's outsourcing rules) and gives the compliance officer:

- an assessment of every requirement and contract statement, with citations to the regulation text
  and to the documents
- a chat to ask questions about the regulations or about a specific assessment
- a PDF compliance report and, on request, a PDF of suggested remediation steps
- a place to record the decision (approve, reject, needs adjustment)

The interface is available in Arabic and English.

## Data

The project data is on Google Drive: [TIBYAN data](https://drive.google.com/drive/folders/1gLV2oaZG4PfvUMs1atMOScpR7_3PZjdn)

## How it works

```text
Employee portal ──► Azure Storage (raw/)  ──► document pipeline (OCR → clean → validate)
                                                         │
                                                         ▼
                                          Azure Storage (processed/) + readiness file
                                                         │
Officer portal ◄── Next.js app + compliance agent ◄──────┘
                         │
                         ▼
                 Python retrieval service (FastAPI)
                         │
                         ▼
          PostgreSQL + pgvector (rag.regulation_chunks)
```


## Project structure

```text
tibyan/
├── frontend/                    Next.js app (run every npm command from here)
│   ├── app/                     Routes: [locale]/employee, [locale]/officer, api/
│   ├── components/              UI components (assistant, requests, regulations, ...)
│   ├── messages/                Interface text (ar.json, en.json)
│   ├── lib/  hooks/  i18n/      Client helpers, hooks, language routing
│   ├── scripts/                 Setup scripts run by npm (backend link, pdf.js, font check)
│   └── .env.example             Names of the Next.js settings
├── backend/
│   ├── app/                     Python retrieval service (FastAPI)
│   │   ├── rag/retrieval/       Semantic, keyword (BM25), hybrid and article search
│   │   ├── rag/understanding/   Requirements, clauses, queries, references
│   │   ├── infrastructure/      Settings, database, retries, logs, metrics
│   │   └── main.py              API entry point
│   ├── compliance-agent/        Compliance assessment graph, worker, chat, reports
│   ├── assistant/  qa/          Saved chats and the regulation chatbot
│   ├── requests/  regulations/  Request submission and regulation files
│   ├── azure/                   Azure Storage access
│   ├── db/migrations/           SQL migrations for the app database
│   ├── evaluation/              Offline scoring of assessments against an answer key
│   ├── tests/                   TypeScript (*.test.mjs) and Python (test_*.py) tests
│   ├── requirements.txt         Python dependencies
│   └── README.md                Detailed guide to the retrieval service
├── notebooks/
│   ├── 01_core_retrieval.ipynb           Retrieval exploration (connection, indexing, search)
│   ├── pipeline/                          Supporting-document pipeline notebooks
│   └── submitted_document_extraction/     OCR and validation of submitted documents
│       ├── 01_load_and_ocr.ipynb          Mistral OCR on the test documents
│       └── 02_explore.ipynb               Validation, cleaning and final JSONL
├── azure/functions/             Azure Function (JSON formatter)
├── docs/                        Design and API docs, request.json schema
└── .env.example                 Names of the Python service settings
```

## Requirements

- **Python 3.10 or later** (3.14 is used in development).
- **Node.js 22 or later** and npm.
- Access to the project's **PostgreSQL** database (with pgvector), **Azure Storage** account and
  **Databricks** embedding endpoint, plus an API key for the language model.
- The **Thmanyah** font files (licensed, not in Git). Download them from the official Thmanyah website and put
  the ten `.woff2` files in `frontend/app/fonts/thmanyah/`. `npm run dev` stops and lists them if any are missing.
- **Chrome or Edge** on the machine that renders the PDFs (or set `COMPLIANCE_CHROME_PATH`).
- The **Azure CLI**, signed in with `az login`, for local access to Azure Storage.

## Setup (once)

The commands below are for PowerShell on Windows. On macOS or Linux, use `source .venv/bin/activate` and `cp`.

### 1. Python virtual environment and packages

From the project root:

```powershell
python -m venv .venv                       # create the virtual environment
.\.venv\Scripts\Activate.ps1               # activate it
python -m pip install -r backend\requirements.txt
python -m pip check                        # confirms the packages fit together
```

### 2. Node packages

```powershell
cd frontend
npm ci                                     # installs from package-lock.json
cd ..
```

`npm ci` also links `backend/node_modules` to `frontend/node_modules`, so the TypeScript code in
`backend/` uses the same packages.

### 3. Settings (`.env` files)

Each process reads its own file. Copy the examples, then fill in the values (ask the team for them):

```powershell
Copy-Item .env.example backend\.env                  # Python retrieval service
Copy-Item frontend\.env.example frontend\.env.local  # Next.js app
```

- `backend/.env`: database (`PG*`), Databricks embeddings, language model, Azure Storage.
- `frontend/.env.local`: database, language model, Azure Storage, `ASSISTANT_API_URL`, `TIBYAN_RETRIEVAL_URL`,
  and the optional `COMPLIANCE_*` settings (for example `COMPLIANCE_WORKER_ENABLED`).

Both files are git-ignored. Never commit them, and never put real values in the `.env.example` files.
The settings are explained in [backend/README.md](backend/README.md) and [docs/azure-setup.md](docs/azure-setup.md).

### 4. Database

The app's tables are created by the SQL files in [backend/db/migrations/](backend/db/migrations/), applied in
number order. The shared database is already set up. Apply a new migration only after agreeing it with the team.

## Running

Start the Python service first, then the Next.js app, each in its own terminal.

### Terminal 1: Python retrieval service

```powershell
.\.venv\Scripts\Activate.ps1
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```



### Terminal 2: Next.js app

```powershell
cd frontend
npm run dev
```

Then open:

- Home page: <http://localhost:3000>
- Employee requests: <http://localhost:3000/ar/employee/requests>
- Officer dashboard: <http://localhost:3000/ar/officer/dashboard>
- Officer assistant: <http://localhost:3000/ar/officer/assistant>

Replace `ar` with `en` for English. Stop either process with Ctrl+C.

The automatic compliance assessment runs only when `COMPLIANCE_WORKER_ENABLED=true` is set in
`frontend/.env.local`. It makes paid model calls.



## Notebooks

The notebooks are for exploration. The code they led to lives in `backend/`.

- `notebooks/01_core_retrieval.ipynb`: database connection, indexing decisions and search.
- `notebooks/submitted_document_extraction/`: OCR (Mistral) and validation of submitted documents.
  - Put the test documents in `notebook/data/input/` and the Mistral key in `notebook/.env`, at the project
    root. That `notebook/` folder is git-ignored, so documents, OCR output and keys are never committed.
  - The OCR cell sends documents to Mistral (a paid call). Run it only for documents approved for that.

Run them in the project's virtual environment (select `.venv` as the kernel in VS Code).

## Docker (optional)

From the project root:

```powershell
docker build -t tibyan-backend backend
docker build -f frontend/Dockerfile -t tibyan-frontend .
```

Settings are passed to the containers as environment variables. The `.env` files are never copied into
the images.

## Documentation

- [backend/README.md](backend/README.md): running the retrieval service, settings, API examples, troubleshooting
- [backend/DESIGN.md](backend/DESIGN.md): retrieval design and cache behaviour
- [docs/backend.md](docs/backend.md): what each backend file does
- [docs/azure-setup.md](docs/azure-setup.md): Azure Storage and database access
- [docs/assistant-api.md](docs/assistant-api.md): the assistant API contract
- [docs/request-json.md](docs/request-json.md): the submitted request record

## License

See [LICENSE.md](LICENSE.md).
