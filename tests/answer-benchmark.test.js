import test from 'node:test';
import assert from 'node:assert/strict';
import { synthesizePedagogicalAnswer } from '../server/lib/agentic-rag.js';
import { getLesson } from '../server/lib/data.js';
import { getIndex } from '../server/lib/rag.js';

// Benchmark harness: NCERT exercise questions with original value-point
// expectations (own keywords only — no reference text reproduced).
// A passing answer must actually SOLVE the asked problem with the numeric
// steps / value points a board examiner pays for, not dump chunk text.
async function ask(question, subjectId, chapterId) {
  const lesson = getLesson(subjectId, chapterId);
  const index = getIndex();
  const res = await index.search(question, { subjectId, chapterId });
  const chunks = res?.results || res?.candidates || res?.chunks || [];
  const layers = synthesizePedagogicalAnswer({
    question,
    mode: 'board',
    subjectId,
    chapterId,
    lesson,
    chunks,
    intentMode: 'BOARD_EXAM',
  });
  return layers?.boardAnswer || '';
}

test('benchmark maths: Euclid HCF 135/225 shows the actual division steps and answer', async () => {
  const board = await ask("Use Euclid's division algorithm to find the HCF of 135 and 225", 'mathematics', 'real-numbers');
  assert.match(board, /225\s*=\s*135/, 'first Euclid step present');
  assert.match(board, /45/, 'HCF 45 present');
});

test('benchmark maths: HCF exercise match is curriculum-corpus independent (no retrieved chunks)', async () => {
  const { synthesizePedagogicalAnswer: synth } = await import('../server/lib/agentic-rag.js');
  const layers = synth({
    question: "Use Euclid's division algorithm to find the HCF of 135 and 225",
    mode: 'board',
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
    lesson: getLesson('mathematics', 'real-numbers'),
    chunks: [],
    intentMode: 'BOARD_EXAM',
  });
  assert.match(layers.boardAnswer, /225\s*=\s*135/, 'exact exercise steps emitted without retrieved chunks');
  assert.match(layers.boardAnswer, /45/, 'HCF present');
});

test('benchmark maths: square-of-integer proof shows case forms 3m and 3m + 1', async () => {
  const board = await ask('Use Euclid\'s division lemma to show that the square of any positive integer is either of the form 3m or 3m + 1 for some integer m', 'mathematics', 'real-numbers');
  assert.match(board, /3q/, 'lemma case variable present');
  assert.match(board, /3m \+ 1/, 'concluded form present');
});

test('benchmark science: autotrophic conditions include stomata, chlorophyll and a byproduct', async () => {
  const board = await ask('What are the necessary conditions for autotrophic nutrition and what are its byproducts?', 'science', 'life-processes');
  const low = board.toLowerCase();
  assert.ok(low.includes('stomata') || low.includes('carbon dioxide'), 'CO2/stomata condition present');
  assert.ok(low.includes('chlorophyll'), 'chlorophyll present');
  assert.ok(low.includes('starch') || low.includes('oxygen') || low.includes('carbohydrate'), 'byproduct/storage present');
});

test('benchmark science: aerobic vs anaerobic names the site difference', async () => {
  const board = await ask('What are the differences between aerobic and anaerobic respiration? Name some organisms that use the anaerobic mode of respiration.', 'science', 'life-processes');
  const low = board.toLowerCase();
  assert.ok(low.includes('aerobic') && low.includes('anaerobic'), 'both modes named');
  assert.ok(low.includes('mitochondria') || low.includes('cytoplasm'), 'site named');
});

test('benchmark english: formal letter answer produces the letter opening on the asked problem', async () => {
  const board = await ask('Write a formal letter to the Municipal Commissioner about overflowing drains in your locality, in the correct format', 'english', 'formal-letter');
  const low = board.toLowerCase();
  assert.ok(low.includes('drain'), 'letter addresses the overflowing drains problem');
  assert.ok(low.includes('gandhi market') || low.includes('municipal commissioner') || low.includes('subject:'), 'letter opening/locality present');
});

test('benchmark social: non-cooperation answer carries the movement dates and trigger', async () => {
  const board = await ask('Why did Mahatma Gandhi decide to launch the Non-Cooperation Movement? Explain the effects of the Non-Cooperation Movement on Indian society.', 'social-science', 'nationalism-in-india');
  const low = board.toLowerCase();
  assert.ok(low.includes('non-cooperation') || low.includes('non cooperation'), 'movement named');
  assert.ok(low.includes('1920') || low.includes('1921') || low.includes('1922'), 'movement date present');
});

test('benchmark social: why-launch Non-Cooperation answer selects launch causes and effects, not withdrawal', async () => {
  const board = await ask('Why did Mahatma Gandhi decide to launch the Non-Cooperation Movement? Explain the effects of the Non-Cooperation Movement on Indian society.', 'social-science', 'nationalism-in-india');
  const low = board.toLowerCase();
  const causes = ['first world war', 'rowlatt', 'jallianwala', 'khilafat'].filter((term) => low.includes(term));
  assert.ok(causes.length >= 2, `expected at least two launch causes, got: ${causes.join(', ') || 'none'}`);
  assert.ok(['spread', 'boycott', 'students', 'peasants', 'swaraj'].some((term) => low.includes(term)), 'effects of the movement present');
  assert.ok(!low.includes('chauri') && !low.includes('withdrew'), 'withdrawal must not hijack a launch question');
});

test('benchmark science: calcium oxide reaction answer stays on CaO + H2O and combination type', async () => {
  const board = await ask('Explain the reaction of calcium oxide with water. Write the balanced chemical equation and state the type of reaction.', 'science', 'chemical-reactions-and-equations');
  assert.match(board, /CaO\s*\+\s*H2O/, 'balanced equation present');
  assert.match(board, /Ca\(OH\)2|calcium hydroxide/i, 'product present');
  assert.match(board, /combination/i, 'reaction type present');
  assert.doesNotMatch(board, /thermal decomposition|CaCO3|carbon dioxide/i, 'unrelated decomposition example must not be selected');
});
