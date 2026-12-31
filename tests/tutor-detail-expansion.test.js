import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTargetMarks, synthesizePedagogicalAnswer } from '../server/lib/agentic-rag.js';
import { getLesson } from '../server/lib/data.js';
import { getIndex } from '../server/lib/rag.js';

// Open-ended/detail tutor asks must not stop at the mark-proportional
// skeleton (3-5 short steps + one-line layers). They expand with grounded
// worked-example steps and further lesson sentences, while explicit-mark
// board answers keep their exact [N Mark] totals and ELI5 stays simple.

async function layersFor(question, subjectId, chapterId, mode = 'board') {
  const lesson = getLesson(subjectId, chapterId);
  const res = await getIndex().search(question, { subjectId, chapterId });
  const chunks = res?.results || res?.candidates || res?.chunks || [];
  return synthesizePedagogicalAnswer({
    question,
    mode,
    subjectId,
    chapterId,
    lesson,
    chunks,
    intentMode: 'BOARD_EXAM',
  });
}

const wordCount = (layers) => Object.values(layers || {}).join(' ').split(/\s+/).filter(Boolean).length;

test('detail expansion: open photosynthesis ask exceeds the skeleton with specific value points', async () => {
  const question = 'Explain photosynthesis in detail';
  const layers = await layersFor(question, 'science', 'life-processes');
  const board = layers.boardAnswer.toLowerCase();
  assert.ok(wordCount(layers) >= 340, `expected expanded answer >=340 words, got ${wordCount(layers)}`);
  assert.ok(board.includes('stomata') || board.includes('starch'), 'detail block must add specific value points (stomata/starch)');
  const tags = layers.boardAnswer.match(/\[1 Mark\]/g) || [];
  assert.equal(tags.length, parseTargetMarks(question), 'mark tags must still match requested marks');
});

test('detail expansion: why-irrational ask surfaces the actual proof steps', async () => {
  const layers = await layersFor('Why is the square root of 2 irrational?', 'mathematics', 'real-numbers');
  const all = Object.values(layers).join(' ');
  assert.ok(wordCount(layers) >= 350, `expected expanded answer >=350 words, got ${wordCount(layers)}`);
  assert.match(all, /coprime|lowest terms/i, 'proof must state the coprime/lowest-terms assumption');
  assert.match(all, /assume/i, 'proof must show the assumption step');
  assert.match(all, /contradiction/i, 'proof must show the contradiction step');
});

test('detail expansion: explicit mark weight stays exam-faithful without expansion', async () => {
  const layers = await layersFor('Explain photosynthesis. (1 mark)', 'science', 'life-processes');
  const tags = layers.boardAnswer.match(/\[1 Mark\]/g) || [];
  assert.equal(tags.length, 1, `expected exactly 1 mark step, got ${tags.length}`);
  assert.doesNotMatch(layers.boardAnswer, /Detailed explanation:/i, 'explicit-mark answer must not grow detail block');
});

test('detail expansion: eli5 mode stays simple', async () => {
  const layers = await layersFor('Explain photosynthesis in detail', 'science', 'life-processes', 'eli5');
  assert.doesNotMatch(layers.boardAnswer, /Detailed explanation:/i, 'eli5 answer must not grow detail block');
});
