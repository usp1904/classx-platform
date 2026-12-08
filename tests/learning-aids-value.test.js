import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLearningAids } from '../server/lib/learning-aids.js';

const aids = buildLearningAids('science', 'electricity');
const byId = (id) => aids.aids.find((aid) => aid.id === id);

test('learning aids: uses the lesson real-life examples instead of generic filler', () => {
  const payload = JSON.stringify(aids.aids.map((aid) => aid.data));
  assert.doesNotMatch(payload, /Widely used in scientific analysis and real-life scenarios related to/);

  const keyideas = byId('keyideas').data;
  assert.ok(Array.isArray(keyideas) && keyideas.length > 0, 'key ideas should be populated');
  assert.ok(
    keyideas.every((idea) => typeof idea.realLife === 'string' && idea.realLife.length >= 20),
    'every key idea should carry the lesson real-life example',
  );
});

test('learning aids: authored exam questions carry marks and model answers', () => {
  const examNotes = byId('examnotes').data;
  const examEntries = examNotes.filter((row) => /^Exam Question/.test(row.type || ''));
  assert.ok(examEntries.length >= 5, `expected authored exam questions in Exam Notes, got ${examEntries.length}`);
  assert.ok(examEntries.every((row) => row.marks >= 1 && Array.isArray(row.steps) && row.steps.length >= 1));
  assert.ok(examEntries.some((row) => row.marks === 5), '5-mark answers must surface, not just 1-mark');

  const quizMe = byId('quizme').data;
  assert.ok(Array.isArray(quizMe.examQuestions) && quizMe.examQuestions.length >= 5);
  assert.ok(quizMe.examQuestions.some((q) => q.marks === 5 && q.steps.length === 5));
});

test('learning aids: cause/effect and memory hooks are grounded in chapter content', () => {
  const causeEffect = byId('causeeffect').data;
  assert.ok(Array.isArray(causeEffect) && causeEffect.length > 0, 'cause/effect should not be empty');
  assert.ok(causeEffect.every((row) => row.effect && row.effect.length >= 20), 'effects must be real content, not placeholders');

  const hooks = byId('storymethodwithmemoryhooks').data;
  assert.ok(Array.isArray(hooks) && hooks.length > 0, 'memory hooks should be populated');
  assert.ok(
    hooks.every((row) => !/Associate this concept with something you see daily/.test(row.memoryHook || '')),
    'memory hooks must not fall back to the generic placeholder sentence',
  );
});
