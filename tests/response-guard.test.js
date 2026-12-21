import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateTutorResponse,
  applyValidationGate,
  validateLearningAidResponse,
  applyLearningAidValidationGate,
  createTutorCache,
  tutorCacheKey,
  createHybridTutorCache,
} from '../server/lib/response-guard.js';

const grounded = {
  ok: true,
  answerLayers: { board: { answer: 'grounded answer' } },
  sources: [{ chunkId: 'a' }, { chunkId: 'b' }],
  retrieval: { usedChunkIds: ['a', 'b', 'c'], blocked: false },
  provider: { mode: 'grounded-fallback' },
};

test('response-guard: well-formed grounded response passes both checks', () => {
  const v = validateTutorResponse(grounded);
  assert.equal(v.passed, true);
  assert.deepEqual(v.reasons, []);
  assert.deepEqual(v.filteredSources.map((s) => s.chunkId), ['a', 'b']);
});

test('response-guard: citation leak fails subset check and is filtered out', () => {
  const leaked = { ...grounded, sources: [{ chunkId: 'a' }, { chunkId: 'outside' }] };
  const v = validateTutorResponse(leaked);
  assert.equal(v.passed, false);
  assert.ok(v.reasons.includes('citation_mismatch'));
  assert.deepEqual(v.filteredSources.map((s) => s.chunkId), ['a']);
  const gated = applyValidationGate(leaked);
  assert.equal(gated.ok, false);
  assert.deepEqual(gated.sources.map((s) => s.chunkId), ['a']);
  assert.equal(gated.validation.passed, false);
});

test('response-guard: ok response without layers is never shared as ok', () => {
  const thin = { ...grounded, answerLayers: null };
  const v = validateTutorResponse(thin);
  assert.equal(v.passed, false);
  assert.ok(v.reasons.includes('missing_layers'));
  assert.equal(applyValidationGate(thin).ok, false);
});

test('response-guard: security-guard blocked response must not claim ok', () => {
  const blocked = {
    ok: true,
    answerLayers: { board: { answer: 'x' } },
    sources: [{ chunkId: 'a' }],
    retrieval: { usedChunkIds: ['a'], blocked: true },
    provider: { mode: 'security-guard' },
  };
  const v = validateTutorResponse(blocked);
  assert.equal(v.passed, false);
  assert.ok(v.reasons.includes('blocked_claims_ok'));
});

test('response-guard: honest refusal (ok=false) passes and stays unchanged in shape', () => {
  const refusal = { ok: false, answerLayers: null, sources: [], retrieval: { usedChunkIds: [], blocked: false } };
  assert.equal(validateTutorResponse(refusal).passed, true);
  const gated = applyValidationGate(refusal);
  assert.equal(gated.ok, false);
  assert.equal(gated.validation.passed, true);
});

test('tutor cache: hit within TTL, miss after expiry, clone isolation, cap eviction', () => {
  const cache = createTutorCache({ ttlMs: 1000, maxEntries: 2 });
  const t0 = 100000;
  cache.set('k1', { ok: true, answerLayers: { a: 1 } }, t0);
  const hit = cache.get('k1', t0 + 10);
  assert.equal(hit.ok, true);
  hit.answerLayers.a = 99;
  assert.equal(cache.get('k1', t0 + 20).answerLayers.a, 1, 'cached copy must be isolated from callers');
  assert.equal(cache.get('k1', t0 + 1001), null, 'expired entry misses');
  cache.set('k2', { ok: true }, t0 + 2000);
  cache.set('k3', { ok: true }, t0 + 2001);
  cache.set('k4', { ok: true }, t0 + 2002);
  assert.equal(cache.get('k2', t0 + 2003), null, 'oldest evicted beyond cap');
  assert.ok(cache.get('k4', t0 + 2003));
});

function fakeRedis() {
  return {
    store: new Map(),
    calls: { get: 0, setEx: 0 },
    fail: false,
    async get(k) { this.calls.get++; if (this.fail) throw new Error('redis down'); return this.store.get(k) ?? null; },
    async setEx(k, ttl, v) { this.calls.setEx++; if (this.fail) throw new Error('redis down'); this.store.set(k, v); this.lastTtl = ttl; return 'OK'; },
  };
}

