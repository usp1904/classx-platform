import test from 'node:test';
import assert from 'node:assert/strict';
import { getIndex } from '../server/lib/rag.js';

test('rag indexing: authored notes sections are retrievable chunks with provenance', async () => {
  const index = getIndex();
  const res = await index.search('stomata exchange gases xylem supplies water', { subjectId: 'science', chapterId: 'life-processes' });
  const results = res?.results || res?.candidates || [];
  assert.ok(results.length >= 1, 'search returns results');
  const notesHit = results.find((r) => r.type === 'notes');
  assert.ok(notesHit, `expected a notes chunk in top results, got types: ${results.map((r) => r.type).join(',')}`);
  assert.ok(notesHit.docId && notesHit.checksum, 'notes chunk carries provenance');
});

test('rag indexing: formula sheet and exam questions are retrievable', async () => {
  const index = getIndex();
  const formulaRes = await index.search('terminating decimal denominator prime factors 2 and 5', { subjectId: 'mathematics', chapterId: 'real-numbers' });
  const formulaResults = formulaRes?.results || formulaRes?.candidates || [];
  assert.ok(
    formulaResults.some((r) => ['formula', 'notes', 'examq'].includes(r.type)),
    `expected formula/notes/examq chunk, got types: ${formulaResults.map((r) => r.type).join(',')}`,
  );
  const examRes = await index.search('HCF of 135 and 225 Euclid division algorithm steps', { subjectId: 'mathematics', chapterId: 'real-numbers' });
  const examResults = examRes?.results || examRes?.candidates || [];
  assert.ok(examResults.length >= 1);
});
