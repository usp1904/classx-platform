import test from 'node:test';
import assert from 'node:assert/strict';
import { RunCheckpointStore } from '../server/lib/agents/checkpoint-store.js';

function createFakeRedis() {
  const values = new Map();
  const zsets = new Map();
  return {
    values,
    async get(key) { return values.get(key) ?? null; },
    async setEx(key, _ttl, value) { values.set(key, value); },
    async zAdd(key, member) {
      const items = zsets.get(key) || new Map();
      const list = Array.isArray(member) ? member : [member];
      for (const entry of list) items.set(entry.value, entry.score);
      zsets.set(key, items);
    },
    async zRemRangeByRank(key, start, stop) {
      const items = zsets.get(key);
      if (!items) return;
      const sorted = [...items.entries()].sort((a, b) => a[1] - b[1]);
      const end = stop < 0 ? sorted.length + stop + 1 : stop + 1;
      for (const [value] of sorted.slice(start, end)) items.delete(value);
    },
    async zRevRange(key, start, stop) {
      const items = zsets.get(key);
      if (!items) return [];
      const sorted = [...items.entries()].sort((a, b) => b[1] - a[1]).map(([value]) => value);
      return sorted.slice(start, stop + 1);
    },
  };
}

test('checkpoint store: persists runs to shared Redis and another instance can read them', async () => {
  const redis = createFakeRedis();
  const writer = new RunCheckpointStore({ getClient: () => redis, isReady: () => true, ttlMs: 60000, maxRuns: 5 });
  const reader = new RunCheckpointStore({ getClient: () => redis, isReady: () => true, ttlMs: 60000, maxRuns: 5 });
  const run = writer.start({ kind: 'learning-aid-ask', subjectId: 'mathematics', chapterId: 'real-numbers', questionHash: 'abc123' });
  writer.stage(run.id, 'received', 'completed', { ok: true });
  writer.stage(run.id, 'completed', 'completed', { ok: true });
  writer.finish(run.id, 'completed', { alignment: { alignedTopics: 1 } });
  await writer.flush();

  const fetched = await reader.getAsync(run.id);
  assert.ok(fetched, 'second instance should read persisted checkpoint');
  assert.equal(fetched.status, 'completed');
  assert.equal(fetched.stages.length, 2);
  assert.deepEqual(fetched.summary, { alignment: { alignedTopics: 1 } });
  const listed = await reader.listAsync({ kind: 'learning-aid-ask' });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, run.id);
  assert.equal(reader.stats().backend, 'redis+memory');
});

test('checkpoint store: caps persisted index and keeps newest runs', async () => {
  const redis = createFakeRedis();
  const store = new RunCheckpointStore({ getClient: () => redis, isReady: () => true, ttlMs: 60000, maxRuns: 2 });
  const runs = [store.start({ kind: 'ask' }), store.start({ kind: 'ask' }), store.start({ kind: 'ask' })];
  await store.flush();
  const listed = await store.listAsync({ kind: 'ask' });
  assert.equal(listed.length, 2);
  assert.ok(listed.some((run) => run.id === runs[2].id), 'newest run should be retained');
});

test('checkpoint store: Redis failure degrades to memory and increments error counter', async () => {
  const broken = {
    async get() { throw new Error('redis down'); },
    async setEx() { throw new Error('redis down'); },
    async zAdd() { throw new Error('redis down'); },
    async zRemRangeByRank() { throw new Error('redis down'); },
    async zRevRange() { throw new Error('redis down'); },
  };
  const store = new RunCheckpointStore({ getClient: () => broken, isReady: () => true });
  const run = store.start({ kind: 'ask' });
  store.stage(run.id, 'received', 'completed');
  await store.flush();
  const local = await store.getAsync(run.id);
  assert.equal(local.id, run.id, 'local memory fallback still serves the run');
  const stats = store.stats();
  assert.equal(stats.backend, 'memory');
  assert.ok(stats.redisErrors > 0);
});
