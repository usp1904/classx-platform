import test from 'node:test';
import assert from 'node:assert/strict';
import { runAgenticRag, shutdownPythonWorker } from '../server/lib/agentic-rag.js';
import { getMultimodelRag } from '../server/lib/rag-multimodel.js';

test.after(() => {
  shutdownPythonWorker();
});

test('B3 Answerability: low-evidence retrieval refuses instead of emitting thin four-layer answer', async () => {
  const prevPy = process.env.AGENTIC_RAG_PYTHON;
  process.env.AGENTIC_RAG_PYTHON = 'false';

  const rag = getMultimodelRag();
  const origSearch = rag.search.bind(rag);

  rag.search = () => ({
    ok: true,
    query: 'capital of France',
    results: [
      {
        id: 'science:electricity:textbook:unrelated',
        title: 'Electricity - page 184',
        text: 'Chlorophyll absorbs light and carbon dioxide is fixed during photosynthesis.',
        type: 'textbook',
        subjectId: 'science',
        subjectName: 'Science',
        chapterId: 'electricity',
        chapterName: 'Electricity',
        anchor: 'textbook-184',
        source: 'NCERT Class X Science',
        page: 184,
        pdfPage: 196,
        book: 'jesc1',
        docId: 'science:electricity',
        sectionPath: ['Science', 'Electricity', 'textbook', 'Electricity - page 184'],
        chunkIndex: 0,
        checksum: 'a'.repeat(64),
        score: 0.9,
      },
      {
        id: 'science:electricity:sqp:unrelated',
        title: 'Unrelated marking scheme',
        text: 'State the chemical equation for photosynthesis in green leaves.',
        type: 'example',
        subjectId: 'science',
        subjectName: 'Science',
        chapterId: 'electricity',
        chapterName: 'Electricity',
        anchor: 'example-0',
        source: 'NCERT Class X Science',
        page: null,
        pdfPage: null,
        book: null,
        docId: 'science:electricity',
        sectionPath: ['Science', 'Electricity', 'example', 'Unrelated marking scheme'],
        chunkIndex: 1,
        checksum: 'b'.repeat(64),
        score: 0.85,
      },
      {
        id: 'science:electricity:exemplar:unrelated',
        title: 'Unrelated exemplar',
        text: 'Explain the role of stomata in gas exchange.',
        type: 'shortcut',
        subjectId: 'science',
        subjectName: 'Science',
        chapterId: 'electricity',
        chapterName: 'Electricity',
        anchor: 'shortcut-0',
        source: 'NCERT Class X Science',
        page: null,
        pdfPage: null,
        book: null,
        docId: 'science:electricity',
        sectionPath: ['Science', 'Electricity', 'shortcut', 'Unrelated exemplar'],
        chunkIndex: 2,
        checksum: 'c'.repeat(64),
        score: 0.8,
      },
    ],
    diagnostics: { strategy: 'mock-low-evidence', latencyMs: 1, candidates: 3, expandedTerms: [], intent: [], query: 'capital of France' },
  });

  try {
    const res = await runAgenticRag({
      question: 'What is the capital of France?',
      subjectId: 'science',
      chapterId: 'electricity',
      mode: 'board',
    });

    assert.equal(res.ok, false);
    assert.equal(res.answerLayers, null);
    assert.deepEqual(res.sources, []);
    assert.deepEqual(res.retrieval.usedChunkIds, []);
    assert.equal(res.provider.mode, 'insufficient-evidence');
    assert.match(res.answer, /insufficient evidence/i);
    assert.match(res.answer, /nearest grounded concept/i);
    assert.ok(
      res.pipelineStages.some((s) => s.node === 'answerability_gate' && s.output === 'INSUFFICIENT_EVIDENCE'),
      `expected answerability_gate stage, got ${JSON.stringify(res.pipelineStages)}`,
    );
    assert.ok(res.answerability && res.answerability.answerable === false, 'expected answerability diagnostics');
    assert.ok(Array.isArray(res.answerability.missingTopics) && res.answerability.missingTopics.includes('france'));
  } finally {
    rag.search = origSearch;
    if (prevPy === undefined) delete process.env.AGENTIC_RAG_PYTHON;
    else process.env.AGENTIC_RAG_PYTHON = prevPy;
  }
});

test('B3 Answerability: grounded in-syllabus query still answers with layers and citations', async () => {
  const prevPy = process.env.AGENTIC_RAG_PYTHON;
  process.env.AGENTIC_RAG_PYTHON = 'false';

  try {
    const res = await runAgenticRag({
      question: 'State Ohm law',
      subjectId: 'science',
      chapterId: 'electricity',
      intentMode: 'BOARD_EXAM',
      mode: 'board',
    });

    assert.equal(res.ok, true);
    assert.ok(res.answerLayers, 'expected four-layer answer for grounded query');
    assert.ok(res.sources.length >= 1, 'expected at least one grounded citation');
    assert.equal(res.answerability.answerable, true);
  } finally {
    if (prevPy === undefined) delete process.env.AGENTIC_RAG_PYTHON;
    else process.env.AGENTIC_RAG_PYTHON = prevPy;
  }
});
