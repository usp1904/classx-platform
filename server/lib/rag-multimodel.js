import { getIndex as getBaseIndex, projectChunk } from './rag.js';
import { okfIndex, okfAlignResult, okfFilter } from './okf-metadata.js';
import { getQdrantStore } from './qdrant-store.js';

const EMBEDDING_DIM = 512;
const DEFAULT_EMBEDDING_BATCH_SIZE = 32;
const DEFAULT_EMBEDDING_TIMEOUT_MS = 4000;
const DEFAULT_RERANK_TIMEOUT_MS = 3000;

export const localEmbedding = (text) => {
  const v = new Float32Array(EMBEDDING_DIM);
  let h = 2166136261;
  const clean = String(text || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim();
  const tokens = clean.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    for (let i = 0; i < token.length; i += 1) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    v[h >>> 0] += 1;
    for (let i = 0; i < token.length - 2; i += 1) {
      const hh = Math.imul(h ^ token.charCodeAt(i), 16777619) >>> 0;
      v[hh % EMBEDDING_DIM] += 0.35;
    }
  }
  let norm = 0;
  for (let i = 0; i < EMBEDDING_DIM; i += 1) norm += v[i] * v[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < EMBEDDING_DIM; i += 1) v[i] /= norm;
  return v;
};

const cosine = (a, b) => {
  if (!a || !b) return 0;
  const length = Math.min(a.length, b.length);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
};

const positiveInt = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

const cleanBaseUrl = (url) => String(url || '').trim().replace(/\/+$/, '');

const errorMessage = (error) => String(error?.message || error || 'unknown error');

const normalizeVector = (values) => {
  const vector = Float32Array.from(values, (value) => Number(value) || 0);
  let norm = 0;
  for (let i = 0; i < vector.length; i += 1) norm += vector[i] * vector[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < vector.length; i += 1) vector[i] /= norm;
  return vector;
};

const localResult = (texts, provider, fallbackReason) => ({
  vectors: texts.map((text) => localEmbedding(text)),
  mode: fallbackReason ? 'local-fallback' : 'local',
  provider: provider || 'local',
  model: null,
  batches: 0,
  latencyMs: 0,
  ...(fallbackReason ? { fallbackReason } : {}),
});

function resolveEmbeddingConfig(overrides = {}) {
  const provider = String(overrides.provider ?? process.env.RAG_EMBEDDING_PROVIDER ?? 'local').toLowerCase();
  const baseUrl = cleanBaseUrl(
    overrides.baseUrl
    ?? process.env.RAG_EMBEDDING_BASE_URL
    ?? process.env.OPENAI_BASE_URL
    ?? (provider === 'openai' ? 'https://api.openai.com/v1' : '')
  );
  const apiKey = overrides.apiKey
    ?? process.env.RAG_EMBEDDING_API_KEY
    ?? process.env.OPENAI_API_KEY
    ?? process.env.OPENROUTER_API_KEY
    ?? '';
  const model = overrides.model
    ?? process.env.RAG_EMBEDDING_MODEL
    ?? process.env.OPENAI_EMBEDDING_MODEL
    ?? 'text-embedding-3-small';
  return {
    provider,
    baseUrl,
    apiKey,
    model,
    batchSize: positiveInt(overrides.batchSize ?? process.env.RAG_EMBEDDING_BATCH_SIZE, DEFAULT_EMBEDDING_BATCH_SIZE),
    timeoutMs: positiveInt(overrides.timeoutMs ?? process.env.RAG_EMBEDDING_TIMEOUT_MS, DEFAULT_EMBEDDING_TIMEOUT_MS),
  };
}

function resolveRerankConfig() {
  const provider = String(process.env.RAG_RERANK_PROVIDER ?? 'none').toLowerCase();
  const baseUrl = cleanBaseUrl(
    process.env.RAG_RERANK_BASE_URL
    ?? (provider === 'cohere' ? 'https://api.cohere.com/v2' : provider === 'jina' ? 'https://api.jina.ai/v1' : '')
  );
  const apiKey = process.env.RAG_RERANK_API_KEY ?? process.env.COHERE_API_KEY ?? process.env.JINA_API_KEY ?? '';
  return {
    provider,
    baseUrl,
    apiKey,
    model: process.env.RAG_RERANK_MODEL ?? 'rerank-v3.5',
    timeoutMs: positiveInt(process.env.RAG_RERANK_TIMEOUT_MS, DEFAULT_RERANK_TIMEOUT_MS),
    enabled: !['none', 'local', ''].includes(provider) && Boolean(baseUrl && apiKey),
  };
}

