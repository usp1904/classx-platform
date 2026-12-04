from backend.rag.grounding import verify_grounded_layers

GROUNDING = [
    {
        "id": "chunk-ohm",
        "title": "Ohm law",
        "content": "Ohm law states that voltage V equals current I times resistance R at constant temperature.",
    }
]

LAYERS = {
    "coreIntuition": "Think of voltage like water pressure pushing current through a pipe.",
    "boardAnswer": "**Ohm law** links voltage and current [1 Mark]. Photosynthesis releases oxygen from chloroplasts [1 Mark].",
    "competitiveBridge": "JEE Main extends dynamic resistance dV/dI.",
    "examinersTrap": "Assuming resistance stays constant when temperature rises sharply.",
}


def test_claim_verifier_drops_sentences_without_grounding_overlap():
    verified, validation = verify_grounded_layers(LAYERS, grounding_chunks=GROUNDING, citation_chunks=[])

    assert validation["ok"] is False
    assert validation["droppedClaims"] == 1
    assert validation["droppedByReason"]["no-grounding-overlap"] == 1
    assert "Photosynthesis" not in verified["boardAnswer"]
    assert "Ohm law" in verified["boardAnswer"]


def test_claim_verifier_drops_invalid_citation_ids():
    layers = {
        **LAYERS,
        "boardAnswer": "**Ohm law** links voltage and current [S9]. SI unit of resistance is ohm [1 Mark].",
    }
    verified, validation = verify_grounded_layers(
        layers,
        grounding_chunks=GROUNDING,
        citation_chunks=[{"id": "chunk-ohm", "content": GROUNDING[0]["content"]}],
    )

    assert validation["ok"] is False
    assert validation["invalidCitations"] == ["S9"]
    assert "[S9]" not in verified["boardAnswer"]
    assert "[1 Mark]" in verified["boardAnswer"]


def test_claim_verifier_accepts_chunk_address_citations():
    layers = {
        "coreIntuition": "Voltage drives current.",
        "boardAnswer": "**Resistance** is V divided by I [chunk:chunk-ohm].",
        "competitiveBridge": "JEE bridge.",
        "examinersTrap": "Temperature dependence.",
    }
    verified, validation = verify_grounded_layers(
        layers,
        grounding_chunks=GROUNDING,
        citation_chunks=[{"id": "chunk-ohm", "content": GROUNDING[0]["content"]}],
    )

    assert validation["ok"] is True
    assert validation["invalidCitations"] == []
    assert "[chunk:chunk-ohm]" in verified["boardAnswer"]


def test_claim_verifier_keeps_layers_when_no_grounding_chunks_are_available():
    verified, validation = verify_grounded_layers(LAYERS, grounding_chunks=[], citation_chunks=[])

    assert verified == LAYERS
    assert validation["ok"] is True
    assert validation["droppedClaims"] == 0
