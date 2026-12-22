"""Export one saved compliance assessment for offline scoring. Read-only.

Run from backend/ (Rahaf runs it herself):
    ..\\virtual_env\\Scripts\\python.exe -m evaluation.export_run REQ-048 1

What it reads, and nothing else:
  1. One row of compliance_analysis (findings, assessment_context, status).
  2. The pipeline's readiness files for the request in Azure Storage, to find the
     one whose file hashes match the version's saved input_identity.
  3. The four processed pages.jsonl files that readiness file names.
  4. A per-regulation summary of rag.regulation_chunks: IDs, titles, article
     numbers and chunk counts. No chunk text.

It writes one local JSON (git-ignored, contains document text) and prints counts
only. It never writes to the database or to storage, and never calls a model.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

from app.infrastructure.config import BACKEND_DIR, load_runtime_environment
from app.infrastructure.database import fetch_all
from app.infrastructure.storage import load_submitted_document
from app.rag.repository import ELIGIBLE_SQL

SLOTS = ("contract", "risk_assessment", "commercial_registration", "practice_license")
# Same root as backend/azure/storage.ts (EXTRACTED_ROOT).
EXTRACTED_ROOT = "processed/requests/submitted_documents/"
REQUEST_ID = re.compile(r"^REQ-\d+$")
RUNS_DIR = BACKEND_DIR / "evaluation" / "runs"

ANALYSIS_SQL = """
SELECT analysis_id::text, analysis_status, language, findings, assessment_context,
       input_identity, created_at, generated_at
FROM compliance_analysis
WHERE request_id = %(request_id)s AND analysis_version = %(version)s
"""

# Catalog-style summary used to check that the outsourcing rules and their
# articles are indexed. Titles and numbers only, never chunk_text.
CORPUS_SQL = f"""
SELECT regulation_id, regulation_title_ar, regulation_title_en,
       count(*) AS chunks,
       count(*) FILTER (WHERE {ELIGIBLE_SQL}) AS eligible_chunks,
       count(*) FILTER (WHERE coalesce(article_number, '') = '') AS chunks_without_article,
       array_agg(DISTINCT article_number) FILTER (WHERE coalesce(article_number, '') <> '')
         AS article_numbers
FROM rag.regulation_chunks
GROUP BY regulation_id, regulation_title_ar, regulation_title_en
ORDER BY regulation_id
"""


def identity_of(marker: dict[str, Any]) -> str:
    """Fingerprint of a readiness file, computed exactly like readiness.ts."""
    by_slot = {document["slot"]: document for document in marker["documents"]}
    joined = "\n".join(f"{slot}:{by_slot[slot]['file_sha256']}" for slot in SLOTS)
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()


def find_readiness(container: Any, request_id: str, identity: str | None) -> dict[str, Any]:
    """Pick the readiness file this version was assessed from.

    The newest file is the fallback when the version saved no identity; the
    output says which rule was used.
    """
    markers = []
    for item in container.list_blobs(name_starts_with=f"{EXTRACTED_ROOT}{request_id}/readiness/"):
        if not item.name.endswith("/request_readiness.json"):
            continue
        marker = json.loads(container.get_blob_client(item.name).download_blob().readall())
        if marker.get("status") != "ready" or marker.get("request_id") != request_id:
            continue
        markers.append((item.last_modified, item.name, marker))
    if not markers:
        raise SystemExit("No 'ready' readiness file found for this request.")
    markers.sort(key=lambda entry: (entry[0], entry[1]))

    matching = [entry for entry in markers if identity and identity_of(entry[2]) == identity]
    chosen, rule = (matching[-1], "input_identity") if matching else (markers[-1], "newest")
    if identity and not matching:
        print("Warning: no readiness file matches the saved input_identity; using the newest.")
    return {"path": chosen[1], "selected_by": rule, "marker": chosen[2]}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("request_id")
    parser.add_argument("version", type=int)
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args()
    if not REQUEST_ID.match(args.request_id) or args.version < 1:
        raise SystemExit("Expected a request ID like REQ-048 and a positive version.")

    load_runtime_environment()
    rows = fetch_all(ANALYSIS_SQL, {"request_id": args.request_id, "version": args.version})
    if not rows:
        raise SystemExit("No such analysis version.")
    analysis = rows[0]

    from azure.identity import DefaultAzureCredential
    from azure.storage.blob import ContainerClient

    account = os.environ["AZURE_STORAGE_ACCOUNT"]
    container_name = os.environ["AZURE_STORAGE_CONTAINER"]
    base = f"https://{account}.blob.core.windows.net/{container_name}"
    credential = DefaultAzureCredential()
    try:
        container = ContainerClient.from_container_url(base, credential=credential)
        readiness = find_readiness(container, args.request_id, analysis["input_identity"])
        documents = {}
        for entry in readiness["marker"]["documents"]:
            document = load_submitted_document(
                f"{base}/{quote(entry['output_path'])}", "outsourcing", entry["slot"],
                credential=credential,
            )
            documents[entry["slot"]] = document.model_dump()
    finally:
        credential.close()

    corpus = fetch_all(CORPUS_SQL)
    export = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "request_id": args.request_id,
        "analysis_version": args.version,
        "analysis": analysis,
        "readiness": {"path": readiness["path"], "selected_by": readiness["selected_by"]},
        "documents": documents,
        "corpus": corpus,
    }
    out = args.out or RUNS_DIR / f"{args.request_id}_v{args.version}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(export, ensure_ascii=False, indent=1, default=str), encoding="utf-8")

    findings = analysis["findings"] or []
    print(f"Status: {analysis['analysis_status']} | findings: {len(findings)}")
    print(f"Readiness file chosen by: {readiness['selected_by']}")
    for slot, document in documents.items():
        print(f"  {slot}: {len(document['pages'])} pages")
    print(f"Regulations in corpus: {len(corpus)}")
    print(f"Wrote {out}")


if __name__ == "__main__":
    sys.exit(main())