async function postJson(path, body, config) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await fetch(`${config.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`provider HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchEmbeddingBatch(inputs, config) {
  const payload = await postJson('/embeddings', { model: config.model, input: inputs }, config);
  const data = Array.isArray(payload?.data) ? [...payload.data] : [];
  if (data.length !== inputs.length) throw new Error('embedding provider returned the wrong vector count');
  data.sort((a, b) => Number(a?.index || 0) - Number(b?.index || 0));
  return data.map((item) => {
    const values = Array.isArray(item?.embedding) ? item.embedding : item?.embedding?.values;
    if (!Array.isArray(values) || !values.length) throw new Error('embedding provider returned an empty vector');
    return normalizeVector(values);
  });
}

export async function embedTexts(texts, options = {}) {
  const inputs = (Array.isArray(texts) ? texts : [texts]).map((text) => String(text ?? ''));
  const config = resolveEmbeddingConfig(options);
  if (!inputs.length) return localResult(inputs, config.provider);
  if (config.provider === 'local' || config.provider === 'none') return localResult(inputs, 'local');
  if (!config.apiKey) return localResult(inputs, config.provider, 'missing embedding provider API key');
  if (!config.baseUrl) return localResult(inputs, config.provider, 'missing embedding provider base URL');
  if (config.provider !== 'openai') {
    return localResult(inputs, config.provider, `unsupported embedding provider: ${config.provider}`);
  }

  const started = Date.now();
  try {
    const vectors = [];
    let batches = 0;
    for (let offset = 0; offset < inputs.length; offset += config.batchSize) {
      const batch = inputs.slice(offset, offset + config.batchSize);
      const batchVectors = await fetchEmbeddingBatch(batch, config);
      vectors.push(...batchVectors);
      batches += 1;
    }
    return {
      vectors,
      mode: 'remote',
      provider: config.provider,
      model: config.model,
      batches,
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      ...localResult(inputs, config.provider, errorMessage(error)),
      latencyMs: Date.now() - started,
    };
  }
}

async function fetchRerankScores(query, chunks, config) {
  const payload = await postJson('/rerank', {
    model: config.model,
    query,
    documents: chunks.map((chunk) => `${chunk.title || ''}\n${chunk.text || ''}`.slice(0, 4000)),
    top_n: chunks.length,
  }, config);
  const data = Array.isArray(payload?.results) ? payload.results : Array.isArray(payload?.data) ? payload.data : [];
  if (data.length !== chunks.length) throw new Error('rerank provider returned the wrong score count');
  const scores = new Float64Array(chunks.length);
  for (const item of data) {
    const index = Number(item?.index);
    const score = Number(item?.relevance_score ?? item?.score);
    if (!Number.isInteger(index) || index < 0 || index >= chunks.length || !Number.isFinite(score)) {
      throw new Error('rerank provider returned malformed scores');
    }
    scores[index] = score;
  }
  return scores;
}

const rankLocally = ({ query, queryVec, chunks, vectors, useVectors }) => {
  const qTokens = new Set(String(query || '').toLowerCase().split(/\s+/).filter(Boolean));
  return chunks.map((chunk, i) => {
    const cText = `${chunk.title || ''} ${chunk.text || ''}`.toLowerCase();
    let overlap = 0;
    for (const token of qTokens) if (cText.includes(token)) overlap += 1;
    const lex = qTokens.size ? overlap / qTokens.size : 0;
    const base = Number(chunk.score) || 0;
    if (!useVectors) return { i, score: 0.6 * base + 0.4 * lex };
    return { i, score: 0.55 * cosine(queryVec, vectors[i]) + 0.25 * lex + 0.2 * base };
  }).sort((a, b) => b.score - a.score);
};

export class MultimodelRag {
  constructor(options = {}) {
    this.base = getBaseIndex();
    this.okf = okfIndex;
    this.qdrant = options.qdrant ?? getQdrantStore();
    this.qdrantSyncPromise = null;
    this.qdrantSyncError = null;
    this.qdrantSyncResult = null;
  }

  scheduleQdrantSync() {
    if (!this.qdrant?.enabled) return Promise.resolve(null);
    if (this.qdrant.ready) return Promise.resolve(this.qdrantSyncResult);
    if (this.qdrantSyncPromise) return this.qdrantSyncPromise;
    if (typeof this.qdrant.syncFromIndex !== 'function') {
      this.qdrantSyncError = 'Qdrant store does not support syncFromIndex';
      return Promise.resolve(null);
    }
    this.base.ensureBuilt();
    this.qdrantSyncPromise = this.qdrant.syncFromIndex(this.base)
      .then((out) => {
        this.qdrantSyncResult = out;
        this.qdrantSyncError = null;
        return out;
      })
      .catch((error) => {
        this.qdrantSyncError = errorMessage(error);
        this.qdrantSyncPromise = null;
        return null;
      });
    return this.qdrantSyncPromise;
  }

  stats() {
    this.base.ensureBuilt();
    const base = this.base;
    let graphEdges = 0;
    for (const neighbors of base.graph.values()) graphEdges += neighbors.size;
    return {
      chunks: base.activeCount,
      documents: base.docChunks.size,
      graphNodes: base.conceptNodes.size,
      graphEdges,
      graphVersion: base.graphVersion,
      embeddingProvider: process.env.RAG_EMBEDDING_PROVIDER || 'local',
      rerankProvider: process.env.RAG_RERANK_PROVIDER || 'none',
      qdrant: this.qdrant?.snapshot ? this.qdrant.snapshot() : { enabled: false, status: 'disabled' },
      okf: this.okf.stats(),
    };
  }

  async search(query, options = {}) {
    const started = performance.now();
    const limit = Math.min(Math.max(Number(options.limit) || 12, 1), 50);
    let { results, diagnostics } = this.base.search(query, {
      subjectId: options.subjectId,
      chapterId: options.chapterId,
      chapters: options.chapters,
      limit,
    });
    let qdrantInfo = { enabled: Boolean(this.qdrant?.enabled), mode: this.qdrant?.enabled ? 'pending' : 'disabled' };
    if (this.qdrant?.enabled) {
      if (this.qdrant.ready) {
        try {
          const queryVector = this.base.queryVector(this.base.expandQuery(query));
          const hits = await this.qdrant.search(queryVector, {
            limit,
            subjectId: options.subjectId,
            chapterId: options.chapterId,
            chapters: options.chapters,
          });
          const seen = new Set(results.map((result) => result.id));
          const extra = [];
          hits.forEach((hit, rank) => {
            const key = hit?.chunkKey || hit?.chunkId;
            if (!key || seen.has(key)) return;
            const chunk = hit?.chunkKey ? this.base.chunkByKey(hit.chunkKey) : this.base.chunkById(hit.chunkId);
            if (!chunk) return;
            seen.add(key);
            extra.push({ ...chunk, qdrantScore: hit.score, score: 0.78 / (12 + rank) });
          });
          results = results.concat(extra);
          qdrantInfo = { enabled: true, mode: 'qdrant-hybrid', hits: hits.length, added: extra.length };
        } catch (error) {
          qdrantInfo = { enabled: true, mode: 'local-fallback', error: errorMessage(error) };
        }
      } else {
        this.scheduleQdrantSync();
        qdrantInfo = this.qdrantSyncError
          ? { enabled: true, mode: 'local-fallback', error: this.qdrantSyncError }
          : { enabled: true, mode: 'syncing' };
      }
    }

    const embeddingQuery = [query, options.hydePassage].filter(Boolean).join('\n').trim() || String(query || '');
    const documentTexts = results.map((result) => `${result.title || ''}\n${result.text || ''}`.slice(0, 4000));
    const embedding = await embedTexts([embeddingQuery, ...documentTexts], {});
    const queryVec = embedding.vectors[0] || localEmbedding(embeddingQuery);
    const candidateVectors = embedding.vectors.slice(1);

    const rerankConfig = resolveRerankConfig();
    let rerankMode = rerankConfig.enabled ? 'provider' : embedding.mode === 'remote' ? 'embedding' : 'lexical';
    let rerankFallbackReason;
    let ranked;
    if (rerankConfig.enabled) {
      try {
        const scores = await fetchRerankScores(query, results, rerankConfig);
        ranked = results.map((result, i) => ({
          i,
          score: 0.9 * scores[i] + 0.1 * (Number(result.score) || 0),
        })).sort((a, b) => b.score - a.score);
      } catch (error) {
        rerankMode = 'fallback';
        rerankFallbackReason = errorMessage(error);
      }
    }
    if (!ranked) {
      ranked = rankLocally({
        query,
        queryVec,
        chunks: results,
        vectors: candidateVectors,
        useVectors: embedding.mode === 'remote',
      });
    }

    let aligned = ranked.map(({ i, score }) => ({
      ...okfAlignResult(results[i], this.okf),
      score,
    }));

    if (options.difficulty || options.tags || options.board || options.class || options.academicYear) {
      aligned = aligned.filter(okfFilter(options));
    }

    return {
      ok: true,
      query,
      results: aligned.map((r) => ({
        ...projectChunk(r),
        text: r.text.slice(0, 1200),
        score: Math.round(r.score * 10000) / 10000,
        okf: r.okf,
      })),
      diagnostics: {
        ...diagnostics,
        qdrant: qdrantInfo,
        strategy: `multimodel-${embedding.provider}${qdrantInfo.mode === 'qdrant-hybrid' ? '+qdrant' : ''}+okf-metadata+rerank-${rerankMode}`,
        candidateCount: aligned.length,
        topScore: Math.round((Number(aligned[0]?.score) || 0) * 10000) / 10000,
        hyde: Boolean(options.hydePassage),
        embedding: {
          provider: embedding.provider,
          mode: embedding.mode,
          model: embedding.model,
          batches: embedding.batches,
          latencyMs: embedding.latencyMs,
          ...(embedding.fallbackReason ? { fallbackReason: embedding.fallbackReason } : {}),
        },
        rerank: {
          provider: rerankConfig.provider,
          mode: rerankMode,
          model: rerankConfig.model,
          ...(rerankFallbackReason ? { fallbackReason: rerankFallbackReason } : {}),
        },
        retrievalLatencyMs: Math.round((performance.now() - started) * 10) / 10,
      },
    };
  }
}

let instance;
export const getMultimodelRag = () => {
  if (!instance) instance = new MultimodelRag();
  return instance;
};
