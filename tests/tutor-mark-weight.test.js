import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTargetMarks, synthesizePedagogicalAnswer } from '../server/lib/agentic-rag.js';

const CHUNKS = [
  { source_type: 'NCERT_TEXTBOOK', content: 'Electric current is the rate of flow of electric charge, I = Q/t; its SI unit is the ampere (A). Potential difference is work done per unit charge, V = W/Q, measured in volts (V).' },
  { source_type: 'CBSE_SQP', content: 'Apply I = Q/t after converting time to seconds, then state the unit of current.' },
];

function answerFor(question) {
  return synthesizePedagogicalAnswer({ question, subjectId: 'science', chapterId: 'electricity', chunks: CHUNKS });
}

test('mark-weight: explicit marks parsed and clamped', () => {
  assert.equal(parseTargetMarks('Do this question (1 mark)'), 1);
  assert.equal(parseTargetMarks('Answer the following 3 marks question'), 3);
  assert.equal(parseTargetMarks('Explain in detail. 5 marks'), 5);
  assert.equal(parseTargetMarks('worth 99 marks'), 6);
});

test('mark-weight: verb derives marks when not stated', () => {
  assert.equal(parseTargetMarks('Define electric current.'), 1);
  assert.equal(parseTargetMarks('Explain why the ammeter is connected in series.'), 3);
  assert.equal(parseTargetMarks('Derive the relation between current and potential difference.'), 5);
});

test('mark-weight: board answer step count matches the mark weight', () => {
  for (const marks of [1, 3, 5]) {
    const layers = answerFor(`Explain electric current and potential difference. (${marks} marks)`);
    const tags = layers.boardAnswer.match(/\[1 Mark\]/g) || [];
    assert.equal(tags.length, marks, `expected ${marks} mark steps, got ${tags.length}\n${layers.boardAnswer}`);
    assert.match(layers.boardAnswer, /\*\*[^*]+\*\*/, 'board answer still needs bold keywords');
  }
});

test('mark-weight: higher marks produce a longer, fuller answer', () => {
  const one = answerFor('State the unit of electric current. (1 mark)').boardAnswer;
  const five = answerFor('Explain electric current and potential difference. (5 marks)').boardAnswer;
  assert.ok(five.length > one.length * 2, `5-mark answer (${five.length}) should be much fuller than 1-mark (${one.length})`);
  assert.ok(five.split(/\s+/).length >= 80, `5-mark answer should read as a full board answer, got ${five.split(/\s+/).length} words`);
});
