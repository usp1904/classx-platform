"""Post-generation grounding and citation verification for the Python RAG path."""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

from .analyzer import STOP_WORDS

LAYER_KEYS = ("coreIntuition", "boardAnswer", "competitiveBridge", "examinersTrap")
PLACEHOLDER = "Insufficient grounded support for this section."
CITATION_RE = re.compile(r"\[(S(\d+)|chunk:([^\]]+)|source:([^\]]+))\]", re.I)
SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9*\"'(])")
TERM_RE = re.compile(r"[a-z0-9]+(?:[-'][a-z0-9]+)*")

EXTRA_STOP_WORDS = {
    "be", "been", "being", "it", "its", "this", "that", "these", "those", "as",
    "from", "into", "under", "between", "about", "also", "should", "would",
    "could", "might", "must", "will", "shall", "there", "their", "them", "they",
    "you", "your", "our", "we", "me", "my", "one", "two", "three", "like",
    "such", "using", "used", "use", "make", "makes", "made", "give", "gives",
    "given", "show", "shows", "shown", "state", "states", "stated", "write",
    "writes", "explain", "explains", "describe", "describes", "think", "imagine",
    "picture", "everyday", "simple", "example", "examples", "clearly",
    "qualifying", "condition", "conditions", "conclude", "including",
    "involving", "related", "avoid", "omitting", "correct", "answer", "question",
    "chapter", "class", "board", "exam", "marks", "mark", "marking", "scheme",
    "foundation", "bridge", "jee", "neet", "upsc", "dsc", "main", "cbse",
    "ncert", "sqp", "textbook", "exemplar", "activity", "exercise", "section",
    "support", "grounded",
}


def _content_terms(text: str) -> List[str]:
    cleaned = CITATION_RE.sub(" ", str(text or "")).lower()
    terms = TERM_RE.findall(cleaned)
    return [
        term for term in terms
        if (len(term) >= 3 or term.isdigit()) and term not in STOP_WORDS and term not in EXTRA_STOP_WORDS
    ]


def _chunk_id(chunk: Dict[str, Any]) -> str:
    return str(chunk.get("id") or chunk.get("chunkId") or "").strip()


def _citation_targets(sentence: str) -> Tuple[bool, List[Dict[str, Any]]]:
    targets: List[Dict[str, Any]] = []
    has_citation = False
    for match in CITATION_RE.finditer(sentence):
        has_citation = True
        if match.group(2):
            targets.append({"kind": "source-index", "index": int(match.group(2))})
        elif match.group(3):
            targets.append({"kind": "chunk", "id": match.group(3).strip()})
        elif match.group(4):
            targets.append({"kind": "chunk", "id": match.group(4).strip()})
    return has_citation, targets


def _valid_citation(target: Dict[str, Any], citation_ids: set[str], citation_chunks: List[Dict[str, Any]]) -> bool:
    if target["kind"] == "chunk":
        return target["id"] in citation_ids
    index = target["index"] - 1
    if index < 0 or index >= len(citation_chunks):
        return False
    return _chunk_id(citation_chunks[index]) in citation_ids


def verify_grounded_layers(
    layers: Dict[str, Any],
    grounding_chunks: Optional[List[Dict[str, Any]]] = None,
    citation_chunks: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[Dict[str, str], Dict[str, Any]]:
    grounding_chunks = grounding_chunks or []
    citation_chunks = citation_chunks or []
    output: Dict[str, str] = {}
    dropped: List[Dict[str, str]] = []
    invalid_citations: List[str] = []
    checked_claims = 0
    supported_claims = 0

    grounding_terms: set[str] = set()
    for chunk in grounding_chunks:
        grounding_terms.update(
            _content_terms(f"{chunk.get('title', '')} {chunk.get('text') or chunk.get('content') or ''}")
        )
    citation_ids = {_chunk_id(chunk) for chunk in citation_chunks if _chunk_id(chunk)}
    can_check_grounding = bool(grounding_terms)

    for key in LAYER_KEYS:
        original = str(layers.get(key) or "")
        if not original.strip():
            output[key] = original
            continue

        kept_lines: List[str] = []
        for line in original.splitlines():
            kept_sentences: List[str] = []
            for sentence in SENTENCE_SPLIT_RE.split(line.strip()):
                sentence = sentence.strip()
                if not sentence:
                    continue
                checked_claims += 1
                has_citation, targets = _citation_targets(sentence)
                invalid = [
                    target for target in targets
                    if not _valid_citation(target, citation_ids, citation_chunks)
                ]
                if invalid:
                    invalid_citations.extend(
                        str(target.get("id") or f"S{target.get('index')}") for target in invalid
                    )
                    dropped.append({"layer": key, "reason": "invalid-citation"})
                    continue

                if has_citation:
                    supported_claims += 1
                    kept_sentences.append(sentence)
                    continue

                terms = _content_terms(sentence)
                if not can_check_grounding or not terms or any(term in grounding_terms for term in terms):
                    supported_claims += 1
                    kept_sentences.append(sentence)
                else:
                    dropped.append({"layer": key, "reason": "no-grounding-overlap"})

            if kept_sentences:
                kept_lines.append(" ".join(kept_sentences))

        filtered = "\n".join(kept_lines).strip()
        output[key] = filtered or PLACEHOLDER

    dropped_by_reason: Dict[str, int] = {}
    for item in dropped:
        dropped_by_reason[item["reason"]] = dropped_by_reason.get(item["reason"], 0) + 1

    validation = {
        "ok": not dropped,
        "checkedClaims": checked_claims,
        "supportedClaims": supported_claims,
        "droppedClaims": len(dropped),
        "invalidCitations": sorted(set(invalid_citations)),
        "droppedByReason": dropped_by_reason,
    }
    return output, validation
