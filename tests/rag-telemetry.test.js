import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRagMetric, ragMetricsSnapshot, resetRagMetrics } from '../server/lib/rag-telemetry.js';

test('RAG telemetry: empty snapshot is not-run', () => {
  resetRagMetrics();
  const snapshot = ragMetricsSnapshot();
  assert.equal(snapshot.status, 'not-run');
  assert.equal(snapshot.samples, 0);
});

test('RAG telemetry: aggregates latency, candidates, top score and answer rate', () => {
  resetRagMetrics();
  recordRagMetric({ latencyMs: 100, candidates: 8, topScore: 0.9, engine: 'js-agentic-fallback', answerable: true, claimDrops: 1 });
  recordRagMetric({ latencyMs: 300, candidates: 4, topScore: 0.5, engine: 'js-agentic-fallback', answerable: false, claimDrops: 2 });
  recordRagMetric({ latencyMs: 200, candidates: 6, topScore: 0.7, engine: 'langgraph-python', answerable: true, claimDrops: 0 });

  const snapshot = ragMetricsSnapshot();
  assert.equal(snapshot.status, 'ok');
  assert.equal(snapshot.samples, 3);
  assert.equal(snapshot.avgLatencyMs, 200);
  assert.equal(snapshot.p95LatencyMs, 300);
  assert.equal(snapshot.avgCandidates, 6);
  assert.equal(snapshot.avgTopScore, 0.7);
  assert.equal(snapshot.answerRate, 0.667);
  assert.equal(snapshot.claimDrops, 3);
  assert.equal(snapshot.engines['js-agentic-fallback'], 2);
  assert.equal(snapshot.engines['langgraph-python'], 1);
});

test('RAG telemetry: retains only the rolling window', () => {
  resetRagMetrics();
  for (let index = 0; index < 250; index += 1) {
    recordRagMetric({ latencyMs: index, candidates: 1, topScore: 1, engine: 'test', answerable: true });
  }
  assert.equal(ragMetricsSnapshot().samples, 200);
});

test('RAG telemetry: ignores query text and does not expose PII', () => {
  resetRagMetrics();
  recordRagMetric({
    latencyMs: 12,
    candidates: 2,
    topScore: 0.8,
    engine: 'test',
    answerable: true,
    query: 'secret-student-name@example.com',
    question: 'private question text',
  });

  const serialized = JSON.stringify(ragMetricsSnapshot());
  assert.doesNotMatch(serialized, /secret-student-name/);
  assert.doesNotMatch(serialized, /private question text/);
  assert.match(serialized, /"endpoint":"\/api\/health"/);
});
