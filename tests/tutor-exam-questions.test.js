import test from 'node:test';
import assert from 'node:assert/strict';
import { synthesizePedagogicalAnswer } from '../server/lib/agentic-rag.js';

function answer(question) {
  return synthesizePedagogicalAnswer({ question, subjectId: 'science', chapterId: 'electricity', chunks: [] });
}

test('tutor exam questions: a 1-mark request returns the authored 1-mark model answer', () => {
  const layers = answer("State Ohm's law.");
  assert.match(layers.boardAnswer, /V = IR/);
  assert.equal((layers.boardAnswer.match(/\[1 Mark\]/g) || []).length, 1, layers.boardAnswer);
  assert.match(layers.coreIntuition, /constant temperature/i);
});

test('tutor exam questions: a 5-mark request returns the authored 5-mark answer with 5 scoreable steps', () => {
  const layers = answer('Derive the expression for heat produced by an electric current. Explain two useful applications and one harmful effect of the heating effect of current.');
  assert.match(layers.boardAnswer, /H = I/);
  const steps = layers.boardAnswer.match(/\[1 Mark\]/g) || [];
  assert.equal(steps.length, 5, layers.boardAnswer);
  assert.ok(layers.boardAnswer.split(/\s+/).length >= 90, 'authored 5-mark answer should be substantive');
  assert.match(layers.coreIntuition, /H = I²Rt|Current squared/i);
});
