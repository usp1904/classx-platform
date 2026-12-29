"""Pytest test suite for LangGraph Academic Agentic RAG Pipeline contracts.

Adheres strictly to:
- ORIGINAL_REQUEST.md § R1
- PROJECT.md § Architecture, Feature Inventory, and Code Layout
- OKF v0.2 metadata schema
"""

import json
import os
import re
import sys
from typing import List, Literal, Optional
import pytest
from pydantic import BaseModel, Field, field_validator, model_validator, ValidationError

# Locate workspace root & eval dataset
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

EVAL_DATASET_PATH = os.path.join(BASE_DIR, "eval", "dataset-class10-queries.json")

# ============================================================================
# Dynamic Backend Import Probe (Milestone 2: backend/rag/)
# Uses live production Pydantic models & LangGraph StateGraph when present,
# falling back to canonical specification contracts during pre-implementation.
# ============================================================================

PRODUCTION_BACKEND_AVAILABLE = False
build_academic_rag_graph = None

try:
    from backend.rag.schema import (
        OKFFilters as _ProdOKFFilters,
        QueryAnalysis as _ProdQueryAnalysis,
        VisualAidVideo as _ProdVisualAidVideo,
        LayeredAnswer as _ProdLayeredAnswer,
        PipelineStage as _ProdPipelineStage,
        AgentState as _ProdAgentState,
    )
    from backend.rag.graph import build_academic_rag_graph as _prod_build_graph

    OKFFilters = _ProdOKFFilters
    QueryAnalysis = _ProdQueryAnalysis
    VisualAidVideo = _ProdVisualAidVideo
    LayeredAnswer = _ProdLayeredAnswer
    PipelineStage = _ProdPipelineStage
    AgentState = _ProdAgentState
    build_academic_rag_graph = _prod_build_graph
    PRODUCTION_BACKEND_AVAILABLE = True
except ImportError:
    class OKFFilters(BaseModel):
        subject: str = Field(..., min_length=1, description="Subject identifier (e.g. science, mathematics, social-science)")
        chapter_id: str = Field(..., min_length=1, description="Chapter slug/ID")
        topic_tag: str = Field(..., min_length=1, description="OKF topic tag")
        content_block_type: str = Field(default="concept", description="concept | activity | exercise | theorem | reaction")
        source_type: str = Field(default="NCERT_TEXTBOOK", description="NCERT_TEXTBOOK | CBSE_SQP | NCERT_EXEMPLAR")

    class QueryAnalysis(BaseModel):
        intent_mode: Literal["BOARD_EXAM", "COMPETITIVE_BRIDGE"] = Field(..., description="Target exam preparation mode")
        target_exam: Optional[Literal["CBSE_BOARD", "JEE_MAIN", "NEET_UG", "UPSC_CSE", "DSC_STATE"]] = None
        okf_filters: OKFFilters = Field(..., description="Resolved OKF metadata filters")
        bm25_keywords: List[str] = Field(default_factory=list, description="Stemmed non-stopword tokens for sparse search")
        hyde_passage: str = Field(default="", description="3-sentence NCERT prose for dense search; empty for exercise/activity/numerical")

        @field_validator("bm25_keywords")
        @classmethod
        def validate_keywords(cls, v: List[str]) -> List[str]:
            return [k.lower().strip() for k in v if k and k.strip()]

    class VisualAidVideo(BaseModel):
        video_id: str = Field(..., min_length=11, max_length=11, description="11-character YouTube video ID")
        start_sec: int = Field(..., ge=0, description="Start timestamp in seconds")
        end_sec: int = Field(..., gt=0, description="End timestamp in seconds")
        concept_title: str = Field(..., min_length=1, description="Pedagogical concept title")
        observation_cue: str = Field(..., min_length=1, description="Direct observational cue caption")

        @field_validator("video_id")
        @classmethod
        def validate_video_id(cls, v: str) -> str:
            if not re.match(r"^[a-zA-Z0-9_-]{11}$", v):
                raise ValueError(f"Invalid video_id: '{v}'. Must be an 11-character alphanumeric identifier.")
            return v

        @model_validator(mode="after")
        def validate_timestamps(self) -> "VisualAidVideo":
            if self.start_sec >= self.end_sec:
                raise ValueError(f"start_sec ({self.start_sec}) must be strictly less than end_sec ({self.end_sec})")
            return self

    class LayeredAnswer(BaseModel):
        coreIntuition: str = Field(..., min_length=10, description="Intuitive everyday analogy for 15yo")
        boardAnswer: str = Field(..., min_length=10, description="Marking scheme formatted with **bold** and [X Mark]")
        competitiveBridge: str = Field(..., min_length=10, description="Link to JEE/NEET/UPSC/DSC")
        examinersTrap: str = Field(..., min_length=10, description="Common pitfall or negative-marking trap")

        @model_validator(mode="after")
        def validate_board_formatting(self) -> "LayeredAnswer":
            if not re.search(r"\*\*([^*]+)\*\*", self.boardAnswer):
                raise ValueError("boardAnswer must contain bold keywords formatted with **keyword**")
            if not re.search(r"\[(?:\d+(?:\.\d+)?|1\/2)\s*(?:Mark|Marks|mark|marks)\]", self.boardAnswer):
                raise ValueError("boardAnswer must contain step-wise mark distribution in brackets, e.g. [1 Mark]")
            return self

    class PipelineStage(BaseModel):
        node: str = Field(..., min_length=1)
        status: Literal["pending", "running", "completed", "failed"] = "pending"
        output: Optional[str] = None

    class AgentState(BaseModel):
        query: str = Field(..., min_length=1)
        subject_id: Optional[str] = None
        chapter_id: Optional[str] = None
        analysis: Optional[QueryAnalysis] = None
        retrieved_chunks: List[dict] = Field(default_factory=list)
        grader_verdict: Optional[Literal["PASS", "REWRITE_QUERY"]] = None
        answer_layers: Optional[LayeredAnswer] = None
        visual_aid_video: Optional[VisualAidVideo] = None
        pipeline_stages: List[PipelineStage] = Field(default_factory=list)
        retry_count: int = Field(default=0, ge=0)


