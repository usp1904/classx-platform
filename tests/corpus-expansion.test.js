import test from 'node:test';
import assert from 'node:assert/strict';
import { curriculum, supplements } from '../server/lib/data.js';
import { getIndex, ragStats } from '../server/lib/rag.js';
import { buildSupplementIndex } from '../scripts/sync-content.mjs';

test('B8 supplement sync is deterministic and matches generated data', () => {
  const first = buildSupplementIndex(curriculum);
  const second = buildSupplementIndex(curriculum);
  assert.deepEqual(second, first, 'supplement generation must be idempotent');
  assert.deepEqual(supplements, first, 'server/data/supplements.json must match source/supplements');
  assert.ok(first.packs.length >= 14, `expected at least 14 packs, got ${first.packs.length}`);
});

test('B8 supplement packs cover every target audience', () => {
  const audiences = new Set((supplements.packs || []).map((pack) => pack.audience));
  for (const audience of ['teacher', 'dsc', 'upsc', 'english']) {
    assert.ok(audiences.has(audience), `missing ${audience} supplement pack`);
  }
});

test('B8 supplement chunks are indexed with provenance', () => {
  const index = getIndex();
  index.ensureBuilt();
  const indexed = index.chunks.filter((chunk) => chunk.type === 'supplement');
  assert.equal(indexed.length, (supplements.packs || []).length);
  assert.equal(ragStats().supplementChunks, indexed.length);

  for (const chunk of indexed) {
    assert.ok(chunk.docId?.startsWith('supplement:'), `missing supplement docId for ${chunk.id}`);
    assert.ok(chunk.subjectId && chunk.chapterId && chunk.chapterName, `missing chapter metadata for ${chunk.id}`);
    assert.ok(chunk.source && chunk.audience, `missing source/audience for ${chunk.id}`);
    assert.match(chunk.checksum, /^[a-f0-9]{64}$/);
  }
});

test('B8 retrieval reaches teacher, DSC, UPSC, and English supplements', () => {
  const cases = [
    { query: 'teacher lesson plan quadratic discriminant', subjectId: 'mathematics', chapterId: 'quadratic-equations' },
    { query: 'DSC MGNREGA disguised unemployment rural household', subjectId: 'social-science', chapterId: 'sectors-of-the-indian-economy' },
    { query: 'UPSC federalism seventh schedule union list', subjectId: 'social-science', chapterId: 'federalism' },
    { query: 'English formal letter subject line marking', subjectId: 'english', chapterId: 'formal-letter' },
  ];

  for (const item of cases) {
    const { results } = getIndex().search(item.query, {
      subjectId: item.subjectId,
      chapterId: item.chapterId,
      limit: 5,
    });
    assert.ok(
      results.some((result) => result.type === 'supplement' && result.chapterId === item.chapterId),
      `expected ${item.chapterId} supplement for query: ${item.query}`,
    );
  }
});
