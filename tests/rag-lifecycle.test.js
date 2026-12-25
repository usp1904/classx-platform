import test from 'node:test';
import assert from 'node:assert/strict';
import { getIndex, ragStats } from '../server/lib/rag.js';

test('RAG lifecycle: delete and upsert propagate to search, postings, and stats', () => {
  const index = getIndex();
  index.ensureBuilt();
  const before = ragStats();
  assert.ok(before.indexed);
  assert.ok(before.chunks > 0);
  assert.match(before.graphVersion, /^[0-9a-f]{16}$/);
  assert.ok(before.graphNodes > 0);
  assert.ok(before.graphEdges > 0);

  const found = index.search('photosynthesis', {
    subjectId: 'science',
    chapterId: 'life-processes',
    limit: 5,
  });
  const target = found.results.find((result) => result.docId);
  assert.ok(target, 'expected a retrievable document in life-processes');
  const { docId } = target;
  const docChunkCount = index.docChunks.get(docId).size;
  assert.ok(docChunkCount > 0);

  const removed = index.deleteDocument(docId);
  assert.equal(removed.docId, docId);
  assert.equal(removed.deleted, docChunkCount);

  const afterDelete = ragStats();
  assert.equal(afterDelete.chunks, before.chunks - docChunkCount);
  assert.equal(afterDelete.documents, before.documents - 1);
  assert.equal(afterDelete.graphVersion, before.graphVersion);

  const missing = index.search('photosynthesis', {
    subjectId: 'science',
    chapterId: 'life-processes',
    limit: 8,
  });
  assert.equal(missing.results.some((result) => result.docId === docId), false);
  assert.equal(missing.diagnostics.candidates, afterDelete.chunks);

  const added = index.upsertDocument(docId, {
    subjectId: 'science',
    subjectName: 'Science',
    chapterId: 'life-processes',
    chapterName: 'Life Processes',
    unitId: 'unit-1',
    anchor: 'overview',
    id: 'science:life-processes:test:lifecycle',
    type: 'notes',
    title: 'Lifecycle propagation probe',
    text: 'Lifecycle propagation probe zeolite osmosis marker token for incremental upsert validation.',
    source: 'test',
    okfTopicIds: [],
  });
  assert.equal(added.deleted, 0);
  assert.equal(added.added, 1);

  const afterUpsert = ragStats();
  assert.equal(afterUpsert.chunks, before.chunks - docChunkCount + 1);
  assert.equal(afterUpsert.documents, before.documents);
  assert.equal(afterUpsert.graphVersion, before.graphVersion);

  const restored = index.search('lifecycle propagation probe zeolite', {
    subjectId: 'science',
    chapterId: 'life-processes',
    limit: 8,
  });
  const restoredResult = restored.results.find((result) => result.title === 'Lifecycle propagation probe');
  assert.ok(restoredResult, 'upserted chunk should be retrievable');
  assert.equal(restoredResult.docId, docId);

  const provenanceKeys = new Set();
  for (const chunk of index.chunks) {
    const key = `${chunk.docId}:${chunk.chunkIndex}`;
    assert.equal(provenanceKeys.has(key), false, `duplicate chunk key ${key}`);
    provenanceKeys.add(key);
  }

  const unknown = index.deleteDocument('missing:doc');
  assert.equal(unknown.deleted, 0);
});
