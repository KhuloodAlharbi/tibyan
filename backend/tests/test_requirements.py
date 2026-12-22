"""Offline checks of which extracted requirements are kept."""

import unittest
from types import SimpleNamespace
from unittest.mock import patch

from app.rag.understanding.models import RequirementDraft, RequirementDrafts
from app.rag.understanding.requirements import extract_requirements


def draft(source_text: str, ids: list[str]) -> RequirementDraft:
    return RequirementDraft(
        text="requirement", document_types=["contract"],
        source_text=source_text, source_chunk_ids=ids,
    )


class ExtractionTests(unittest.TestCase):
    """The model and the database are replaced."""

    def test_paraphrased_quote_is_kept_without_the_quote(self) -> None:
        chunks = [SimpleNamespace(chunk_id="C1", chunk_text="The draft contract  is submitted.")]
        drafts = RequirementDrafts(requirements=[
            draft("The draft contract is submitted.", ["C1"]),
            draft("A draft agreement is provided.", ["C1"]),
            draft("The draft contract is submitted.", ["UNKNOWN"]),
            draft("The draft contract is submitted.", []),
        ])
        module = "app.rag.understanding.requirements"
        with patch(f"{module}.fetch_regulation_chunks", return_value=chunks), \
                patch(f"{module}.ask", return_value=drafts):
            requirements, issues = extract_requirements("R")

        self.assertEqual(
            [(r.requirement_id, r.source_text) for r in requirements],
            [("REQ-01", "The draft contract is submitted."), ("REQ-02", "")],
        )
        # Only the chunk ID failures remain issues, so a clean list is cached.
        self.assertEqual(len(issues), 2)
        self.assertTrue(all("chunk IDs" in issue for issue in issues))


if __name__ == "__main__":
    unittest.main()
