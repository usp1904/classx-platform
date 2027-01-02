import test from 'node:test';
import assert from 'node:assert/strict';
import { splitLong, textbookChunks, textbookStats } from '../server/lib/textbook-okf.js';
import { tokenize } from '../server/lib/rag.js';

const SENTENCES = [
  'Plants convert sunlight into chemical energy.',
  'Chlorophyll absorbs red and blue light.',
  'Carbon dioxide enters through leaf pores.',
  'Oxygen gas is released during the process.',
];

test('splitLong overlap preserves complete boundary sentences for keyword search', () => {
  const chunks = splitLong(SENTENCES.join(' '), 90, 45);
  assert.ok(chunks.length >= 2, 'expected text to be split');
  for (const chunk of chunks) assert.ok(chunk.length <= 90, `chunk exceeds max: ${chunk.length}`);
  assert.ok(chunks[0].endsWith(SENTENCES[1]), `chunk 0 ended mid-sentence: ${chunks[0]}`);
  assert.ok(chunks[1].startsWith(SENTENCES[1]), `chunk 1 did not start with whole overlap sentence: ${chunks[1]}`);
  assert.ok(chunks[1].endsWith(SENTENCES[2]), `chunk 1 ended mid-sentence: ${chunks[1]}`);
  assert.ok(chunks[2].startsWith(SENTENCES[2]), `chunk 2 did not start with whole overlap sentence: ${chunks[2]}`);
  const tokenSets = chunks.map((chunk) => new Set(tokenize(chunk)));
  assert.ok(tokenSets[0].has('chlorophyll') && tokenSets[1].has('chlorophyll'), 'boundary keyword must appear as a whole token in both adjacent chunks');
  assert.ok(tokenSets[1].has('carbon') && tokenSets[2].has('carbon'), 'second boundary keyword must appear as a whole token in both adjacent chunks');
});

test('splitLong overlap keeps whole words when no sentence boundary exists', () => {
  const words = Array.from({ length: 60 }, (_, i) => `word${i}`);
  const chunks = splitLong(words.join(' '), 120, 30);
  assert.ok(chunks.length >= 2, 'expected long text to be split');
  const all = [];
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 120, `chunk exceeds max: ${chunk.length}`);
    for (const token of chunk.split(/\s+/)) {
      assert.match(token, /^word\d+$/, `split produced partial word: ${token}`);
      all.push(token);
    }
  }
  assert.equal(new Set(all).size, words.length, 'all original words must survive chunking');
  for (let i = 1; i < chunks.length; i += 1) {
    const firstWord = chunks[i].split(/\s+/)[0];
    const prevWords = new Set(chunks[i - 1].split(/\s+/));
    assert.ok(prevWords.has(firstWord), `continuation chunk started without whole-word overlap: ${firstWord}`);
  }
});

test('textbook continuation chunks start on whole-word overlap boundaries', (t) => {
  if (textbookStats().chunks === 0) return t.skip('OKF textbook bundle not generated locally');
  const groups = new Map();
  for (const chunk of textbookChunks()) {
    const key = `${chunk.subjectId}:${chunk.chapterId}:${chunk.book}:${chunk.pdfPage}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(chunk);
  }
  let checked = 0;
  for (const [key, chunks] of groups) {
    for (let i = 1; i < chunks.length; i += 1) {
      const prevWords = new Set((chunks[i - 1].text.match(/[A-Za-z0-9]+/g) || []).map((word) => word.toLowerCase()));
      const firstWord = (chunks[i].text.match(/[A-Za-z0-9]+/) || [''])[0].toLowerCase();
      assert.ok(prevWords.has(firstWord), `${key} continuation starts mid-word: ${JSON.stringify(chunks[i].text.slice(0, 40))}`);
      checked += 1;
    }
  }
  assert.ok(checked > 0, 'expected multi-chunk textbook pages');
});
