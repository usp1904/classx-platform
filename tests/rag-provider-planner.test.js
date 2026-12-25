import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { analyzeQuery } from '../server/lib/agentic-rag.js';
import { refineAnalysisWithProvider } from '../server/lib/rag-planner.js';

const ENV_KEYS = [
  'RAG_PLANNER_PROVIDER',
  'RAG_PLANNER_BASE_URL',
  'RAG_PLANNER_API_KEY',
  'RAG_PLANNER_MODEL',
  'RAG_PLANNER_TIMEOUT_MS',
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

test('RAG planner: opt-in provider refines intent, chapter, graph flag, and keywords', async () => {
  const snapshot = snapshotEnv();
  const requests = [];
  const fake = await startFakeProvider((req, res, body) => {
    requests.push({ url: req.url, body: JSON.parse(body) });
    json(res, {
      choices: [{
        message: {
          content: '```json\n{"intent":"COMPETITIVE_BRIDGE","chapters":["chemical-reactions-and-equations"],"needsGraph":true,"keywords":["quicklime","exothermic","slaking"]}\n```',
        },
      }],
    });
  });

  try {
    process.env.RAG_PLANNER_PROVIDER = 'openai';
    process.env.RAG_PLANNER_BASE_URL = fake.baseUrl;
    process.env.RAG_PLANNER_API_KEY = 'test-key';
    process.env.RAG_PLANNER_MODEL = 'fake-planner';
    process.env.RAG_PLANNER_TIMEOUT_MS = '3000';

    const base = analyzeQuery('What happens when quicklime is added to water?');
    const { analysis, planner } = await refineAnalysisWithProvider(
      'What happens when quicklime is added to water?',
      base,
      {}
    );

    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/chat/completions');
    assert.equal(requests[0].body.model, 'fake-planner');
    assert.match(requests[0].body.messages[0].content, /strict JSON only/i);
    assert.match(requests[0].body.messages[1].content, /science\/chemical-reactions-and-equations/);

    assert.equal(planner.mode, 'provider');
    assert.equal(planner.applied, true);
    assert.equal(analysis.planner.mode, 'provider');
    assert.equal(analysis.intent_mode, 'COMPETITIVE_BRIDGE');
    assert.equal(analysis.okf_filters.source_type, 'NCERT_EXEMPLAR');
    assert.equal(analysis.okf_filters.subject, 'science');
    assert.equal(analysis.okf_filters.chapter_id, 'chemical-reactions-and-equations');
    assert.ok(analysis.plan.chapters.includes('chemical-reactions-and-equations'));
    assert.equal(analysis.plan.needsGraph, true);
    assert.equal(analysis.plan.intent, 'COMPETITIVE_BRIDGE');
    assert.ok(analysis.bm25_keywords.includes('quicklime'));
    assert.ok(analysis.bm25_keywords.includes('exothermic'));
  } finally {
    await fake.close();
    restoreEnv(snapshot);
  }
});

test('RAG planner: malformed provider output falls back to local plan without throwing', async () => {
  const snapshot = snapshotEnv();
  const fake = await startFakeProvider((req, res) => {
    json(res, { choices: [{ message: { content: 'not json at all' } }] });
  });

  try {
    process.env.RAG_PLANNER_PROVIDER = 'openai';
    process.env.RAG_PLANNER_BASE_URL = fake.baseUrl;
    process.env.RAG_PLANNER_API_KEY = 'test-key';
    process.env.RAG_PLANNER_MODEL = 'fake-planner';
    process.env.RAG_PLANNER_TIMEOUT_MS = '3000';

    const base = analyzeQuery({
      question: 'Explain the process of photosynthesis',
      subjectId: 'science',
      chapterId: 'life-processes',
    });
    const { analysis, planner } = await refineAnalysisWithProvider('Explain the process of photosynthesis', base);

    assert.equal(planner.mode, 'local-fallback');
    assert.equal(planner.applied, false);
    assert.ok(planner.fallbackReason);
    assert.equal(analysis.okf_filters.subject, 'science');
    assert.equal(analysis.okf_filters.chapter_id, 'life-processes');
    assert.equal(analysis.plan.needsGraph, false);
    assert.equal(analysis.planner.mode, 'local-fallback');
  } finally {
    await fake.close();
    restoreEnv(snapshot);
  }
});
