import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeQuery } from '../server/lib/agentic-rag.js';
import { expandGraphChapters, getIndex } from '../server/lib/rag.js';

test('Phase 4 planner: exposes intent, chapters, and needsGraph', () => {
  const plan = analyzeQuery('Compare reflection and refraction of light').plan;
  assert.ok(plan, 'analyzeQuery must return a plan');
  assert.equal(typeof plan.intent, 'string');
  assert.ok(Array.isArray(plan.chapters));
  assert.equal(typeof plan.needsGraph, 'boolean');
  assert.equal(plan.needsGraph, true, 'multi-hop comparison must request graph expansion');
});

test('Phase 4 planner: scoped single-topic query does not request graph', () => {
  const plan = analyzeQuery({
    question: 'Explain the process of photosynthesis',
    subjectId: 'science',
    chapterId: 'life-processes',
  }).plan;
  assert.ok(plan.chapters.includes('life-processes'));
  assert.equal(plan.needsGraph, false);
});

test('Phase 4 planner: one-hop expansion is deduped and capped', () => {
  const expanded = expandGraphChapters('science', ['light-reflection-and-refraction'], 2);
  assert.ok(expanded.includes('light-reflection-and-refraction'));
  assert.ok(expanded.length <= 3, 'input plus maxNeighbors cap');
  assert.equal(new Set(expanded).size, expanded.length, 'expansion must be deduped');
});

test('Phase 4 planner: chapter-scoped search honours the expanded chapter set', () => {
  const index = getIndex();
  const chapters = expandGraphChapters('science', ['light-reflection-and-refraction'], 2);
  const { results } = index.search('reflection and refraction of light', { subjectId: 'science', chapters, limit: 8 });
  assert.ok(results.length > 0, 'expected grounded results inside expanded scope');
  for (const result of results) {
    assert.ok(chapters.includes(result.chapterId), `unexpected chapter ${result.chapterId}`);
  }
});
