"""Locate an extracted quotation in its page despite harmless differences.

Mirrors backend/compliance-agent/assessment/arabic-match.ts so both services
agree on whether a statement is on its page. Differences that do not change
the meaning are ignored: diacritics, tatweel, hamza and alef forms, ى/ي, ة/ه,
Arabic-Indic digits, punctuation and spacing. The span returned is always the
page's own text, so a citation built from it stays an exact quotation.
"""

from __future__ import annotations

import unicodedata


def _is_diacritic(char: str) -> bool:
    code = ord(char)
    return 0x064B <= code <= 0x065F or code == 0x0670 or 0x06D6 <= code <= 0x06ED or code == 0x0640


def _fold_char(char: str) -> str | None:
    """The folded form of one character; None drops it."""
    if _is_diacritic(char):
        return None
    if char in "\u0623\u0625\u0622\u0671":
        return "\u0627"
    if char == "\u0649":
        return "\u064A"
    if char == "\u0629":
        return "\u0647"
    code = ord(char)
    if 0x0660 <= code <= 0x0669:
        return str(code - 0x0660)
    if 0x06F0 <= code <= 0x06F9:
        return str(code - 0x06F0)
    if char.isspace() or unicodedata.category(char)[0] in "PS":
        return " "
    return char.lower()


def fold_arabic(text: str) -> tuple[str, list[int]]:
    """Fold text for matching.

    Args:
        text: Original page or quotation text.

    Returns:
        The folded text and, for each of its characters, the index of the
        original character it came from.
    """
    chars: list[str] = []
    index: list[int] = []
    space = True
    for i, original in enumerate(text):
        for part in unicodedata.normalize("NFKC", original):
            folded = _fold_char(part)
            if folded is None:
                continue
            if folded == " ":
                if space:
                    continue
                space = True
            else:
                space = False
            chars.append(folded)
            index.append(i)
    if chars and chars[-1] == " ":
        chars.pop()
        index.pop()
    return "".join(chars), index


def find_span(page: str, quote: str) -> str | None:
    """Return the exact page text that says ``quote``, or None.

    Whole words only, so a short quotation is not found inside a longer word.
    A leading و or ف attached to the first word is allowed ("ويجوز" still
    says "يجوز").

    Args:
        page: The page's text.
        quote: The quotation to look for.

    Returns:
        The matching slice of ``page``, or None when it is not there.
    """
    needle, _ = fold_arabic(quote)
    if not needle:
        return None
    haystack, index = fold_arabic(page)
    start = haystack.find(needle)
    while start >= 0:
        end = start + len(needle)
        before = start == 0 or haystack[start - 1] == " " or (
            haystack[start - 1] in "وف" and (start == 1 or haystack[start - 2] == " ")
        )
        after = end == len(haystack) or haystack[end] == " "
        if before and after:
            return page[index[start]:index[end - 1] + 1]
        start = haystack.find(needle, start + 1)
    return None
