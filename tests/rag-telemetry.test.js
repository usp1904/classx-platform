import test from 'node:test';
import assert from 'node:assert/strict';
import { recordRagMetric, ragMetricsSnapshot, resetRagMetrics, recordRagTrace, ragTracesSnapshot, resetRagTraces } from '../server/lib/rag-telemetry.js';

test('RAG telemetry: empty snapshot is not-run', () => {
  resetRagMetrics();
  const snapshot = ragMetricsSnapshot();
  assert.equal(snapshot.status, 'not-run');
  assert.equal(snapshot.samples, 0);
});

test('RAG telemetry: aggregates latency, candidates, top score and answer rate', () => {
  resetRagMetrics();
  recordRagMetric({ latencyMs: 100, candidates: 8, topScore: 0.9, engine: 'js-agentic-fallback', answerable: true, claimDrops: 1, alignmentCoverage: 0.8 });
  recordRagMetric({ latencyMs: 300, candidates: 4, topScore: 0.5, engine: 'js-agentic-fallback', answerable: false, claimDrops: 2 });
  recordRagMetric({ latencyMs: 200, candidates: 6, topScore: 0.7, engine: 'langgraph-python', answerable: true, claimDrops: 0, alignmentCoverage: 1 });

  const snapshot = ragMetricsSnapshot();
  assert.equal(snapshot.status, 'ok');
  assert.equal(snapshot.samples, 3);
  assert.equal(snapshot.avgLatencyMs, 200);
  assert.equal(snapshot.p95LatencyMs, 300);
  assert.equal(snapshot.avgCandidates, 6);
  assert.equal(snapshot.avgTopScore, 0.7);
  assert.equal(snapshot.answerRate, 0.667);
  assert.equal(snapshot.claimDrops, 3);
  assert.equal(snapshot.avgAlignmentCoverage, 0.9);
  assert.equal(snapshot.alignmentSamples, 2);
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

test('RAG traces: whitelisted fields only, capped ring, copy isolation', () => {
  resetRagTraces();
  assert.equal(ragTracesSnapshot().status, 'not-run');
  recordRagTrace({ questionHash: 'abc123def4567890', latencyMs: 42, candidates: 8, topScore: 0.91, engine: 'grounded-fallback', outcome: 'ok', validationPassed: true, sourceCount: 3, question: 'RAW PRIVATE QUESTION', ip: '1.2.3.4' });
  const snap = ragTracesSnapshot();
  assert.equal(snap.status, 'ok');
  assert.equal(snap.traces.length, 1);
  assert.equal(snap.traces[0].questionHash, 'abc123def4567890');
  assert.equal(snap.traces[0].outcome, 'ok');
  const serialized = JSON.stringify(snap);
  assert.doesNotMatch(serialized, /RAW PRIVATE QUESTION/);
  assert.doesNotMatch(serialized, /1\.2\.3\.4/);
  snap.traces[0].outcome = 'tampered';
  assert.equal(ragTracesSnapshot().traces[0].outcome, 'ok');
  for (let i = 0; i < 105; i++) recordRagTrace({ questionHash: `h${i}`, latencyMs: i, outcome: 'ok' });
  const capped = ragTracesSnapshot();
  assert.equal(capped.traces.length, 100);
  assert.equal(capped.traces[0].questionHash, 'h5');
  assert.equal(ragTracesSnapshot({ limit: 2 }).traces.length, 2);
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
