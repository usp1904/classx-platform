import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { getIndex } from '../server/lib/rag.js';
import { MultimodelRag } from '../server/lib/rag-multimodel.js';
import { QdrantStore, qdrantPointId, resolveQdrantConfig, getQdrantStore } from '../server/lib/qdrant-store.js';

function createFakeQdrant() {
  const collections = new Map();
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const json = body ? JSON.parse(body) : null;
    requests.push({ method: req.method, url: req.url, body: json });
    const send = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    const url = new URL(req.url, 'http://127.0.0.1');
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] !== 'collections') return send(404, { status: { error: 'not found' } });
    const name = parts[1];
    if (parts.length === 2 && req.method === 'GET') {
      const col = collections.get(name);
      if (!col) return send(404, { status: { error: 'collection not found' } });
      return send(200, { result: { status: 'green', points_count: col.points.size } });
    }
    if (parts.length === 2 && req.method === 'PUT') {
      collections.set(name, { config: json, points: new Map() });
      return send(200, { result: true });
    }
    if (parts.length === 2 && req.method === 'DELETE') {
      collections.delete(name);
      return send(200, { result: true });
    }
    const col = collections.get(name);
    if (!col) return send(404, { status: { error: 'collection not found' } });
    if (parts[2] === 'points' && parts[3] === 'delete' && req.method === 'POST') {
      const docId = (json?.filter?.must || []).find((clause) => clause.key === 'docId')?.match?.value;
      for (const [id, point] of col.points) {
        if (point.payload.docId === docId) col.points.delete(id);
      }
      return send(200, { result: { status: 'completed' } });
    }
    if (parts[2] === 'points' && req.method === 'PUT') {
      for (const point of json?.points || []) col.points.set(point.id, point);
      return send(200, { result: { status: 'completed' } });
    }
    if (parts[2] === 'points' && parts[3] === 'search' && req.method === 'POST') {
      const must = json?.filter?.must || [];
      const hits = [];
      for (const point of col.points.values()) {
        const matches = must.every((clause) => {
          const value = point.payload[clause.key];
          if (clause.match?.any) return clause.match.any.includes(value);
          return value === clause.match?.value;
        });
        if (matches) hits.push({ id: point.id, score: 0.9, payload: point.payload });
      }
      return send(200, { result: hits.slice(0, json?.limit || 10) });
    }
    return send(404, { status: { error: 'unsupported route' } });
  });
  return {
    requests,
    collections,
    async start() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      this.url = `http://127.0.0.1:${server.address().port}`;
      return this;
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

test('Qdrant config is disabled without QDRANT_URL and uses zero-dep REST defaults', () => {
  const disabled = resolveQdrantConfig({});
  assert.equal(disabled.enabled, false);
  const enabled = resolveQdrantConfig({ QDRANT_URL: 'http://127.0.0.1:6333/', QDRANT_COLLECTION: 'classx_test' });
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.url, 'http://127.0.0.1:6333');
  assert.equal(enabled.collection, 'classx_test');
  assert.ok(qdrantPointId('science:life-processes:concept:0') > 0);
  assert.ok(qdrantPointId('science:life-processes:concept:0') <= Number.MAX_SAFE_INTEGER);
});

test('Qdrant store syncs active 512-dim chunks and skips unchanged collections', async () => {
  const fake = await createFakeQdrant().start();
  try {
    const store = new QdrantStore({ url: fake.url, collection: 'classx_test', batchSize: 512 });
    const index = getIndex();
    index.ensureBuilt();
    const result = await store.syncFromIndex(index);
    assert.equal(result.synced, true);
    assert.equal(result.points, index.activeCount);
    assert.equal(store.ready, true);

    const create = fake.requests.find((r) => r.method === 'PUT' && r.url === '/collections/classx_test');
    assert.deepEqual(create.body.vectors, { size: 512, distance: 'Cosine' });
    const upserts = fake.requests.filter((r) => r.method === 'PUT' && r.url.startsWith('/collections/classx_test/points'));
    assert.ok(upserts.length > 1, 'expected batched upserts');
    const point = upserts[0].body.points[0];
    assert.equal(point.vector.length, 512);
    assert.ok(point.payload.chunkId && point.payload.chunkKey && point.payload.docId && point.payload.chapterId);
    const uniqueIds = new Set(upserts.flatMap((r) => r.body.points.map((p) => p.id)));
    assert.equal(uniqueIds.size, index.activeCount, 'every chunk needs a unique Qdrant point id');

    const upsertCount = upserts.length;
    const second = await store.syncFromIndex(index);
    assert.equal(second.skipped, true);
    const secondUpserts = fake.requests.filter((r) => r.method === 'PUT' && r.url.startsWith('/collections/classx_test/points'));
    assert.equal(secondUpserts.length, upsertCount, 'unchanged collection should not be re-upserted');
  } finally {
    await fake.close();
  }
});

