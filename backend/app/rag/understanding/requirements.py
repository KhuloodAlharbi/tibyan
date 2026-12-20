"""Extract regulation-driven requirements for regulatory query construction.

Part 6 of notebooks/01_core_retrieval.ipynb checks each LLM quotation against
the eligible chunks returned by the regulatory repository.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from ...llm.client import ask
from ...llm.prompts import REQUIREMENT_PROMPT
from ..repository import fetch_regulation_chunks
from .models import RegulatoryRequirement, RequirementDrafts
from .query_builder import normalize


if TYPE_CHECKING:
    from langchain_openai import ChatOpenAI


def extract_requirements(
    regulation_id: str, *, client: ChatOpenAI | None = None,
) -> tuple[list[RegulatoryRequirement], list[str]]:
    """Verify the cited chunk IDs and source wording for each proposed obligation.

    Args:
        regulation_id: Exact identifier of the regulation to read.
        client: Optional shared LLM client.

    Returns:
        Accepted requirements in draft order and issues for invalid citations.

    Raises:
        ConfigurationError: If required database or LLM settings are missing.
        DatabaseConnectionError: If PostgreSQL cannot be reached.
        DatabaseQueryError: If the regulation query fails.
        RuntimeError: If the structured LLM request fails.
    """
    chunks = fetch_regulation_chunks(regulation_id)
    if not chunks:
        return [], ["No eligible regulation chunks found."]
    texts = {c.chunk_id: normalize(c.chunk_text) for c in chunks}
    listing = "\n\n".join(f"[{c.chunk_id}]\n{c.chunk_text}" for c in chunks)
    drafts = ask(RequirementDrafts, REQUIREMENT_PROMPT, listing, client=client).requirements

    requirements: list[RegulatoryRequirement] = []
    issues: list[str] = []
    for draft in drafts:
        ids = draft.source_chunk_ids
        if not ids or any(chunk_id not in texts for chunk_id in ids):
            issues.append(f"Requirement cites unknown or no chunk IDs {ids}: {draft.text[:80]!r}")
            continue

        # A quotation may span several chunks in the order cited by the draft.
        cited_text = " ".join(texts[chunk_id] for chunk_id in ids)
        quote = normalize(draft.source_text)
        if not quote or quote not in cited_text:
            issues.append(
                f"Source text not found word-for-word in the cited chunks: {draft.source_text[:80]!r}"
            )
            continue

        requirements.append(
            RegulatoryRequirement(
                requirement_id=f"REQ-{len(requirements) + 1:02d}",
                text=draft.text,
                document_types=draft.document_types or ["other"],
                source_text=draft.source_text,
                source_chunk_ids=ids,
            )
        )
    return requirements, issues
