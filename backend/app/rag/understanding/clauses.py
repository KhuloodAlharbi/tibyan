"""Extract document-driven clauses for regulatory query construction.

Part 6 of notebooks/01_core_retrieval.ipynb uses the LLM to propose text
and verifies page references against the submitted document in Python.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from ...llm.client import StructuredRequestError, ask
from ...llm.prompts import CLAUSE_PROMPT
from ...infrastructure.events import event
from .models import SKIPPED_CLAUSE_KINDS, Clause, ClauseDrafts, SubmittedDocument


if TYPE_CHECKING:
    from langchain_openai import ChatOpenAI


def extract_clauses(
    document: SubmittedDocument, *, client: ChatOpenAI | None = None
) -> tuple[list[Clause], list[str], dict[str, int]]:
    """Accept semantic statements with valid source-page references.

    Args:
        document: Processed submission whose page text will be sent to the LLM.
        client: Optional shared LLM client.

    Returns:
        Candidate statements in draft order, issues for invalid source pages,
        and how many valid statements of each skipped kind were left out.

    Raises:
        ConfigurationError: If required LLM settings are missing.
        RuntimeError: If the structured LLM request fails.
    """
    text = "\n\n".join(f"[Page {p.page_number}]\n{p.content}" for p in document.pages)
    try:
        drafts = ask(ClauseDrafts, CLAUSE_PROMPT, text, client=client, stage="clause_extraction",
                     retry_unusable_once=True).clauses
    except StructuredRequestError as exc:
        # The independent requirement-driven assessment can still run. This
        # flag prevents the whole assessment from being treated as complete.
        # Fixed document type only; never emit submitted text or provider errors.
        kind = document.document_type if document.document_type in {
            "contract", "risk_assessment", "commercial_registration", "practice_license"
        } else "other"
        event("llm", "clause.extraction.failed", document_type=kind, code=exc.safe_code or "UNKNOWN")
        return [], ["CLAUSE_EXTRACTION_FAILED"], {}
    pages = {p.page_number for p in document.pages if p.content.strip()}

    clauses: list[Clause] = []
    issues: list[str] = []
    skipped: dict[str, int] = {}
    for draft in drafts:
        statement = draft.text.strip()
        references = list(dict.fromkeys(draft.page_numbers))
        if not statement or not references or any(page not in pages for page in references):
            issues.append("Extracted statement has missing or invalid source pages.")
            continue
        # Code decides, from the model's label. Not an issue: nothing is unread.
        kind = (draft.kind or "").strip().lower()
        if kind in SKIPPED_CLAUSE_KINDS:
            skipped[kind] = skipped.get(kind, 0) + 1
            continue

        # Only accepted drafts advance the document's clause numbering.
        clauses.append(
            Clause(
                clause_id=f"{document.document_id}-C{len(clauses) + 1:02d}",
                text=statement,
                page_number=references[0],
                page_numbers=references,
            )
        )
    if skipped:
        # Counts by label only, never the statements' text.
        event("llm", "clause.extraction.filtered", **skipped)
    return clauses, issues, skipped
