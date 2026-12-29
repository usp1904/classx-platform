"""Bounded typo-tolerant term matching shared by Python RAG grader/synthesizer."""

from __future__ import annotations

import re
from typing import Iterable, Optional


def _levenshtein(left: str, right: str, max_distance: int) -> int:
    if left == right:
        return 0
    if abs(len(left) - len(right)) > max_distance:
        return max_distance + 1
    previous = list(range(len(right) + 1))
    for i, lch in enumerate(left, start=1):
        current = [i]
        row_min = i
        for j, rch in enumerate(right, start=1):
            cost = 0 if lch == rch else 1
            value = min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
            current.append(value)
            if value < row_min:
                row_min = value
        if row_min > max_distance:
            return max_distance + 1
        previous = current
    return previous[-1]


def is_fuzzy_term_match(term: str, token: str, max_distance: Optional[int] = None) -> bool:
    left = str(term or "").lower().strip()
    right = str(token or "").lower().strip()
    if len(left) < 4 or len(right) < 4:
        return False
    if left[0] != right[0]:
        return False
    limit = max_distance if max_distance is not None else (1 if max(len(left), len(right)) < 7 else 2)
    if abs(len(left) - len(right)) > limit:
        return False
    return _levenshtein(left, right, limit) <= limit


def term_matches(
    term: str,
    lower_text: str,
    collapsed_text: str,
    tokens: Optional[Iterable[str]] = None,
) -> bool:
    clean = str(term or "").lower().replace("'", "").replace("\u2019", "")
    lower = str(lower_text or "").replace("'", "").replace("\u2019", "")
    collapsed = str(collapsed_text or "").replace("'", "").replace("\u2019", "")
    if not clean:
        return False
    if clean in lower:
        return True
    if len(clean) >= 6:
        compact = clean.replace("-", "")
        if len(compact) >= 6 and compact in collapsed:
            return True
    if len(clean) >= 4:
        candidates = tokens if tokens is not None else re.findall(r"[a-z0-9]+", lower)
        for token in candidates:
            if is_fuzzy_term_match(clean, token):
                return True
    return False
