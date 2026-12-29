import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyzeQuery, summarizeTutorAlignment } from '../server/lib/agentic-rag.js';
import { okfIndex, OKF_VERSION } from '../server/lib/okf-metadata.js';
import { routeQuestionToChapter, resetQuestionRoutingCache } from '../server/lib/question-routing.js';
import { itsAsk, itsAttempt, itsCacheSnapshot, resetItsCache } from '../server/lib/its/service.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('free-form tutor routing overrides unrelated selected chapter context', () => {
  resetQuestionRoutingCache();
  const photosynthesis = analyzeQuery({
    question: 'Explain photosynthesis in plants',
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
  });
  assert.equal(photosynthesis.okf_filters.subject, 'science');
  assert.equal(photosynthesis.okf_filters.chapter_id, 'life-processes');
  assert.deepEqual(photosynthesis.plan.chapters, ['life-processes']);

  const letter = analyzeQuery({ question: 'How do I structure a letter to the editor?' });
  assert.equal(letter.okf_filters.subject, 'english');
  assert.equal(letter.okf_filters.chapter_id, 'formal-letter');

  const movement = analyzeQuery({ question: 'What caused the Non-Cooperation Movement?' });
  assert.equal(movement.okf_filters.subject, 'social-science');
  assert.equal(movement.okf_filters.chapter_id, 'nationalism-in-india');
});

test('free-form tutor routing preserves selected chapter for matching questions and follow-ups', () => {
  resetQuestionRoutingCache();
  const realNumbers = analyzeQuery({
    question: 'Why is root 2 irrational?',
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
  });
  assert.equal(realNumbers.okf_filters.subject, 'mathematics');
  assert.equal(realNumbers.okf_filters.chapter_id, 'real-numbers');

  const route = routeQuestionToChapter('Euclid division lemma', {
    subjectId: 'science',
    chapterId: 'life-processes',
  });
  assert.equal(route.subjectId, 'mathematics');
  assert.equal(route.chapterId, 'real-numbers');
  assert.equal(route.switched, true);

  const followUp = analyzeQuery({
    question: 'Why?',
    history: [{ role: 'user', content: 'Explain photosynthesis in plants' }],
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
  });
  assert.equal(followUp.okf_filters.subject, 'science');
  assert.equal(followUp.okf_filters.chapter_id, 'life-processes');
});

test('free-form tutor routing does not let framing words hijack the selected chapter', () => {
  resetQuestionRoutingCache();
  const route = routeQuestionToChapter('Explain the formation of a rainbow in simple terms.', {
    subjectId: 'science',
    chapterId: 'human-eye-and-colourful-world',
  });
  assert.equal(route.subjectId, 'science');
  assert.equal(route.chapterId, 'human-eye-and-colourful-world');
  assert.equal(route.switched, false);

  const analysis = analyzeQuery({
    question: 'Explain the formation of a rainbow in simple terms.',
    subjectId: 'science',
    chapterId: 'the-human-eye-and-the-colourful-world',
  });
  assert.equal(analysis.okf_filters.subject, 'science');
  assert.equal(analysis.okf_filters.chapter_id, 'human-eye-and-colourful-world');
  assert.equal(analysis.bm25_keywords.includes('simple'), false);
  assert.equal(analysis.bm25_keywords.includes('terms'), false);
});

test('OKF metadata correlates syllabus topics with OKF v0.2 textbook manifest entries', () => {
  const stats = okfIndex.stats();
  assert.equal(OKF_VERSION, 'OKF-v0.2');
  assert.equal(stats.okfVersion, 'OKF-v0.2');
  assert.equal(stats.textbookOkfVersion, 'OKF-v0.2');
  assert.equal(stats.textbookVersion, '0.2');
  const realNumbers = okfIndex.textbookForChapter('mathematics', 'real-numbers');
  assert.equal(realNumbers.bookCode, 'jemh101');
  assert.equal(realNumbers.pages, 9);
  assert.equal(realNumbers.okfVersion, 'OKF-v0.2');
  const probability = okfIndex.textbookForChapter('mathematics', 'probability');
  assert.equal(probability.bookCode, 'jemh114');
  assert.equal(okfIndex.textbookForChapter('mathematics', 'constructions'), null);
  assert.equal(okfIndex.textbookForChapter('english', 'formal-letter'), null);
});

test('tutor alignment carries OKF version and textbook correlation', () => {
  const alignment = summarizeTutorAlignment({
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
    sources: [],
  });
  assert.equal(alignment.okfVersion, 'OKF-v0.2');
  assert.equal(alignment.textbook.bookCode, 'jemh101');
  assert.equal(alignment.textbook.chapterId, 'real-numbers');
  assert.ok(alignment.topics.length > 0);
});

test('ITS ask cache hits repeat questions and invalidates after learner state changes', async () => {
  resetItsCache();
  const userId = `cache-test-${Date.now()}`;
  const first = await itsAsk({ userId, question: 'Explain Euclid division algorithm' });
  assert.equal(first.cache.hit, false);
  assert.ok(first.retrieval.latencyMs >= 0);

  const second = await itsAsk({ userId, question: 'Explain Euclid division algorithm' });
  assert.equal(second.cache.hit, true);
  assert.equal(second.answer, first.answer);
  const snapshot = itsCacheSnapshot();
  assert.ok(snapshot.hits >= 1);
  assert.ok(snapshot.misses >= 1);
  assert.equal(snapshot.backend, 'memory');

  await itsAttempt({ userId, conceptId: 'number-family', correct: true, questionId: 'test-progress-1' });
  const afterProgress = await itsAsk({ userId, question: 'Explain Euclid division algorithm' });
  assert.equal(afterProgress.cache.hit, false);
});

test('Tutor UI falls back to free-form tutor when Real Numbers ITS is out of syllabus', () => {
  const source = fs.readFileSync(path.join(ROOT, 'web/src/screens/Tutor.tsx'), 'utf8');
  assert.ok(source.includes("its.state === 'out_of_syllabus'"));
  assert.ok(source.includes('api.tutor({ question: content, mode'));
  assert.ok(source.includes('Ask any Class X question'));
});
