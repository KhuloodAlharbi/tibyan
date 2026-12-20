"""Extract document-driven clauses for regulatory query construction.

Part 6 of notebooks/01_core_retrieval.ipynb uses the LLM to propose text
and verifies page references against the submitted document in Python.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from ...llm.client import ask
from ...llm.prompts import CLAUSE_PROMPT
from .models import Clause, ClauseDrafts, SubmittedDocument
from .query_builder import normalize


if TYPE_CHECKING:
    from langchain_openai import ChatOpenAI


def extract_clauses(
    document: SubmittedDocument, *, client: ChatOpenAI | None = None
) -> tuple[list[Clause], list[str]]:
    """Match each proposed clause to the first page containing its wording.

    Args:
        document: Processed submission whose page text will be sent to the LLM.
        client: Optional shared LLM client.

    Returns:
        Verified clauses in draft order and issues for unmatched drafts.

    Raises:
        ConfigurationError: If required LLM settings are missing.
        RuntimeError: If the structured LLM request fails.
    """
    text = "\n\n".join(f"[Page {p.page_number}]\n{p.content}" for p in document.pages)
    drafts = ask(ClauseDrafts, CLAUSE_PROMPT, text, client=client).clauses
    pages = {p.page_number: normalize(p.content) for p in document.pages}

    clauses: list[Clause] = []
    issues: list[str] = []
    for draft in drafts:
        wanted = normalize(draft.text)
        page = next(
            (number for number, content in pages.items() if wanted and wanted in content),
            None,
        )
        if page is None:
            issues.append(f"Clause not found word-for-word on any page: {draft.text[:80]!r}")
            continue

        # Only accepted drafts advance the document's clause numbering.
        clauses.append(
            Clause(
                clause_id=f"{document.document_id}-C{len(clauses) + 1:02d}",
                text=draft.text,
                page_number=page,
            )
        )
    return clauses, issues
