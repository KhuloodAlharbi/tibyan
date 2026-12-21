"""Read processed Azure pages for document-driven regulatory retrieval.

Part 6 of notebooks/01_core_retrieval.ipynb loads a validated pages.jsonl
blob into a SubmittedDocument for downstream clause extraction.
"""

from __future__ import annotations

import json
from contextlib import ExitStack
from typing import TYPE_CHECKING

from ..rag.understanding.models import Page, SubmittedDocument

if TYPE_CHECKING:
    from azure.core.credentials import TokenCredential


def load_submitted_document(
    blob_url: str,
    request_type: str,
    document_type: str,
    *,
    credential: TokenCredential | None = None,
) -> SubmittedDocument:
    """Download one processed document and validate all pages before use.

    Args:
        blob_url: Trusted Azure Blob Storage URL for the processed pages.jsonl.
        request_type: Request context, such as outsourcing.
        document_type: Actual submitted document type, such as contract.
        credential: Optional shared Azure credential owned by the caller.

    Returns:
        The submitted document with body text in page-number order.

    Raises:
        ImportError: If Azure dependencies are unavailable.
        RuntimeError: If the blob cannot be accessed.
        ValueError: If the records are empty, malformed or failed validation.
    """
    from azure.core.exceptions import AzureError
    from azure.identity import DefaultAzureCredential
    from azure.storage.blob import BlobClient

    try:
        with ExitStack() as resources:
            if credential is None:
                credential = DefaultAzureCredential()
                resources.callback(credential.close)
            blob = BlobClient.from_blob_url(blob_url, credential=credential)
            resources.callback(blob.close)
            data = blob.download_blob().readall()
    except (AzureError, ValueError, OSError):
        raise RuntimeError("Could not read the processed document from Azure.") from None

    try:
        records = [
            json.loads(line) for line in data.decode("utf-8").splitlines() if line.strip()
        ]
        if not records:
            raise ValueError
        document_id = records[0]["document_id"]
        if any(record["document_id"] != document_id for record in records):
            raise ValueError
        # needs_review is assessed; the app tells the officer. Quarantined is not.
        if any(record["quality_status"] not in ("passed", "needs_review") for record in records):
            raise ValueError
        pages = [
            Page(page_number=record["page_number"], content=record["body_text"])
            for record in records
        ]
        return SubmittedDocument(
            document_id=document_id,
            document_type=document_type,
            request_type=request_type,
            pages=sorted(pages, key=lambda page: page.page_number),
        )
    except (KeyError, TypeError, ValueError):
        # Parsing and validation errors can include sensitive source text.
        raise ValueError("Processed document is empty, malformed or failed validation.") from None
