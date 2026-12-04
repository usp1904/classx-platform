import test from 'node:test';
import assert from 'node:assert/strict';

process.env.AGENTIC_RAG_PYTHON = 'false';

const { buildAnswerVisual, runAgenticRag } = await import('../server/lib/agentic-rag.js');

const VALID_TYPES = new Set([
  'number_line',
  'right_triangle',
  'right_triangle_labels',
  'height_distance',
  'coordinate_graph',
  'similar_triangles',
  'unit_circle',
  'concept_map',
  'step_visual',
]);

test('B7 visual composer selects a renderable lesson visualization', () => {
  const visual = buildAnswerVisual({
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
    analysis: { bm25_keywords: ['numbers', 'number', 'line', 'rational'] },
  });
  assert.ok(visual, 'expected a visual for real-numbers');
  assert.equal(visual.visualizationProperties.type, 'number_line');
  assert.ok(VALID_TYPES.has(visual.visualizationProperties.type));
  assert.ok(String(visual.visualizationProperties.title || '').length > 0);
});

test('B7 visual composer falls back to a concept-map fragment', () => {
  const visual = buildAnswerVisual({
    subjectId: 'science',
    chapterId: 'chemical-reactions-and-equations',
    analysis: { bm25_keywords: ['reaction', 'equation'] },
  });
  assert.ok(visual, 'expected a concept map fallback');
  assert.equal(visual.visualizationProperties.type, 'concept_map');
  assert.ok(Array.isArray(visual.visualizationProperties.nodes));
  assert.ok(visual.visualizationProperties.nodes.length > 0);
});

test('B7 visual composer falls back to a worked-step visual', () => {
  const visual = buildAnswerVisual({
    chapterId: 'synthetic',
    lesson: {
      title: 'Synthetic Lesson',
      worked_examples: [{
        topic: 'Solve a linear equation',
        problem: 'Solve 2x + 3 = 11.',
        board_mode: ['Given: 2x + 3 = 11', 'Step 1: 2x = 8', 'Step 2: x = 4'],
      }],
    },
  });
  assert.ok(visual, 'expected a step visual fallback');
  assert.equal(visual.visualizationProperties.type, 'step_visual');
  assert.equal(visual.visualizationProperties.steps.length, 3);
});

test('B7 agentic answer attaches a valid visual block and inline visual section', async () => {
  const result = await runAgenticRag({
    question: 'What are rational and irrational numbers? Explain with examples on a number line.',
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
  });
  assert.equal(result.ok, true);
  assert.ok(result.visualAid, 'answer should contain a visual block');
  assert.ok(VALID_TYPES.has(result.visualAid.visualizationProperties.type));
  assert.match(result.answer, /### Inline Visual/);
});
