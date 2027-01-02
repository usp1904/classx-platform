// Optional self-hosted Qdrant vector layer (REST, zero npm dependencies).
// Default retrieval stays in-memory BM25 + 512-dim hashed vectors. When
// QDRANT_URL is set, the same 512-dim local vectors are mirrored to Qdrant and
// queried alongside BM25, with silent fallback to the in-memory index.

const DEFAULT_COLLECTION = 'classx_chunks';
export const QDRANT_VECTOR_SIZE = 512;
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_BATCH_SIZE = 128;

const positiveInt = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

const cleanUrl = (url) => String(url || '').trim().replace(/\/+$/, '');

export function qdrantPointId(chunkId) {
  const text = String(chunkId || '');
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 16777619);
    h2 = Math.imul(h2 ^ code, 2246822519);
  }
  const id = ((h1 >>> 0) % 0x200000) * 0x100000000 + (h2 >>> 0);
  return id === 0 ? 1 : id;
}

export function resolveQdrantConfig(env = process.env, overrides = {}) {
  const url = cleanUrl(overrides.url ?? env.QDRANT_URL ?? '');
  return {
    url,
    enabled: Boolean(url),
    collection: String(overrides.collection ?? env.QDRANT_COLLECTION ?? DEFAULT_COLLECTION).trim() || DEFAULT_COLLECTION,
    apiKey: String(overrides.apiKey ?? env.QDRANT_API_KEY ?? ''),
    timeoutMs: positiveInt(overrides.timeoutMs ?? env.QDRANT_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    batchSize: positiveInt(overrides.batchSize ?? env.QDRANT_BATCH_SIZE, DEFAULT_BATCH_SIZE),
  };
}

export class QdrantStore {
  constructor(config = {}) {
    this.config = resolveQdrantConfig(process.env, config);
    this.enabled = this.config.enabled;
    this.ready = false;
    this.points = 0;
    this.state = this.enabled ? 'idle' : 'disabled';
    this.lastError = null;
    this.lastSyncAt = null;
    this.lastSearchMs = null;
    this.pending = new Set();
    this.syncing = null;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      status: this.state,
      collection: this.config.collection,
      urlConfigured: Boolean(this.config.url),
      points: this.points,
      lastSyncAt: this.lastSyncAt,
      lastSearchMs: this.lastSearchMs,
      lastError: this.lastError,
    };
  }

  async request(path, { method = 'GET', body } = {}) {
    if (!this.enabled) throw new Error('Qdrant disabled (QDRANT_URL not set)');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    try {
      const headers = { 'content-type': 'application/json' };
      if (this.config.apiKey) headers['api-key'] = this.config.apiKey;
      const response = await fetch(`${this.config.url}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await response.text();
      let payload = null;
      try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
      if (!response.ok) {
        const detail = payload?.status?.error || payload?.error || text.slice(0, 160) || `HTTP ${response.status}`;
        const error = new Error(`Qdrant ${method} ${path} failed (${response.status}): ${detail}`);
        error.status = response.status;
        throw error;
      }
      return payload;
    } finally {
      clearTimeout(timeout);
    }
  }

  collectionPath(suffix = '') {
    return `/collections/${encodeURIComponent(this.config.collection)}${suffix}`;
  }

  async collectionInfo() {
    try {
      const out = await this.request(this.collectionPath());
      return out?.result || null;
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  }

  async ensureCollection({ recreate = false } = {}) {
    let info = await this.collectionInfo();
    if (recreate && info) {
      await this.request(this.collectionPath(), { method: 'DELETE' });
      info = null;
    }
    if (!info) {
      await this.request(this.collectionPath(), {
        method: 'PUT',
        body: { vectors: { size: QDRANT_VECTOR_SIZE, distance: 'Cosine' } },
      });
    }
  }

  async upsertChunks(chunks = []) {
    const list = (Array.isArray(chunks) ? chunks : [chunks]).filter(
      (chunk) => chunk && chunk.id && chunk.vector && chunk.vector.length === QDRANT_VECTOR_SIZE,
    );
    for (let offset = 0; offset < list.length; offset += this.config.batchSize) {
      const batch = list.slice(offset, offset + this.config.batchSize);
      const points = batch.map((chunk) => {
        const chunkKey = `${chunk.docId}:${chunk.chunkIndex}`;
        return {
          id: qdrantPointId(chunkKey),
          vector: Array.from(chunk.vector),
          payload: {
            chunkId: chunk.id,
            chunkKey,
            docId: chunk.docId,
            subjectId: chunk.subjectId,
            chapterId: chunk.chapterId,
            type: chunk.type,
          },
        };
      });
      await this.request(this.collectionPath('/points?wait=true'), { method: 'PUT', body: { points } });
    }
    return { points: list.length };
  }

  async syncFromIndex(index) {
    if (!this.enabled) return { synced: false, skipped: true, reason: 'disabled', points: 0 };
    if (this.syncing) return this.syncing;
    this.syncing = this.syncIndexSnapshot(index).finally(() => { this.syncing = null; });
    return this.syncing;
  }

  async syncIndexSnapshot(index) {
    index.ensureBuilt();
    const chunks = index.chunks.filter((chunk) => chunk && !chunk.deleted && chunk.vector && chunk.vector.length === QDRANT_VECTOR_SIZE);
    this.state = 'syncing';
    try {
      let info = await this.collectionInfo();
      if (!info) {
        await this.ensureCollection();
        info = await this.collectionInfo();
      }
      let existing = Number(info?.points_count || 0);
      if (existing !== chunks.length) {
        await this.ensureCollection({ recreate: true });
        existing = 0;
      }
      if (existing === chunks.length) {
        this.points = chunks.length;
        this.ready = true;
        this.state = 'ready';
        this.lastSyncAt = new Date().toISOString();
        this.lastError = null;
        return { synced: false, skipped: true, points: chunks.length };
      }
      await this.upsertChunks(chunks);
      this.points = chunks.length;
      this.ready = true;
      this.state = 'ready';
      this.lastSyncAt = new Date().toISOString();
      this.lastError = null;
      return { synced: true, points: chunks.length };
    } catch (error) {
      this.ready = false;
      this.state = 'error';
      this.lastError = error.message;
      throw error;
    }
  }

  async deleteDocument(docId) {
    if (!this.enabled) return { docId, deleted: 0 };
    await this.request(this.collectionPath('/points/delete?wait=true'), {
      method: 'POST',
      body: { filter: { must: [{ key: 'docId', match: { value: docId } }] } },
    });
    return { docId, deleted: 1 };
  }

  async upsertDocument(docId, chunks) {
    const list = (Array.isArray(chunks) ? chunks : [chunks])
      .filter(Boolean)
      .map((chunk) => ({ ...chunk, docId: chunk.docId || docId }));
    await this.deleteDocument(docId);
    await this.upsertChunks(list);
    return { docId, added: list.length };
  }

  async search(vector, options = {}) {
    if (!this.enabled || !this.ready) return [];
    const must = [];
    if (options.subjectId) must.push({ key: 'subjectId', match: { value: options.subjectId } });
    if (options.chapterId) must.push({ key: 'chapterId', match: { value: options.chapterId } });
    const chapters = Array.isArray(options.chapters) ? options.chapters.filter(Boolean) : [];
    if (chapters.length) must.push({ key: 'chapterId', match: { any: chapters } });
    const limit = Math.max(1, Math.min(Number(options.limit) || 12, 50));
    const started = performance.now();
    const out = await this.request(this.collectionPath('/points/search'), {
      method: 'POST',
      body: {
        vector: Array.from(vector || []),
        limit,
        with_payload: true,
        ...(must.length ? { filter: { must } } : {}),
      },
    });
    this.lastSearchMs = Math.round((performance.now() - started) * 10) / 10;
    return (out?.result || [])
      .map((hit) => ({
        chunkId: hit.payload?.chunkId || null,
        chunkKey: hit.payload?.chunkKey || null,
        score: Number(hit.score) || 0,
      }))
      .filter((hit) => hit.chunkKey || hit.chunkId);
  }

  queue(promise) {
    const tracked = promise
      .catch((error) => {
        this.lastError = error.message;
        this.state = 'error';
        return null;
      })
      .finally(() => this.pending.delete(tracked));
    this.pending.add(tracked);
    return tracked;
  }

  async flush() {
    await Promise.all([...this.pending]);
  }
}

let shared = null;
let sharedKey = null;

export function getQdrantStore(env = process.env) {
  const config = resolveQdrantConfig(env);
  const key = `${config.url}|${config.collection}|${config.apiKey}`;
  if (!shared || sharedKey !== key) {
    shared = new QdrantStore(config);
    sharedKey = key;
  }
  return shared;
}

export function qdrantStatus(store = getQdrantStore()) {
  return store.snapshot();
}
