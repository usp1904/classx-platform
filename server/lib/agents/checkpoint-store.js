// Checkpoint/session state for agentic pipelines. Memory-first TTL store; safe
// to call from tests and request handlers. Hooks are fire-and-forget observers.
import crypto from 'node:crypto';
import { getRedis, isRedisReady } from '../session-store.js';

const DEFAULT_TTL_MS = 30 * 60 * 1000;
const DEFAULT_MAX_RUNS = 200;

const iso = () => new Date().toISOString();

const hooks = new Map();

export function registerHook(event, handler) {
  if (!event || typeof handler !== 'function') return () => {};
  const list = hooks.get(event) || [];
  list.push(handler);
  hooks.set(event, list);
  return () => {
    const current = hooks.get(event) || [];
    hooks.set(event, current.filter((fn) => fn !== handler));
  };
}

export function emitHook(event, payload) {
  const list = hooks.get(event) || [];
  for (const handler of list) {
    try { handler(payload); } catch { /* hooks must never break a request */ }
  }
}

const REDIS_PREFIX = 'classx:checkpoint:';
const REDIS_INDEX = 'classx:checkpoint:index';

function cloneRun(run) {
  return { ...run, stages: (run.stages || []).map((stage) => ({ ...stage })) };
}

export class RunCheckpointStore {
  constructor({ ttlMs = DEFAULT_TTL_MS, maxRuns = DEFAULT_MAX_RUNS, getClient = null, isReady = null } = {}) {
    this.ttlMs = ttlMs;
    this.maxRuns = maxRuns;
    this.runs = new Map();
    this.getClient = getClient || (() => getRedis());
    this.isReady = isReady || (() => isRedisReady());
    this.redisErrors = 0;
    this.pending = new Set();
  }

  noteRedisError() {
    this.redisErrors += 1;
    this.lastRedisErrorAt = Date.now();
  }

  redisClient() {
    try {
      if (!this.isReady?.()) return null;
      return this.getClient?.() || null;
    } catch {
      this.noteRedisError();
      return null;
    }
  }

  track(promise) {
    this.pending.add(promise);
    promise.finally(() => this.pending.delete(promise));
  }

  persist(run) {
    const client = this.redisClient();
    if (!client) return;
    const payload = JSON.stringify(run);
    const task = (async () => {
      try {
        await client.setEx(`${REDIS_PREFIX}${run.id}`, Math.max(1, Math.ceil(this.ttlMs / 1000)), payload);
        await client.zAdd(REDIS_INDEX, [{ score: run.updatedAtMs, value: run.id }]);
        await client.zRemRangeByRank(REDIS_INDEX, 0, -(this.maxRuns + 1));
      } catch {
        this.noteRedisError();
      }
    })();
    this.track(task);
  }

  async flush() {
    while (this.pending.size) {
      await Promise.allSettled([...this.pending]);
    }
  }

  prune(now = Date.now()) {
    for (const [id, run] of this.runs) {
      if (now - run.updatedAtMs > this.ttlMs) this.runs.delete(id);
    }
    while (this.runs.size > this.maxRuns) {
      const oldest = this.runs.keys().next().value;
      if (oldest === undefined) break;
      this.runs.delete(oldest);
    }
  }

  start({ kind = 'learning-aid', subjectId = null, chapterId = null, aidId = null, questionHash = null, metadata = {} } = {}) {
    this.prune();
    const id = `run_${crypto.randomUUID()}`;
    const now = Date.now();
    const run = {
      id,
      kind,
      subjectId,
      chapterId,
      aidId,
      questionHash,
      status: 'running',
      stages: [],
      metadata,
      createdAt: iso(),
      updatedAt: iso(),
      updatedAtMs: now,
    };
    this.runs.set(id, run);
    this.persist(run);
    return run;
  }

