"""Expand explicit article references in requirements into one requirement each.

A requirement such as "the contract must contain at least what is in articles
(١٨، ١٩) of the outsourcing rules" names its articles by number. Detection is a
regular expression only (decided by Rahaf, open decision #5); no model is asked.

In the outsourcing rules the "articles" are numbered paragraphs ("١٨- ...")
inside lettered sections, so the stored ``article_number`` (the section letter)
cannot find them. They are found in the chunk text instead, in document order.
The chunks come from the search index already in memory: no extra database read.
Each referenced paragraph becomes its own requirement, with the paragraph's
exact text as ``source_text`` and its own chunk(s) as sources.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Iterable

from ...infrastructure.events import event
from .arabic_match import fold_arabic
from .models import RegulatoryRequirement

_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
_ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩"

# "المادة (١٨)", "المادتين ١٨ و١٩", "المواد (١٨، ١٩، ٢٠)", "المواد من ١٨ إلى ٢٤".
_REFERENCE = re.compile(
    r"(?:المادة|المادتين|المادتان|المواد|الفقرة|الفقرتين|الفقرتان|الفقرات)\s*(?:رقم\s*)?"
    r"\(?\s*((?:من\s*)?[0-9٠-٩]{1,2}(?:\s*(?:[،,]|و|-|–|إلى|الى|حتى)\s*[0-9٠-٩]{1,2})*)\s*\)?"
)
# A numbered paragraph at the start of a line, after Markdown marks: "١٨- ...".
_PARAGRAPH = re.compile(r"(?m)^[ \t#>*|]*([0-9٠-٩]{1,2})\s*[-–]\s")
# How far after the article numbers the regulation's title is looked for.
_TITLE_WINDOW = 160
# A numbered paragraph is accepted only if its number is higher than the last
# one: a sub-list "٢-" further down the document is therefore not paragraph 2,
# and a missing or damaged number does not hide the paragraphs after it.
_MAX_REFERENCES = 30


@dataclass
class Paragraph:
    """One numbered paragraph of a regulation, with the chunks it is in."""

    number: int
    text: str
    chunk_ids: list[str] = field(default_factory=list)


def referenced_numbers(text: str) -> list[tuple[list[int], int]]:
    """Article numbers named in a text, with where each reference ends.

    Args:
        text: A requirement's text.

    Returns:
        For each reference, its numbers in order (ranges expanded) and the end
        offset of the match, used to find the regulation named after it.
    """
    found: list[tuple[list[int], int]] = []
    for match in _REFERENCE.finditer(text):
        spec = match.group(1).translate(_DIGITS)
        numbers: list[int] = []
        for part in re.split(r"\s*(?:[،,]|و(?=\s*\d))\s*", re.sub(r"^من\s*", "", spec)):
            bounds = re.split(r"\s*(?:-|–|إلى|الى|حتى)\s*", part.strip())
            values = [int(value) for value in bounds if value.isdigit()]
            if len(values) == 2 and values[0] < values[1] <= values[0] + _MAX_REFERENCES:
                numbers.extend(range(values[0], values[1] + 1))
            else:
                numbers.extend(values)
        if numbers:
            found.append((list(dict.fromkeys(numbers))[:_MAX_REFERENCES], match.end()))
    return found


def split_paragraphs(chunks: Iterable[dict[str, Any]]) -> dict[int, Paragraph]:
    """Numbered paragraphs of one regulation, keyed by number.

    Args:
        chunks: The regulation's chunk rows in document order
            (``chunk_id``, ``chunk_text``, ``article_number``).

    Returns:
        Paragraphs in the regulation's main sequence. A paragraph that runs on
        into the next chunk of the same section keeps both chunk IDs.
    """
    paragraphs: dict[int, Paragraph] = {}
    last = 0
    open_paragraph: Paragraph | None = None
    open_section: object = None
    for chunk in chunks:
        text = chunk["chunk_text"]
        section = chunk.get("article_number")
        starts = []
        for match in _PARAGRAPH.finditer(text):
            number = int(match.group(1).translate(_DIGITS))
            if number > last:
                starts.append((match.start(), number))
                last = number
        # Text before the first new paragraph continues the previous one,
        # but only within the same section.
        head_end = starts[0][0] if starts else len(text)
        head = text[:head_end].strip()
        if open_paragraph is not None and head and section is not None and section == open_section:
            open_paragraph.text = f"{open_paragraph.text}\n{head}"
            open_paragraph.chunk_ids.append(chunk["chunk_id"])
        if starts:
            open_paragraph = None
        for index, (start, number) in enumerate(starts):
            end = starts[index + 1][0] if index + 1 < len(starts) else len(text)
            paragraph = Paragraph(number, text[start:end].strip(), [chunk["chunk_id"]])
            paragraphs[number] = paragraph
            open_paragraph = paragraph
        open_section = section
    return paragraphs


def _named_regulation(tail: str, titles: dict[str, str]) -> str | None:
    """The regulation whose Arabic title appears right after a reference."""
    folded = fold_arabic(tail[:_TITLE_WINDOW])[0]
    named = [(len(title), regulation_id) for title, regulation_id in titles.items()
             if title and title in folded]
    return max(named)[1] if named else None


def _arabic(number: int) -> str:
    return "".join(_ARABIC_DIGITS[int(digit)] for digit in str(number))


def expand_references(
    requirements: list[RegulatoryRequirement], chunks: list[dict[str, Any]],
) -> tuple[list[RegulatoryRequirement], list[str]]:
    """Add one requirement per paragraph that a requirement names by number.

    Args:
        requirements: Requirements extracted from the requirements regulation.
        chunks: Every eligible chunk row, in document order (the search index's rows).

    Returns:
        The requirements with each expansion placed right after its parent,
        and issue codes for references that could not be resolved. The parent
        is kept: it still checks that the document was submitted.
    """
    # Nothing to read when no requirement names an article.
    if not any(referenced_numbers(item.text) for item in requirements):
        return requirements, []
    titles: dict[str, str] = {}
    by_regulation: dict[str, list[dict[str, Any]]] = {}
    for row in chunks:
        by_regulation.setdefault(row["regulation_id"], []).append(row)
        if row.get("regulation_title_ar"):
            titles[fold_arabic(row["regulation_title_ar"])[0]] = row["regulation_id"]
    paragraphs_of: dict[str, dict[int, Paragraph]] = {}

    expanded: list[RegulatoryRequirement] = []
    issues: list[str] = []
    counts = {"references": 0, "paragraphs": 0, "unresolved": 0}
    existing = {item.requirement_id for item in requirements}
    for requirement in requirements:
        expanded.append(requirement)
        for numbers, end in referenced_numbers(requirement.text):
            counts["references"] += 1
            regulation_id = _named_regulation(requirement.text[end:], titles)
            if regulation_id is None:
                # Never guess which regulation is meant.
                issues.append(f"REFERENCE_REGULATION_UNRESOLVED:{requirement.requirement_id}")
                counts["unresolved"] += 1
                continue
            if regulation_id not in paragraphs_of:
                paragraphs_of[regulation_id] = split_paragraphs(by_regulation.get(regulation_id, []))
            for number in numbers:
                paragraph = paragraphs_of[regulation_id].get(number)
                child_id = f"{requirement.requirement_id}.{number}"
                if paragraph is None:
                    issues.append(f"REFERENCED_PARAGRAPH_NOT_FOUND:{requirement.requirement_id}:{number}")
                    counts["unresolved"] += 1
                    continue
                if child_id in existing:
                    continue
                existing.add(child_id)
                counts["paragraphs"] += 1
                expanded.append(RegulatoryRequirement(
                    requirement_id=child_id,
                    text=f"{requirement.text}\n(المادة {_arabic(number)}) {paragraph.text}",
                    document_types=requirement.document_types,
                    source_text=paragraph.text,
                    source_chunk_ids=paragraph.chunk_ids,
                ))
    if counts["references"]:
        # Counts and codes only, never regulation text.
        event("rag", "requirement.references.expanded", **counts)
    return expanded, issues
