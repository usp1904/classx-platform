import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { MultimodelRag, localEmbedding, embedTexts } from '../server/lib/rag-multimodel.js';

const ENV_KEYS = [
  'RAG_EMBEDDING_PROVIDER',
  'RAG_EMBEDDING_BASE_URL',
  'RAG_EMBEDDING_API_KEY',
  'RAG_EMBEDDING_MODEL',
  'RAG_EMBEDDING_BATCH_SIZE',
  'RAG_EMBEDDING_TIMEOUT_MS',
  'RAG_RERANK_PROVIDER',
  'RAG_RERANK_BASE_URL',
  'RAG_RERANK_API_KEY',
  'RAG_RERANK_MODEL',
  'RAG_RERANK_TIMEOUT_MS',
];

function snapshotEnv() {
  return Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnv(snapshot) {
  for (const key of ENV_KEYS) {
    if (snapshot[key] === undefined) delete process.env[key];
    else process.env[key] = snapshot[key];
  }
}

async function startFakeProvider(handler) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => handler(req, res, body));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function json(res, payload, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

test('B4 embeddings: remote provider batches and differs from local', async () => {
  const snapshot = snapshotEnv();
  const requests = [];
  const fake = await startFakeProvider((req, res, body) => {
    requests.push({ url: req.url, body: JSON.parse(body) });
    const inputs = JSON.parse(body).input;
    json(res, {
      data: inputs.map((text, index) => ({
        index,
        embedding: /target/i.test(text) ? [1, 0, 0, 0] : [0, 1, 0, 0],
      })),
    });
  });

  try {
    const out = await embedTexts(['target one', 'other concept', 'target two'], {
      provider: 'openai',
      baseUrl: fake.baseUrl,
      apiKey: 'test-key',
      model: 'fake-embed',
      batchSize: 2,
      timeoutMs: 3000,
    });
    assert.equal(out.mode, 'remote');
    assert.equal(out.vectors.length, 3);
    assert.equal(requests.length, 2, 'expected two batched provider requests');
    assert.equal(requests[0].url, '/embeddings');
    assert.notDeepEqual(Array.from(out.vectors[0]), Array.from(localEmbedding('target one')));
    assert.equal(out.vectors[0].length, 4);
  } finally {
    await fake.close();
    restoreEnv(snapshot);
  }
});

test('B4 embeddings: remote failure falls back to local without throwing', async () => {
  const snapshot = snapshotEnv();
  try {
    const out = await embedTexts(['alpha concept'], {
      provider: 'openai',
      baseUrl: 'http://127.0.0.1:1',
      apiKey: 'test-key',
      model: 'fake-embed',
      timeoutMs: 120,
    });
    assert.equal(out.mode, 'local-fallback');
    assert.equal(out.vectors.length, 1);
    assert.deepEqual(Array.from(out.vectors[0]), Array.from(localEmbedding('alpha concept')));
    assert.ok(out.fallbackReason);
  } finally {
    restoreEnv(snapshot);
  }
});

test('B4 retrieval: configured provider is called and HyDE passage is embedded', async () => {
  const snapshot = snapshotEnv();
  const requests = [];
  const fake = await startFakeProvider((req, res, body) => {
    requests.push({ url: req.url, body: JSON.parse(body) });
    const inputs = JSON.parse(body).input;
    json(res, {
      data: inputs.map((text, index) => ({
        index,
        embedding: /hypothetical light/i.test(text) ? [1, 0, 0, 0] : [0, 1, 0, 0],
      })),
    });
  });

  try {
    process.env.RAG_EMBEDDING_PROVIDER = 'openai';
    process.env.RAG_EMBEDDING_BASE_URL = fake.baseUrl;
    process.env.RAG_EMBEDDING_API_KEY = 'test-key';
    process.env.RAG_EMBEDDING_MODEL = 'fake-embed';
    process.env.RAG_EMBEDDING_TIMEOUT_MS = '3000';

    const rag = new MultimodelRag();
    const out = await rag.search('laws of reflection', {
      limit: 3,
      hydePassage: 'Hypothetical light law paragraph for dense retrieval.',
    });

    assert.equal(out.ok, true);
    assert.equal(out.diagnostics.embedding.mode, 'remote');
    assert.equal(out.diagnostics.embedding.provider, 'openai');
    assert.ok(requests.length >= 1, 'embedding endpoint must be called');
    assert.match(requests[0].body.input[0], /Hypothetical light law/i);
  } finally {
    await fake.close();
    restoreEnv(snapshot);
  }
});

test('B4 retrieval: configured rerank provider is called; failure falls back', async () => {
  const snapshot = snapshotEnv();
  const rerankRequests = [];
  const fake = await startFakeProvider((req, res, body) => {
    if (req.url === '/embeddings') {
      const inputs = JSON.parse(body).input;
      return json(res, {
        data: inputs.map((text, index) => ({ index, embedding: [1, 0, 0, 0] })),
      });
    }
    if (req.url === '/rerank') {
      const payload = JSON.parse(body);
      rerankRequests.push(payload);
      return json(res, {
        results: payload.documents.map((_, index) => ({
          index,
          relevance_score: index === payload.documents.length - 1 ? 0.99 : 0.1,
        })),
      });
    }
    return json(res, { error: 'not found' }, 404);
  });

  try {
    process.env.RAG_EMBEDDING_PROVIDER = 'openai';
    process.env.RAG_EMBEDDING_BASE_URL = fake.baseUrl;
    process.env.RAG_EMBEDDING_API_KEY = 'test-key';
    process.env.RAG_EMBEDDING_MODEL = 'fake-embed';
    process.env.RAG_RERANK_PROVIDER = 'cohere';
    process.env.RAG_RERANK_BASE_URL = fake.baseUrl;
    process.env.RAG_RERANK_API_KEY = 'test-key';
    process.env.RAG_RERANK_MODEL = 'fake-rerank';

    const rag = new MultimodelRag();
    const out = await rag.search('laws of reflection', { limit: 3 });
    assert.equal(out.diagnostics.rerank.mode, 'provider');
    assert.ok(rerankRequests.length >= 1, 'rerank endpoint must be called');

    process.env.RAG_RERANK_BASE_URL = 'http://127.0.0.1:1';
    process.env.RAG_RERANK_TIMEOUT_MS = '120';
    const fallback = await rag.search('laws of reflection', { limit: 3 });
    assert.equal(fallback.ok, true);
    assert.equal(fallback.diagnostics.rerank.mode, 'fallback');
    assert.ok(fallback.results.length >= 1);
  } finally {
    await fake.close();
    restoreEnv(snapshot);
  }
});