test('hybrid cache: writes memory + redis with TTL, reads L1 first', async () => {
  const fake = fakeRedis();
  const hybrid = createHybridTutorCache({ memory: createTutorCache({ ttlMs: 60000, maxEntries: 10 }), getClient: () => fake, isReady: () => true, ttlMs: 60000 });
  await hybrid.set('k1', { ok: true, v: 1 });
  assert.equal(fake.lastTtl, 60);
  assert.ok(fake.store.has('classx:tutorcache:k1'));
  assert.deepEqual(await hybrid.get('k1'), { ok: true, v: 1 });
});

test('hybrid cache: redis-only entry (other instance) is found and promoted to memory', async () => {
  const fake = fakeRedis();
  fake.store.set('classx:tutorcache:k9', JSON.stringify({ ok: true, v: 9 }));
  const hybrid = createHybridTutorCache({ memory: createTutorCache({ ttlMs: 60000, maxEntries: 10 }), getClient: () => fake, isReady: () => true, ttlMs: 60000 });
  assert.deepEqual(await hybrid.get('k9'), { ok: true, v: 9 });
  fake.fail = true;
  assert.deepEqual(await hybrid.get('k9'), { ok: true, v: 9 }, 'promoted L1 entry survives redis outage');
});

test('hybrid cache: redis errors never throw; memory-only mode when redis not ready', async () => {
  const fake = fakeRedis();
  fake.fail = true;
  const hybrid = createHybridTutorCache({ memory: createTutorCache({ ttlMs: 60000, maxEntries: 10 }), getClient: () => fake, isReady: () => true, ttlMs: 60000 });
  await hybrid.set('k2', { ok: true, v: 2 });
  assert.deepEqual(await hybrid.get('k2'), { ok: true, v: 2 });

  const fake2 = fakeRedis();
  const memOnly = createHybridTutorCache({ memory: createTutorCache({ ttlMs: 60000, maxEntries: 10 }), getClient: () => fake2, isReady: () => false, ttlMs: 60000 });
  await memOnly.set('k3', { ok: true, v: 3 });
  assert.deepEqual(await memOnly.get('k3'), { ok: true, v: 3 });
  assert.equal(fake2.calls.get + fake2.calls.setEx, 0, 'redis untouched when not ready');
  assert.match(memOnly.snapshot().backend, /memory/);
});

test('tutor cache key: normalized question + mode/subject/chapter/persona, history excluded by caller', () => {
  const a = tutorCacheKey({ question: '  What is DNA? ', mode: 'board', subjectId: 'science', chapterId: 'heredity-and-evolution', persona: null });
  const b = tutorCacheKey({ question: 'what is dna?', mode: 'board', subjectId: 'science', chapterId: 'heredity-and-evolution', persona: null });
  assert.equal(a, b);
  const c = tutorCacheKey({ question: 'What is DNA?', mode: 'eli5', subjectId: 'science', chapterId: 'heredity-and-evolution', persona: null });
  assert.notEqual(a, c);
});

const learningAid = {
  ok: true,
  answer: 'A grounded synthesized answer.',
  sources: [{ chunkId: 'a' }, { chunkId: 'b' }],
  retrieval: { usedChunkIds: ['a', 'b'] },
};

test('response-guard: learning-aid answer needs real text and cited chunks', () => {
  assert.equal(validateLearningAidResponse(learningAid).passed, true);
  const thin = validateLearningAidResponse({ ...learningAid, answer: '   ' });
  assert.equal(thin.passed, false);
  assert.ok(thin.reasons.includes('missing_answer'));
  const leaked = validateLearningAidResponse({ ...learningAid, sources: [{ chunkId: 'a' }, { chunkId: 'outside' }] });
  assert.equal(leaked.passed, false);
  assert.ok(leaked.reasons.includes('citation_mismatch'));
  assert.deepEqual(leaked.filteredSources.map((s) => s.chunkId), ['a']);
});

test('response-guard: failed learning-aid validation withholds the answer', () => {
  const gated = applyLearningAidValidationGate({ ...learningAid, sources: [{ chunkId: 'outside' }] });
  assert.equal(gated.ok, false);
  assert.equal(gated.validation.passed, false);
  assert.match(gated.answer, /withheld/i);
  assert.deepEqual(gated.sources, []);
});