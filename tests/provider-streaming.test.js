import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { askTutor } from '../server/lib/ai.js';

const ENV_KEYS = ['OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'openAI_API_KEY', 'OPENAI_BASE_URL', 'TUTOR_MODEL', 'OPENAI_MODEL'];

function snapshotEnv() {
  return Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnv(snapshot) {
  for (const key of ENV_KEYS) {
    if (snapshot[key] === undefined) delete process.env[key];
    else process.env[key] = snapshot[key];
  }
}

async function startFakeStreamProvider(onRequest) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      onRequest(JSON.parse(body || '{}'), req);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write('data: {"choices":[{"delta":{"content":"## Answer\\n"}}]}\n\n');
      res.write('data: {"choices":[{"delta":{"content":"Real numbers are closed under addition and multiplication."}}]}\n\n');
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('provider streaming: askTutor requests SSE and forwards provider token deltas', async () => {
  const snapshot = snapshotEnv();
  const requests = [];
  const fake = await startFakeStreamProvider((body, req) => requests.push({ body, url: req.url }));
  const tokens = [];
  try {
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.openAI_API_KEY;
    process.env.OPENAI_API_KEY = 'test-key';
    process.env.OPENAI_BASE_URL = fake.baseUrl;
    process.env.TUTOR_MODEL = 'fake-stream-model';

    const result = await askTutor({
      question: 'Explain the Fundamental Theorem of Arithmetic.',
      mode: 'board',
      subjectId: 'mathematics',
      chapterId: 'real-numbers',
      onToken: (token) => tokens.push(token),
    });

    assert.equal(result.ok, true);
    assert.equal(result.provider.mode, 'openai-compatible');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/chat/completions');
    assert.equal(requests[0].body.stream, true);
    assert.equal(requests[0].body.model, 'fake-stream-model');
    assert.ok(tokens.length >= 2);
    assert.equal(tokens.join(''), result.answer);
    assert.match(result.answer, /Real numbers are closed/);
  } finally {
    await fake.close();
    restoreEnv(snapshot);
  }
});
