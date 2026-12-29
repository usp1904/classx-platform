import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeQuery,
  assessAnswerability,
  runAgenticRag,
  shutdownPythonWorker,
} from '../server/lib/agentic-rag.js';
import { resetQuestionRoutingCache, routeQuestionToChapter } from '../server/lib/question-routing.js';

test.after(() => {
  shutdownPythonWorker();
});

function withPythonDisabled(fn) {
  const prevPy = process.env.AGENTIC_RAG_PYTHON;
  const prevOffline = process.env.CLASSX_OFFLINE_MODE;
  process.env.AGENTIC_RAG_PYTHON = 'false';
  process.env.CLASSX_OFFLINE_MODE = '1';
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (prevPy === undefined) delete process.env.AGENTIC_RAG_PYTHON;
      else process.env.AGENTIC_RAG_PYTHON = prevPy;
      if (prevOffline === undefined) delete process.env.CLASSX_OFFLINE_MODE;
      else process.env.CLASSX_OFFLINE_MODE = prevOffline;
    });
}

test('typo-tolerant tutor routing resolves chapter names and common misspellings', () => {
  resetQuestionRoutingCache();
  const exact = routeQuestionToChapter('triangles');
  assert.equal(exact.subjectId, 'mathematics');
  assert.equal(exact.chapterId, 'triangles');

  const typo = routeQuestionToChapter('Traingles');
  assert.equal(typo.subjectId, 'mathematics');
  assert.equal(typo.chapterId, 'triangles');

  const conceptTypo = routeQuestionToChapter('pythagorus theorem');
  assert.equal(conceptTypo.subjectId, 'mathematics');
  assert.equal(conceptTypo.chapterId, 'triangles');

  const analysis = analyzeQuery({ question: 'pythagorus theorem' });
  assert.equal(analysis.okf_filters.subject, 'mathematics');
  assert.equal(analysis.okf_filters.chapter_id, 'triangles');
});

test('typo-tolerant answerability accepts close grounding terms without lowering the gate', () => {
  const analysis = analyzeQuery({ question: 'pythagorus theorem' });
  const chunks = [
    {
      id: 'mathematics:triangles:concept:pythagoras',
      title: 'Pythagoras Theorem and Its Converse',
      text: 'Pythagoras theorem states that in a right-angled triangle, the square of the hypotenuse equals the sum of the squares of the other two sides.',
      chapterId: 'triangles',
      chapterName: 'Triangles',
      type: 'concept',
    },
  ];
  const result = assessAnswerability({
    analysis: { ...analysis, bm25_keywords: ['pythagorus', 'theorem'] },
    chunks,
  });
  assert.equal(result.answerable, true, JSON.stringify(result));
  assert.equal(result.coverage, 1);
});

test('Tutor answers a misspelled Pythagoras query instead of refusing', async () => {
  await withPythonDisabled(async () => {
    const res = await runAgenticRag({ question: 'pythagorus theorem', mode: 'board' });
    assert.equal(res.ok, true, res.answer);
    assert.equal(res.answerability.answerable, true, JSON.stringify(res.answerability));
    assert.ok(res.answerLayers, 'expected grounded answer layers');
    assert.ok(res.sources.length >= 1, 'expected grounded citation');
    assert.equal(res.analysis.okf_filters.subject, 'mathematics');
    assert.equal(res.analysis.okf_filters.chapter_id, 'triangles');
    assert.ok(res.analysis.bm25_keywords.includes('pythagoras'), JSON.stringify(res.analysis.bm25_keywords));
    assert.doesNotMatch(res.answer, /Insufficient evidence to answer this confidently/i);
    assert.match(res.answer, /Pythagoras/i);
  });
});

test('Tutor answers a misspelled Triangles question in selected Mathematics context', async () => {
  await withPythonDisabled(async () => {
    const res = await runAgenticRag({
      question: 'Traingles',
      subjectId: 'mathematics',
      chapterId: 'triangles',
      mode: 'board',
    });
    assert.equal(res.ok, true, res.answer);
    assert.equal(res.answerability.answerable, true, JSON.stringify(res.answerability));
    assert.ok(res.answerLayers, 'expected grounded answer layers');
    assert.ok(res.sources.length >= 1, 'expected grounded citation');
    assert.equal(res.analysis.okf_filters.subject, 'mathematics');
    assert.equal(res.analysis.okf_filters.chapter_id, 'triangles');
    assert.ok(res.analysis.bm25_keywords.includes('triangles'), JSON.stringify(res.analysis.bm25_keywords));
    assert.match(res.answer, /triangles/i);
    assert.doesNotMatch(res.answer, /Insufficient evidence to answer this confidently/i);
  });
});