  stage(id, name, status = 'completed', detail = null) {
    const run = this.runs.get(id);
    if (!run) return null;
    const now = Date.now();
    const entry = {
      name,
      status,
      detail: detail && typeof detail === 'object' ? detail : (detail ?? null),
      at: iso(),
      elapsedMs: now - run.updatedAtMs,
    };
    run.stages.push(entry);
    run.updatedAt = entry.at;
    run.updatedAtMs = now;
    this.persist(run);
    emitHook('checkpoint', { id: run.id, kind: run.kind, stage: entry, status: run.status });
    return entry;
  }

  finish(id, status = 'completed', summary = {}) {
    const run = this.runs.get(id);
    if (!run) return null;
    run.status = status;
    run.summary = summary && typeof summary === 'object' ? summary : {};
    run.updatedAt = iso();
    run.updatedAtMs = Date.now();
    this.persist(run);
    emitHook(`checkpoint:${status}`, { id: run.id, kind: run.kind, summary: run.summary });
    return run;
  }

  get(id) {
    this.prune();
    const run = this.runs.get(id);
    return run ? { ...run, stages: run.stages.map((s) => ({ ...s })) } : null;
  }

  list({ kind, limit = 20 } = {}) {
    this.prune();
    return [...this.runs.values()]
      .filter((run) => !kind || run.kind === kind)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, Math.max(1, Number(limit) || 20))
      .map((run) => ({ ...run, stages: run.stages.map((s) => ({ ...s })) }));
  }

  async getAsync(id) {
    const local = this.get(id);
    if (local) return local;
    const client = this.redisClient();
    if (!client) return null;
    try {
      const raw = await client.get(`${REDIS_PREFIX}${id}`);
      if (!raw) return null;
      const run = JSON.parse(raw);
      if (!run || typeof run !== 'object') return null;
      if (Date.now() - Number(run.updatedAtMs || 0) > this.ttlMs) return null;
      this.runs.set(run.id, run);
      this.prune();
      return cloneRun(run);
    } catch {
      this.noteRedisError();
      return null;
    }
  }

  async listAsync({ kind, limit = 20 } = {}) {
    const cap = Math.max(1, Number(limit) || 20);
    const local = this.list({ kind, limit: cap });
    const client = this.redisClient();
    if (!client) return local;
    try {
      const ids = await client.zRevRange(REDIS_INDEX, 0, Math.max(cap * 4, cap) - 1);
      if (!ids?.length) return local;
      const remote = [];
      for (const id of ids) {
        const raw = await client.get(`${REDIS_PREFIX}${id}`);
        if (!raw) continue;
        const run = JSON.parse(raw);
        if (!run || (kind && run.kind !== kind)) continue;
        if (Date.now() - Number(run.updatedAtMs || 0) > this.ttlMs) continue;
        remote.push(run);
      }
      const merged = new Map();
      for (const run of [...local, ...remote]) merged.set(run.id, run);
      return [...merged.values()]
        .sort((a, b) => Number(b.updatedAtMs || 0) - Number(a.updatedAtMs || 0))
        .slice(0, cap)
        .map(cloneRun);
    } catch {
      this.noteRedisError();
      return local;
    }
  }

  stats() {
    this.prune();
    const client = this.redisClient();
    return {
      runs: this.runs.size,
      maxRuns: this.maxRuns,
      ttlMs: this.ttlMs,
      hooks: [...hooks.keys()],
      backend: client && (!this.lastRedisErrorAt || Date.now() - this.lastRedisErrorAt > 60000) ? 'redis+memory' : 'memory',
      redisErrors: this.redisErrors,
      lastRedisErrorAt: this.lastRedisErrorAt ? new Date(this.lastRedisErrorAt).toISOString() : null,
    };
  }

  reset() {
    this.runs.clear();
  }
}

export const runStore = new RunCheckpointStore();

export const hashQuestion = (value) => crypto.createHash('sha256').update(String(value || '')).digest('hex').slice(0, 24);

export const checkpointSnapshot = (id) => runStore.get(id);
export const listCheckpoints = (opts) => runStore.list(opts);
export const checkpointSnapshotAsync = (id) => runStore.getAsync(id);
export const listCheckpointsAsync = (opts) => runStore.listAsync(opts);
export const checkpointStoreStats = () => runStore.stats();