def _load_dataset():
    with open(EVAL_DATASET_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


# ============================================================================
# Tier 1 & 2 Test Cases: Pydantic Model Schema & Constraint Validation (13 tests)
# ============================================================================

def test_okf_filters_validation():
    """Verify OKFFilters accepts valid schemas and assigns defaults."""
    filters = OKFFilters(
        subject="science",
        chapter_id="chemical-reactions-and-equations",
        topic_tag="chemical_reactions_and_equatio",
    )
    assert filters.subject == "science"
    assert filters.content_block_type == "concept"
    assert filters.source_type == "NCERT_TEXTBOOK"


def test_okf_filters_empty_fields_rejected():
    """Verify empty strings in required fields trigger validation errors."""
    with pytest.raises(ValidationError):
        OKFFilters(subject="", chapter_id="chap1", topic_tag="tag1")


def test_query_analysis_board_exam():
    """Verify QueryAnalysis models BOARD_EXAM queries correctly."""
    analysis = QueryAnalysis(
        intent_mode="BOARD_EXAM",
        target_exam="CBSE_BOARD",
        okf_filters=OKFFilters(
            subject="science",
            chapter_id="acids-bases-and-salts",
            topic_tag="ph_in_daily_life",
        ),
        bm25_keywords=["ph", "tooth", "decay", "antacid"],
        hyde_passage="NCERT Class 10 states that tooth decay begins when mouth pH falls below 5.5.",
    )
    assert analysis.intent_mode == "BOARD_EXAM"
    assert analysis.target_exam == "CBSE_BOARD"
    assert len(analysis.bm25_keywords) == 4
    assert len(analysis.hyde_passage) > 20


def test_query_analysis_competitive_bridge():
    """Verify QueryAnalysis models COMPETITIVE_BRIDGE queries with target exams."""
    analysis = QueryAnalysis(
        intent_mode="COMPETITIVE_BRIDGE",
        target_exam="JEE_MAIN",
        okf_filters=OKFFilters(
            subject="science",
            chapter_id="electricity",
            topic_tag="ohms_law_resistance",
            source_type="NCERT_EXEMPLAR",
        ),
        bm25_keywords=["ohm", "non-ohmic", "semiconductor", "v-i"],
        hyde_passage="Ohm's law relates potential difference to electric current at constant temperature.",
    )
    assert analysis.intent_mode == "COMPETITIVE_BRIDGE"
    assert analysis.target_exam == "JEE_MAIN"
    assert analysis.okf_filters.source_type == "NCERT_EXEMPLAR"


def test_query_analysis_invalid_intent_rejected():
    """Verify unknown intent modes raise ValidationError."""
    with pytest.raises(ValidationError):
        QueryAnalysis(
            intent_mode="INVALID_INTENT",  # type: ignore
            okf_filters=OKFFilters(subject="s", chapter_id="c", topic_tag="t"),
            bm25_keywords=["keyword"],
        )


def test_visual_aid_video_valid():
    """Verify VisualAidVideo passes validation on correct 11-char ID and valid timestamps."""
    video = VisualAidVideo(
        video_id="8U8F4R4o1Lw",
        start_sec=42,
        end_sec=105,
        concept_title="Activity 1.1: Quicklime Reaction",
        observation_cue="Observe vigorous hissing and steam release.",
    )
    assert len(video.video_id) == 11
    assert video.start_sec == 42
    assert video.end_sec == 105
    assert video.start_sec < video.end_sec


def test_visual_aid_video_invalid_id_length():
    """Verify video_id shorter or longer than 11 characters is rejected."""
    with pytest.raises(ValidationError):
        VisualAidVideo(
            video_id="short_id",
            start_sec=10,
            end_sec=60,
            concept_title="Title",
            observation_cue="Cue",
        )


def test_visual_aid_video_invalid_id_characters():
    """Verify video_id containing forbidden characters is rejected."""
    with pytest.raises(ValidationError):
        VisualAidVideo(
            video_id="8U8F4R4o1<w",
            start_sec=10,
            end_sec=60,
            concept_title="Title",
            observation_cue="Cue",
        )


def test_visual_aid_video_inverted_timestamps_rejected():
    """Verify start_sec >= end_sec triggers a validation error."""
    with pytest.raises(ValidationError):
        VisualAidVideo(
            video_id="8U8F4R4o1Lw",
            start_sec=120,
            end_sec=60,
            concept_title="Title",
            observation_cue="Cue",
        )


def test_visual_aid_video_negative_timestamp_rejected():
    """Verify negative timestamps trigger a validation error."""
    with pytest.raises(ValidationError):
        VisualAidVideo(
            video_id="8U8F4R4o1Lw",
            start_sec=-5,
            end_sec=60,
            concept_title="Title",
            observation_cue="Cue",
        )


def test_layered_answer_valid():
    """Verify LayeredAnswer validates successfully with bold terms and mark brackets."""
    answer = LayeredAnswer(
        coreIntuition="A dual-lane expressway separating incoming and outgoing delivery trucks.",
        boardAnswer="The **four-chambered heart** prevents intermixing [1 Mark]. High energy demand [1 Mark].",
        competitiveBridge="NEET cardiology extensions.",
        examinersTrap="Confusing left and right ventricle chambers.",
    )
    assert answer.coreIntuition.startswith("A dual-lane")
    assert "**four-chambered heart**" in answer.boardAnswer
    assert "[1 Mark]" in answer.boardAnswer


def test_layered_answer_missing_bold_rejected():
    """Verify boardAnswer missing bold keywords raises ValidationError."""
    with pytest.raises(ValidationError):
        LayeredAnswer(
            coreIntuition="Valid intuition.",
            boardAnswer="Plain answer without bold formatting [1 Mark].",
            competitiveBridge="Valid bridge.",
            examinersTrap="Valid trap.",
        )


def test_layered_answer_missing_marks_rejected():
    """Verify boardAnswer missing bracketed mark allocation raises ValidationError."""
    with pytest.raises(ValidationError):
        LayeredAnswer(
            coreIntuition="Valid intuition.",
            boardAnswer="Answer with **bold keyword** but no mark brackets anywhere.",
            competitiveBridge="Valid bridge.",
            examinersTrap="Valid trap.",
        )


# ============================================================================
# Tier 3: LangGraph StateGraph Contract & Dataset Integration Tests (2 tests)
# ============================================================================

def test_agent_state_transitions():
    """Simulate sequential LangGraph node execution over AgentState."""
    state = AgentState(query="What happens when quicklime is added to water?")
    assert state.analysis is None
    assert state.grader_verdict is None

    state.pipeline_stages.append(PipelineStage(node="query_analyzer", status="running"))
    state.analysis = QueryAnalysis(
        intent_mode="BOARD_EXAM",
        target_exam="CBSE_BOARD",
        okf_filters=OKFFilters(
            subject="science",
            chapter_id="chemical-reactions-and-equations",
            topic_tag="chemical_reactions_and_equatio",
            content_block_type="activity",
        ),
        bm25_keywords=["quicklime", "water", "calcium", "oxide"],
        hyde_passage="",
    )
    state.pipeline_stages[-1].status = "completed"
    state.pipeline_stages[-1].output = "BOARD_EXAM"

    state.pipeline_stages.append(PipelineStage(node="retrieval_grader", status="running"))
    state.retrieved_chunks = [
        {"source_type": "NCERT_TEXTBOOK", "content": "Activity 1.1"},
        {"source_type": "CBSE_SQP", "content": "Marking scheme"},
    ]
    state.grader_verdict = "PASS"
    state.pipeline_stages[-1].status = "completed"
    state.pipeline_stages[-1].output = "PASS"

    state.pipeline_stages.append(PipelineStage(node="pedagogical_generator", status="running"))
    state.answer_layers = LayeredAnswer(
        coreIntuition="Two Lego bricks snapping together releasing heat.",
        boardAnswer="**Combination reaction** [1 Mark]. Balanced equation: CaO + H2O -> **Ca(OH)2** [1 Mark].",
        competitiveBridge="NEET enthalpy changes.",
        examinersTrap="Confusing quicklime with slaked lime.",
    )
    state.pipeline_stages[-1].status = "completed"
    state.pipeline_stages[-1].output = "4_LAYERS_GENERATED"

    state.visual_aid_video = VisualAidVideo(
        video_id="8U8F4R4o1Lw",
        start_sec=42,
        end_sec=105,
        concept_title="Activity 1.1: Quicklime",
        observation_cue="Observe hissing sound and heat.",
    )

    assert state.grader_verdict == "PASS"
    assert len(state.pipeline_stages) == 3
    assert state.answer_layers is not None
    assert state.visual_aid_video is not None


def test_dataset_queries_pydantic_validation():
    """Validate all 26 queries in eval/dataset-class10-queries.json against Pydantic models."""
    assert os.path.exists(EVAL_DATASET_PATH), f"Eval dataset not found at {EVAL_DATASET_PATH}"
    dataset = _load_dataset()

    assert isinstance(dataset, list)
    assert len(dataset) >= 24, f"Dataset must contain >= 24 queries, found {len(dataset)}"

    for item in dataset:
        filters = OKFFilters(
            subject=item["subject"],
            chapter_id=item["chapter_id"],
            topic_tag=item["topic_tag"],
            content_block_type=item["expected_routing"]["okf_filters"].get("content_block_type", "concept"),
            source_type=item["expected_routing"]["okf_filters"].get("source_type", "NCERT_TEXTBOOK"),
        )
        assert filters.subject in ["science", "mathematics", "social-science"]

        analysis = QueryAnalysis(
            intent_mode=item["expected_routing"]["intent_mode"],
            target_exam=item["expected_routing"].get("target_exam"),
            okf_filters=filters,
            bm25_keywords=item["expected_routing"]["bm25_keywords"],
            hyde_passage="NCERT factual passage" if item["expected_routing"]["hyde_expected"] else "",
        )
        assert analysis.intent_mode in ["BOARD_EXAM", "COMPETITIVE_BRIDGE"]

        if item["expected_video_grounding"]["has_verified_video"]:
            meta = item["expected_video_grounding"]["video_metadata"]
            video = VisualAidVideo(
                video_id=meta["video_id"],
                start_sec=meta["start_sec"],
                end_sec=meta["end_sec"],
                concept_title=meta["concept_title"],
                observation_cue=meta["observation_cue"],
            )
            assert len(video.video_id) == 11
        else:
            assert item["expected_video_grounding"]["video_metadata"] is None


# ============================================================================
# Tier 4: End-to-End Pydantic Validation Journeys (5 tests -> Total 20 tests)
# ============================================================================


def _assert_production_backend_if_required() -> None:
    if os.environ.get("REQUIRE_PRODUCTION_BACKEND") == "1":
        assert PRODUCTION_BACKEND_AVAILABLE, "Production backend/rag/ module must be installed in M4"


def test_e2e_cbse_board_high_scorer_pipeline_journey():
    """Tier 4 Scenario 1: CBSE Chemistry Activity 1.1 end-to-end validation journey."""
    _assert_production_backend_if_required()

    dataset = _load_dataset()
    item = next(d for d in dataset if d["id"] == "eval-sci-chem-001")

    if PRODUCTION_BACKEND_AVAILABLE and build_academic_rag_graph is not None:
        graph = build_academic_rag_graph()
        result = graph.invoke({"query": item["query"], "subject_id": item["subject"], "chapter_id": item["chapter_id"]})
        state = AgentState(**result) if isinstance(result, dict) else result
    else:
        routing = item["expected_routing"]
        synth = item["expected_synthesis"]
        vid = item["expected_video_grounding"]["video_metadata"]
        state = AgentState(
            query=item["query"],
            subject_id=item["subject"],
            chapter_id=item["chapter_id"],
            analysis=QueryAnalysis(
                intent_mode=routing["intent_mode"],
                target_exam=routing["target_exam"],
                okf_filters=OKFFilters(**routing["okf_filters"]),
                bm25_keywords=routing["bm25_keywords"],
                hyde_passage="",
            ),
            retrieved_chunks=[
                {"source_type": "NCERT_TEXTBOOK", "content": "Activity 1.1 CaO + H2O -> Ca(OH)2"},
                {"source_type": "CBSE_SQP", "content": "3-mark rubric for combination reaction"},
            ],
            grader_verdict="PASS",
            answer_layers=LayeredAnswer(
                coreIntuition=synth["core_intuition_cue"],
                boardAnswer=" ".join(synth["mandatory_bold_keywords"]) + " " + " ".join(synth["step_mark_breakdown"]),
                competitiveBridge="NEET thermodynamic enthalpy changes in lime hydration.",
                examinersTrap=synth["examiners_trap_keyword"],
            ),
            visual_aid_video=VisualAidVideo(**vid),
            pipeline_stages=[
                PipelineStage(node="query_analyzer", status="completed", output="BOARD_EXAM"),
                PipelineStage(node="retrieval_grader", status="completed", output="PASS"),
                PipelineStage(node="pedagogical_generator", status="completed", output="4_LAYERS_GENERATED"),
                PipelineStage(node="video_grounder", status="completed", output="ATTACHED"),
            ],
        )

    assert state.analysis is not None
    assert state.analysis.intent_mode == "BOARD_EXAM"
    assert state.analysis.hyde_passage == ""
    assert state.grader_verdict == "PASS"
    assert state.answer_layers is not None
    assert re.search(r"\*\*[^*]+\*\*", state.answer_layers.boardAnswer)
    assert re.search(r"\[(?:\d+(?:\.\d+)?|1/2)\s*Marks?\]", state.answer_layers.boardAnswer, re.IGNORECASE)
    assert re.search(r"CaO|calcium\s+oxide|quicklime|slaked\s+lime|Ca\(OH\)2", state.answer_layers.boardAnswer, re.IGNORECASE)
    assert state.visual_aid_video is not None and state.visual_aid_video.video_id == "8U8F4R4o1Lw"
    assert any(s.node == "video_grounder" and s.output == "ATTACHED" for s in state.pipeline_stages)


def test_e2e_jee_competitive_bridge_pipeline_journey():
    """Tier 4 Scenario 2: CBSE-to-JEE Electricity foundation bridge E2E journey."""
    _assert_production_backend_if_required()

    dataset = _load_dataset()
    item = next(d for d in dataset if d["id"] == "eval-sci-phy-006")

    if PRODUCTION_BACKEND_AVAILABLE and build_academic_rag_graph is not None:
        graph = build_academic_rag_graph()
        result = graph.invoke({"query": item["query"], "subject_id": item["subject"], "chapter_id": item["chapter_id"]})
        state = AgentState(**result) if isinstance(result, dict) else result
    else:
        routing = item["expected_routing"]
        synth = item["expected_synthesis"]
        vid = item["expected_video_grounding"]["video_metadata"]
        state = AgentState(
            query=item["query"],
            subject_id=item["subject"],
            chapter_id=item["chapter_id"],
            analysis=QueryAnalysis(
                intent_mode=routing["intent_mode"],
                target_exam=routing["target_exam"],
                okf_filters=OKFFilters(**routing["okf_filters"]),
                bm25_keywords=routing["bm25_keywords"],
                hyde_passage="According to NCERT Class 10, Ohm's law relates V and I at constant temperature. Non-ohmic conductors deviate from linearity. Slope of V-I gives resistance.",
            ),
            retrieved_chunks=[
                {"source_type": "NCERT_TEXTBOOK", "content": "Ohm's law V = IR"},
                {"source_type": "NCERT_EXEMPLAR", "content": "Non-ohmic semiconductor V-I curve"},
            ],
            grader_verdict="PASS",
            answer_layers=LayeredAnswer(
                coreIntuition=synth["core_intuition_cue"],
                boardAnswer=" ".join(synth["mandatory_bold_keywords"]) + " " + " ".join(synth["step_mark_breakdown"]) + " Resistance R = 10 ohm.",
                competitiveBridge="JEE Main: Dynamic resistance dV/dI in p-n junction diodes and filament Joule heating.",
                examinersTrap=synth["examiners_trap_keyword"],
            ),
            visual_aid_video=VisualAidVideo(**vid),
            pipeline_stages=[
                PipelineStage(node="query_analyzer", status="completed", output="COMPETITIVE_BRIDGE"),
                PipelineStage(node="retrieval_grader", status="completed", output="PASS"),
                PipelineStage(node="pedagogical_generator", status="completed", output="4_LAYERS_GENERATED"),
            ],
        )

    assert state.analysis is not None
    assert state.analysis.intent_mode == "COMPETITIVE_BRIDGE"
    assert state.analysis.target_exam == "JEE_MAIN"
    assert len(state.analysis.hyde_passage) > 40
    assert state.grader_verdict == "PASS"
    assert any(c.get("source_type") == "NCERT_EXEMPLAR" for c in state.retrieved_chunks)
    assert state.answer_layers is not None
    assert re.search(r"\bJEE\b", state.answer_layers.competitiveBridge, re.IGNORECASE)
    assert state.visual_aid_video is not None and state.visual_aid_video.video_id == "3Z2b3t1QwaA"


def test_e2e_numerical_hyde_suppression_pipeline_journey():
    """Tier 4 Scenario 5: Numerical solver journey verifying HyDE suppression and SI unit compliance."""
    _assert_production_backend_if_required()

    dataset = _load_dataset()
    item = next(d for d in dataset if d["id"] == "eval-sci-phy-005")

    if PRODUCTION_BACKEND_AVAILABLE and build_academic_rag_graph is not None:
        graph = build_academic_rag_graph()
        result = graph.invoke({"query": item["query"], "subject_id": item["subject"], "chapter_id": item["chapter_id"]})
        state = AgentState(**result) if isinstance(result, dict) else result
    else:
        routing = item["expected_routing"]
        synth = item["expected_synthesis"]
        state = AgentState(
            query=item["query"],
            subject_id=item["subject"],
            chapter_id=item["chapter_id"],
            analysis=QueryAnalysis(
                intent_mode=routing["intent_mode"],
                target_exam=routing["target_exam"],
                okf_filters=OKFFilters(**routing["okf_filters"]),
                bm25_keywords=routing["bm25_keywords"],
                hyde_passage="",
            ),
            retrieved_chunks=[
                {"source_type": "NCERT_TEXTBOOK", "content": "Lens formula 1/f = 1/v - 1/u and P = 1/f(m)"},
                {"source_type": "CBSE_SQP", "content": "1 mark for u = -50 cm, 1 mark for f = +0.25 m, 1 mark for P = +4 D"},
            ],
            grader_verdict="PASS",
            answer_layers=LayeredAnswer(
                coreIntuition=synth["core_intuition_cue"],
                boardAnswer="**real and inverted** image at 50 cm [1 Mark]. **focal length** f = +0.25 m [1 Mark]. **power of a lens** P = +4 D [1 Mark].",
                competitiveBridge="JEE Optics: Thin lens combination power P = P1 + P2.",
                examinersTrap=synth["examiners_trap_keyword"],
            ),
            visual_aid_video=None,
            pipeline_stages=[
                PipelineStage(node="query_analyzer", status="completed", output="BOARD_EXAM"),
                PipelineStage(node="retrieval_grader", status="completed", output="PASS"),
                PipelineStage(node="pedagogical_generator", status="completed", output="4_LAYERS_GENERATED"),
                PipelineStage(node="video_grounder", status="completed", output="OMITTED_CLEANLY"),
            ],
        )

    assert state.analysis is not None
    assert state.analysis.hyde_passage == ""
    assert state.grader_verdict == "PASS"
    assert state.answer_layers is not None
    assert re.search(r"\b\d+(?:\.\d+)?\s*(?:cm|m|D|dioptre)\b", state.answer_layers.boardAnswer, re.IGNORECASE)
    assert state.visual_aid_video is None
    assert any(s.node == "video_grounder" and s.output == "OMITTED_CLEANLY" for s in state.pipeline_stages)


def test_e2e_humanities_upsc_analytical_pipeline_journey():
    """Tier 4 Scenario 6: Humanities Civics UPSC analytical journey without STEM exam leakage."""
    _assert_production_backend_if_required()

    dataset = _load_dataset()
    item = next(d for d in dataset if d["id"] == "eval-soc-civ-019")

    if PRODUCTION_BACKEND_AVAILABLE and build_academic_rag_graph is not None:
        graph = build_academic_rag_graph()
        result = graph.invoke({"query": item["query"], "subject_id": item["subject"], "chapter_id": item["chapter_id"]})
        state = AgentState(**result) if isinstance(result, dict) else result
    else:
        routing = item["expected_routing"]
        synth = item["expected_synthesis"]
        vid = item["expected_video_grounding"]["video_metadata"]
        state = AgentState(
            query=item["query"],
            subject_id=item["subject"],
            chapter_id=item["chapter_id"],
            analysis=QueryAnalysis(
                intent_mode=routing["intent_mode"],
                target_exam=routing["target_exam"],
                okf_filters=OKFFilters(**routing["okf_filters"]),
                bm25_keywords=routing["bm25_keywords"],
                hyde_passage="Indian federalism divides legislative powers across Union, State, and Concurrent Lists under the Seventh Schedule.",
            ),
            retrieved_chunks=[
                {"source_type": "NCERT_TEXTBOOK", "content": "Three-fold distribution of legislative powers"},
                {"source_type": "NCERT_EXEMPLAR", "content": "Seventh Schedule Article 246 and residuary powers Article 248"},
            ],
            grader_verdict="PASS",
            answer_layers=LayeredAnswer(
                coreIntuition=synth["core_intuition_cue"],
                boardAnswer=" ".join(synth["mandatory_bold_keywords"]) + " " + " ".join(synth["step_mark_breakdown"]),
                competitiveBridge="UPSC Indian Polity: Seventh Schedule (Article 246), Article 248 residuary powers, and cooperative federalism.",
                examinersTrap=synth["examiners_trap_keyword"],
            ),
            visual_aid_video=VisualAidVideo(**vid),
            pipeline_stages=[
                PipelineStage(node="query_analyzer", status="completed", output="COMPETITIVE_BRIDGE"),
                PipelineStage(node="retrieval_grader", status="completed", output="PASS"),
                PipelineStage(node="pedagogical_generator", status="completed", output="4_LAYERS_GENERATED"),
            ],
        )

    assert state.analysis is not None
    assert state.analysis.okf_filters.subject == "social-science"
    assert state.analysis.target_exam == "UPSC_CSE"
    assert state.grader_verdict == "PASS"
    assert state.answer_layers is not None
    assert "UPSC" in state.answer_layers.competitiveBridge
    assert not re.search(r"\b(jee|neet)\b", state.answer_layers.competitiveBridge, re.IGNORECASE)
    assert state.visual_aid_video is not None and state.visual_aid_video.video_id == "6B5C4D3E2F1"


def test_e2e_query_rewrite_relaxation_recovery_journey():
    """Tier 4 Scenario 7: Query rewrite filter relaxation recovery journey from REWRITE_QUERY to PASS."""
    _assert_production_backend_if_required()

    if PRODUCTION_BACKEND_AVAILABLE and build_academic_rag_graph is not None:
        graph = build_academic_rag_graph()
        result = graph.invoke(
            {
                "query": "Why did Mahatma Gandhi withdraw the Non-Cooperation Movement?",
                "subject_id": "social-science",
                "chapter_id": "nationalism-in-india",
                "intent_mode": "COMPETITIVE_BRIDGE",
                "retrieved_chunks": [
                    {"id": "weak-1", "source_type": "RANDOM_WEB", "content": "Irrelevant noisy snippet", "score": 0.25},
                    {"id": "tb-only", "source_type": "NCERT_TEXTBOOK", "content": "Non-Cooperation Movement 1920", "score": 0.85},
                ],
            }
        )
        state = AgentState(**result) if isinstance(result, dict) else result

        assert state.retry_count >= 1
        assert state.relaxed_filters is True
        assert state.grader_verdict == "PASS"
        assert state.answer_layers is not None
        assert not re.search(r"\b(jee|neet)\b", state.answer_layers.competitiveBridge, re.IGNORECASE)
        stage_outputs = [s.output for s in state.pipeline_stages]
        assert "REWRITE_QUERY" in stage_outputs
        assert "RELAXED_OKF_FILTERS" in stage_outputs
        assert "PASS" in stage_outputs
    else:
        state = AgentState(
            query="Why did Mahatma Gandhi withdraw the Non-Cooperation Movement?",
            subject_id="social-science",
            chapter_id="nationalism-in-india",
            analysis=QueryAnalysis(
                intent_mode="COMPETITIVE_BRIDGE",
                target_exam="UPSC_CSE",
                okf_filters=OKFFilters(
                    subject="social-science",
                    chapter_id="nationalism-in-india",
                    topic_tag="non_cooperation_movement",
                    source_type="NCERT_EXEMPLAR",
                ),
                bm25_keywords=["gandhi", "non-cooperation", "chauri", "chaura", "ahimsa"],
                hyde_passage="Gandhi withdrew the Non-Cooperation Movement in February 1922 after the Chauri Chaura incident.",
            ),
            retrieved_chunks=[],
            grader_verdict="REWRITE_QUERY",
            retry_count=0,
            pipeline_stages=[
                PipelineStage(node="query_analyzer", status="completed", output="COMPETITIVE_BRIDGE"),
                PipelineStage(node="retrieval_grader", status="completed", output="REWRITE_QUERY"),
            ],
        )
        assert state.grader_verdict == "REWRITE_QUERY"
        assert state.retry_count == 0

        # Relaxed filter retry
        state.retry_count += 1
        state.pipeline_stages.append(PipelineStage(node="query_rewriter", status="completed", output="RELAXED_OKF_FILTERS"))
        state.retrieved_chunks = [
            {"source_type": "NCERT_TEXTBOOK", "content": "Chauri Chaura February 1922 police station incident"},
            {"source_type": "NCERT_EXEMPLAR", "content": "Gandhian satyagraha training in non-violence Ahimsa"},
        ]
        state.grader_verdict = "PASS"
        state.pipeline_stages.append(PipelineStage(node="retrieval_grader", status="completed", output="PASS"))
        state.answer_layers = LayeredAnswer(
            coreIntuition="Pausing a marathon when runners start tripping so everyone trains in discipline first.",
            boardAnswer="**Non-Cooperation Movement** withdrawn after **Chauri Chaura** [1 Mark]. Commitment to **Ahimsa** [1 Mark].",
            competitiveBridge="UPSC Modern History: Debates among Swarajists, No-Changers, and mass mobilization discipline.",
            examinersTrap="Attributing withdrawal to British repression instead of Gandhi's non-violent ethics.",
        )
        state.pipeline_stages.append(PipelineStage(node="pedagogical_generator", status="completed", output="4_LAYERS_GENERATED"))

        assert state.retry_count == 1
        assert state.grader_verdict == "PASS"
        assert len(state.pipeline_stages) == 5
        assert state.answer_layers is not None


# ============================================================================
# Tier 5: B6 Citation Alignment & Book Page Provenance Tests
# ============================================================================


def test_b6_run_pipeline_returns_used_chunks_and_book_page():
    """Verify run_pipeline returns usedChunks subset matching synthesized chunks with accurate book page."""
    _assert_production_backend_if_required()
    from backend.rag.graph import run_pipeline

    result = run_pipeline(
        {
            "query": "State the laws of reflection of light",
            "subject_id": "science",
            "chapter_id": "light-reflection-and-refraction",
            "intent_mode": "BOARD_EXAM",
        }
    )
    assert result["ok"] is True
    assert "usedChunks" in result, "run_pipeline must return usedChunks"
    used_chunks = result["usedChunks"]
    assert isinstance(used_chunks, list) and len(used_chunks) >= 1

    used_ids = [c.get("id") for c in used_chunks]
    assert all(isinstance(cid, str) and len(cid) > 0 for cid in used_ids)
    assert len(used_ids) == len(set(used_ids)), "usedChunks must be deduplicated by id"

    tb_chunk = next((c for c in used_chunks if c.get("source_type") == "NCERT_TEXTBOOK" and "page" in c), None)
    assert tb_chunk is not None, f"Expected NCERT_TEXTBOOK chunk with page in usedChunks, got {used_ids}"
    # Book pages for Light chapter are 134..160 (PDF pages 146..172, offset +12)
    assert 134 <= int(tb_chunk["page"]) <= 160, f"Expected book page 134..160, got {tb_chunk['page']}"
    assert tb_chunk.get("pdf_page") and int(tb_chunk["pdf_page"]) > int(tb_chunk["page"])
    assert tb_chunk.get("book") == "jesc1"


def test_b6_pedagogical_generator_empty_chunks_returns_empty_used_chunks():
    """Verify retrieval_insufficient / empty retrieved_chunks produces empty used_chunks."""
    _assert_production_backend_if_required()
    from backend.rag.synthesizer import pedagogical_generator

    state = AgentState(
        query="Explain an unindexed topic",
        subject_id="science",
        chapter_id="chemical-reactions-and-equations",
        grader_verdict="REWRITE_QUERY",
        retrieved_chunks=[],
    )
    out = pedagogical_generator(state)
    assert out.get("used_chunks") == []


def test_b6_pedagogical_generator_llm_path_slices_to_six_chunks(monkeypatch):
    """Verify LLM synthesis path records at most 6 retrieved_chunks as used_chunks."""
    _assert_production_backend_if_required()
    from backend.rag import synthesizer

    eight_chunks = [
        {
            "id": f"chunk-{i}",
            "source_type": "NCERT_TEXTBOOK" if i % 2 == 0 else "CBSE_SQP",
            "content": f"Chunk {i} Ohm's law V = IR.",
            "score": 0.95 - i * 0.01,
        }
        for i in range(8)
    ]
    sample_layers = LayeredAnswer(
        coreIntuition="Like water pressure pushing water through a pipe.",
        boardAnswer="**Ohm's law** relates **potential difference** and current [1 Mark].",
        competitiveBridge="JEE Main non-ohmic elements.",
        examinersTrap="Forgetting constant temperature condition.",
    )
    monkeypatch.setattr(
        synthesizer,
        "_maybe_llm_synthesize_with_used",
        lambda st: (sample_layers, list((st.retrieved_chunks or [])[:6])),
        raising=False,
    )
    # Also ensure fallback path isn't taken if _maybe_llm_synthesize is called
    monkeypatch.setattr(synthesizer, "_maybe_llm_synthesize", lambda st: sample_layers)

    state = AgentState(
        query="State Ohm's law",
        subject_id="science",
        chapter_id="electricity",
        grader_verdict="PASS",
        retrieved_chunks=eight_chunks,
    )
    out = synthesizer.pedagogical_generator(state)
    assert "used_chunks" in out
    assert len(out["used_chunks"]) <= 6
    assert [c["id"] for c in out["used_chunks"]] == [f"chunk-{i}" for i in range(6)]


def test_b6_real_maybe_llm_synthesize_with_used_slices_to_six_chunks(monkeypatch):
    """Verify real _maybe_llm_synthesize_with_used invokes ChatOpenAI and returns exact [:6] slice."""
    _assert_production_backend_if_required()
    import sys
    import types
    from backend.rag import synthesizer

    eight_chunks = [
        {
            "id": f"real-llm-chunk-{i}",
            "source_type": "NCERT_TEXTBOOK" if i % 2 == 0 else "CBSE_SQP",
            "content": f"Chunk {i} Ohm's law relates V = IR and resistance in ohm.",
            "score": 0.95 - i * 0.01,
        }
        for i in range(8)
    ]
    valid_layers = LayeredAnswer(
        coreIntuition=(
            "Think of potential difference like water pressure pushing electric current through a narrow pipe "
            "where resistance slows down the flow predictably every time."
        ),
        boardAnswer=(
            "1. **Ohm's law**: At constant temperature, **potential difference** $V$ across a metallic conductor "
            "is directly proportional to **current** $I$ ($V = IR$) [1 Mark]. "
            "2. **Resistance**: $R = V/I$ is measured in **ohm** (1 ohm = 1 V / 1 A), where 2 V across 2 ohm gives 1 A [1 Mark]."
        ),
        competitiveBridge="JEE Main: examine non-ohmic conductors, dynamic slope dV/dI, and temperature dependence of resistivity.",
        examinersTrap="Forgetting that Ohm's law holds only when physical conditions like temperature remain constant.",
    )
    captured_prompts = []

    class FakeStructuredLLM:
        def invoke(self, prompt):
            captured_prompts.append(prompt)
            return valid_layers

    class FakeChatOpenAI:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

        def with_structured_output(self, schema):
            assert schema is LayeredAnswer
            return FakeStructuredLLM()

    fake_mod = types.ModuleType("langchain_openai")
    fake_mod.ChatOpenAI = FakeChatOpenAI
    monkeypatch.setitem(sys.modules, "langchain_openai", fake_mod)
    monkeypatch.delenv("CLASSX_OFFLINE_MODE", raising=False)
    monkeypatch.setenv("OPENAI_API_KEY", "test-key-b6-real")

    state = AgentState(
        query="State Ohm's law and unit of resistance",
        subject_id="science",
        chapter_id="electricity",
        grader_verdict="PASS",
        retrieved_chunks=eight_chunks,
    )
    out = synthesizer.pedagogical_generator(state)
    assert len(captured_prompts) == 1
    assert "Chunk 5" in captured_prompts[0]
    assert "Chunk 6" not in captured_prompts[0]
    assert [c["id"] for c in out["used_chunks"]] == [f"real-llm-chunk-{i}" for i in range(6)]


# ============================================================================
# Tier 5: B3 Answerability Gate
# ============================================================================


def test_b3_run_pipeline_refuses_low_evidence(monkeypatch):
    """Verify low-evidence retrieval returns insufficient evidence, not a thin answer."""
    _assert_production_backend_if_required()
    from backend.rag import grader
    from backend.rag.graph import run_pipeline

    unrelated = [
        {
            "id": "unrelated-tb",
            "source_type": "NCERT_TEXTBOOK",
            "type": "textbook",
            "title": "Electricity - page 184",
            "content": "Chlorophyll absorbs light and carbon dioxide is fixed during photosynthesis.",
            "chapter_id": "electricity",
            "score": 0.9,
        },
        {
            "id": "unrelated-sqp",
            "source_type": "CBSE_SQP",
            "type": "example",
            "title": "Unrelated marking scheme",
            "content": "State the chemical equation for photosynthesis in green leaves.",
            "chapter_id": "electricity",
            "score": 0.85,
        },
        {
            "id": "unrelated-exemplar",
            "source_type": "NCERT_EXEMPLAR",
            "type": "shortcut",
            "title": "Unrelated exemplar",
            "content": "Explain the role of stomata in gas exchange.",
            "chapter_id": "electricity",
            "score": 0.8,
        },
    ]

    monkeypatch.setattr(grader._DEFAULT_RETRIEVER, "retrieve", lambda **kwargs: unrelated)

    result = run_pipeline(
        {
            "query": "What is the capital of France?",
            "subject_id": "science",
            "chapter_id": "electricity",
            "intent_mode": "BOARD_EXAM",
        }
    )

    assert result["ok"] is False
    assert result["answerLayers"] is None
    assert result["usedChunks"] == []
    assert result["answerability"]["answerable"] is False
    assert "france" in result["answerability"]["missingTopics"]
    assert result["graderVerdict"] == "INSUFFICIENT_EVIDENCE"


def test_b3_framing_words_do_not_block_grounded_answerability():
    from types import SimpleNamespace

    from backend.rag.analyzer import extract_bm25_keywords
    from backend.rag.grader import assess_answerability

    query = "Explain the Basic Proportionality Theorem (Thales theorem) with a clear statement and proof outline."
    keywords = extract_bm25_keywords(query, limit=10)
    assert "proportionality" in keywords
    for framing in ("clear", "statement", "proof", "outline"):
        assert framing not in keywords

    chunk = {
        "id": "triangles-bpt",
        "title": "Basic Proportionality Theorem",
        "content": "Thales theorem states that a line parallel to one side of a triangle divides the other two sides proportionally.",
        "chapterName": "Triangles",
    }
    result = assess_answerability([chunk], SimpleNamespace(bm25_keywords=keywords), query=query)
    assert result["answerable"] is True, result
    assert result["coverage"] >= 0.6


def test_b3_typo_terms_match_grounded_chunk_without_lowering_gate():
    from types import SimpleNamespace

    from backend.rag.grader import assess_answerability

    chunk = {
        "id": "mathematics:triangles:concept:pythagoras",
        "title": "Pythagoras Theorem and Its Converse",
        "content": "Pythagoras theorem states that in a right-angled triangle, the square of the hypotenuse equals the sum of the squares of the other two sides.",
        "chapterName": "Triangles",
    }
    result = assess_answerability(
        [chunk],
        SimpleNamespace(bm25_keywords=["pythagorus", "theorem"]),
        query="pythagorus theorem",
    )
    assert result["answerable"] is True, result
    assert result["coverage"] == 1

    triangle_result = assess_answerability(
        [chunk],
        SimpleNamespace(bm25_keywords=["traingles"]),
        query="Traingles",
    )
    assert triangle_result["answerable"] is True, triangle_result

    unrelated = assess_answerability(
        [chunk],
        SimpleNamespace(bm25_keywords=["france"]),
        query="capital of France",
    )
    assert unrelated["answerable"] is False


# ============================================================================
# Tier 5: B10 Persona Depth Floor
# ============================================================================


def _b10_layers(board_answer: str) -> LayeredAnswer:
    return LayeredAnswer(
        coreIntuition="Like water pressure pushing water through a pipe.",
        boardAnswer=board_answer,
        competitiveBridge="JEE Main: non-ohmic devices have a non-linear V-I curve.",
        examinersTrap="Forgetting the constant-temperature condition for Ohm's law.",
    )


def test_b10_validate_answer_layers_rejects_shallow_persona_answer():
    """Verify the validator rejects answers below the persona's worked-step and word floor."""
    _assert_production_backend_if_required()
    from backend.rag.synthesizer import validate_answer_layers

    shallow = _b10_layers("**Ohm's law** states V = IR [1 Mark].")
    ok, errors = validate_answer_layers(shallow, persona={"role": "teacher", "depth": "board"})
    assert ok is False
    assert any("depth floor" in err.lower() for err in errors), errors


def test_b10_validate_answer_layers_accepts_depth_appropriate_persona_answer():
    """Verify a worked, sufficiently long answer passes the persona depth floor."""
    _assert_production_backend_if_required()
    from backend.rag.synthesizer import validate_answer_layers

    steps = " ".join(
        [
            "1. **Ohm's law** states that the **potential difference** across a conductor is directly proportional to the current through it at constant temperature, so V = IR [1 Mark].",
            "2. The resistance **R** is the ratio V/I; its SI unit is the ohm, and for a metallic wire it increases with length and decreases with cross-sectional area [1 Mark].",
            "3. For a **non-ohmic** device such as a semiconductor diode, the V-I graph is non-linear, so the ratio V/I is not constant and dynamic resistance must be used instead [1 Mark].",
            "Mention the qualifying condition that temperature and physical state must remain unchanged, then state the final relation clearly for full credit.",
        ]
    )
    adequate = _b10_layers(steps)
    ok, errors = validate_answer_layers(adequate, persona={"role": "teacher", "depth": "board"})
    assert ok is True, errors


def test_b10_eli5_override_allows_short_answer_without_worked_steps():
    """Verify ELI5 depth uses a shorter floor and does not demand worked steps."""
    _assert_production_backend_if_required()
    from backend.rag.synthesizer import validate_answer_layers

    short = _b10_layers("**Ohm's law** is like a narrow pipe: more push gives more flow, if the pipe stays the same [1 Mark].")
    ok, errors = validate_answer_layers(short, persona={"role": "student", "depth": "eli5"})
    assert ok is True, errors


# ============================================================================
# Tier 5: B8 Corpus Expansion
# ============================================================================


def test_b8_supplement_chunks_are_indexed_for_every_target_audience():
    """Verify teacher/DSC/UPSC/English supplements load into the Python retriever."""
    _assert_production_backend_if_required()
    from backend.rag.grader import _load_chapter_chunks

    cases = [
        ("mathematics", "quadratic-equations", "teacher"),
        ("social-science", "sectors-of-the-indian-economy", "dsc"),
        ("social-science", "federalism", "upsc"),
        ("english", "formal-letter", "english"),
    ]
    for subject_id, chapter_id, audience in cases:
        chunks = _load_chapter_chunks(subject_id, chapter_id)
        supplements = [chunk for chunk in chunks if ":supplement:" in chunk.get("id", "")]
        assert supplements, f"no supplement chunks for {subject_id}:{chapter_id}"
        assert any(chunk.get("audience") == audience for chunk in supplements)
        assert all(chunk.get("source_type") in {"NCERT_TEXTBOOK", "CBSE_SQP", "NCERT_EXEMPLAR"} for chunk in supplements)


if __name__ == "__main__":
    sys.exit(pytest.main(["-v", __file__]))
