import test from 'node:test';
import assert from 'node:assert/strict';
import { synthesizePedagogicalAnswer, runAgenticRag } from '../server/lib/agentic-rag.js';

function answer(question) {
  return synthesizePedagogicalAnswer({ question, subjectId: 'science', chapterId: 'electricity', chunks: [] });
}

test('tutor exam questions: a 1-mark request returns the authored 1-mark model answer', () => {
  const layers = answer("State Ohm's law.");
  assert.match(layers.boardAnswer, /V = IR/);
  assert.equal((layers.boardAnswer.match(/\[1 Mark\]/g) || []).length, 1, layers.boardAnswer);
  assert.match(layers.coreIntuition, /constant temperature/i);
});

test('tutor exam questions: a specific reaction question is not hijacked by a generic balancing question', () => {
  const layers = synthesizePedagogicalAnswer({
    question: 'Explain the reaction of calcium oxide with water. Write the balanced chemical equation and state the type of reaction.',
    subjectId: 'science',
    chapterId: 'chemical-reactions-and-equations',
    chunks: [],
  });
  assert.match(layers.boardAnswer, /Ca\(OH\)2|calcium hydroxide/i, layers.boardAnswer);
  assert.match(layers.boardAnswer, /CaO\s*\+\s*H2O/, layers.boardAnswer);
  assert.match(layers.boardAnswer, /combination/i, layers.boardAnswer);
  assert.doesNotMatch(layers.boardAnswer, /law of conservation of mass/i, layers.boardAnswer);
});

test('tutor exam questions: a 5-mark request returns the authored 5-mark answer with 5 scoreable steps', () => {
  const layers = answer('Derive the expression for heat produced by an electric current. Explain two useful applications and one harmful effect of the heating effect of current.');
  assert.match(layers.boardAnswer, /H = I/);
  const steps = layers.boardAnswer.match(/\[1 Mark\]/g) || [];
  assert.equal(steps.length, 5, layers.boardAnswer);
  assert.ok(layers.boardAnswer.split(/\s+/).length >= 90, 'authored 5-mark answer should be substantive');
  assert.match(layers.coreIntuition, /H = I²Rt|Current squared/i);
});


test('tutor routing: the selected UI chapter does not hijack a clear topic in the question', async () => {
  const previous = process.env.AGENTIC_RAG_PYTHON;
  process.env.AGENTIC_RAG_PYTHON = 'false';
  try {
    const result = await runAgenticRag({
      question: 'Explain the reaction of calcium oxide with water. Write the balanced chemical equation and state the type of reaction.',
      subjectId: 'mathematics',
      chapterId: 'real-numbers',
      intentMode: 'BOARD_EXAM',
    });
    assert.match(result.answerLayers.boardAnswer, /CaO\s*\+\s*H2O/, result.answerLayers.boardAnswer);
    assert.doesNotMatch(result.answerLayers.boardAnswer, /Euclid|HCF/i, result.answerLayers.boardAnswer);
  } finally {
    if (previous === undefined) delete process.env.AGENTIC_RAG_PYTHON;
    else process.env.AGENTIC_RAG_PYTHON = previous;
  }
});