test('Qdrant store searches with subject filter and deletes by docId', async () => {
  const fake = await createFakeQdrant().start();
  try {
    const store = new QdrantStore({ url: fake.url, collection: 'classx_test' });
    const index = getIndex();
    index.ensureBuilt();
    await store.syncFromIndex(index);
    const hits = await store.search(new Float32Array(512).fill(0.01), { subjectId: 'science', limit: 5 });
    assert.ok(hits.length > 0);
    assert.ok(hits.every((hit) => hit.chunkId && hit.chunkKey));
    const searchReq = fake.requests.filter((r) => r.url.includes('/points/search')).at(-1);
    assert.equal(searchReq.body.filter.must[0].key, 'subjectId');
    assert.equal(searchReq.body.filter.must[0].match.value, 'science');

    const col = fake.collections.get('classx_test');
    const docId = [...col.points.values()][0].payload.docId;
    await store.deleteDocument(docId);
    assert.equal([...col.points.values()].some((p) => p.payload.docId === docId), false);
  } finally {
    await fake.close();
  }
});

test('RAG document lifecycle propagates upserts and deletes to the ready Qdrant store', async () => {
  const snapshot = process.env.QDRANT_URL;
  const fake = await createFakeQdrant().start();
  try {
    process.env.QDRANT_URL = fake.url;
    process.env.QDRANT_COLLECTION = 'classx_lifecycle';
    const store = getQdrantStore();
    await store.ensureCollection();
    store.ready = true;
    const index = getIndex();
    index.ensureBuilt();
    const docId = 'science:life-processes:qdrant-lifecycle-probe';
    const chunk = {
      subjectId: 'science',
      subjectName: 'Science',
      chapterId: 'life-processes',
      chapterName: 'Life Processes',
      unitId: 'unit-1',
      anchor: 'overview',
      id: `${docId}:chunk`,
      type: 'notes',
      title: 'Qdrant lifecycle probe',
      text: 'Qdrant lifecycle probe zeolite osmosis token.',
      source: 'test',
      okfTopicIds: [],
    };
    const added = index.upsertDocument(docId, chunk);
    assert.equal(added.added, 1);
    await store.flush();
    const deleteDocId = [...fake.collections.get('classx_lifecycle').points.values()].map((p) => p.payload.docId);
    assert.ok(deleteDocId.includes(docId), 'upsert should reach Qdrant');
    const deleted = index.deleteDocument(docId);
    assert.equal(deleted.deleted, 1);
    await store.flush();
    const remaining = [...fake.collections.get('classx_lifecycle').points.values()].map((p) => p.payload.docId);
    assert.equal(remaining.includes(docId), false, 'delete should reach Qdrant');
  } finally {
    if (snapshot === undefined) delete process.env.QDRANT_URL;
    else process.env.QDRANT_URL = snapshot;
    delete process.env.QDRANT_COLLECTION;
    await fake.close();
  }
});

test('MultimodelRag merges Qdrant hit candidates and falls back to local on error', async () => {
  const base = getIndex();
  base.ensureBuilt();
  const target = base.chunks.find((chunk) => chunk && !chunk.deleted && chunk.chapterId === 'real-numbers' && chunk.type === 'concept');
  assert.ok(target, 'expected a real-numbers concept chunk');
  const fakeQdrant = {
    enabled: true,
    ready: true,
    snapshot: () => ({ enabled: true, status: 'ready' }),
    search: async () => [{ chunkId: target.id, chunkKey: `${target.docId}:${target.chunkIndex}`, score: 0.99 }],
  };
  const rag = new MultimodelRag({ qdrant: fakeQdrant });
  const out = await rag.search('quadratic irrational numbers', { subjectId: 'mathematics', chapterId: 'real-numbers', limit: 4 });
  assert.equal(out.diagnostics.qdrant.mode, 'qdrant-hybrid');
  assert.ok(out.results.some((r) => r.id === target.id));

  const broken = new MultimodelRag({
    qdrant: { ...fakeQdrant, search: async () => { throw new Error('qdrant down'); } },
  });
  const fallback = await broken.search('real numbers', { subjectId: 'mathematics', chapterId: 'real-numbers', limit: 3 });
  assert.equal(fallback.diagnostics.qdrant.mode, 'local-fallback');
  assert.ok(fallback.results.length > 0);
  assert.match(fallback.diagnostics.qdrant.error, /qdrant down/);
});
