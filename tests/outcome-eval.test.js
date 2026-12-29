import test from 'node:test';
import assert from 'node:assert/strict';

import {
  OUTCOME_DRIFT_FLOORS,
  getOutcomeEval,
  outcomeEvalSnapshot,
  runOutcomeGoldenSet,
} from '../server/lib/agents/outcome-eval.js';

test('outcome golden set passes every chapter and persona with no copy-paste drift', () => {
  const result = runOutcomeGoldenSet();
  assert.equal(result.ok, true);
  assert.equal(result.total, 201);
  assert.equal(result.passed, 201);
  assert.deepEqual(result.drift.breached, []);
  assert.equal(result.passRate, 1);
  assert.equal(result.groundedRate, 1);
  assert.equal(result.noCopyRate, 1);
  assert.equal(result.evidenceRate, 1);
  assert.equal(result.additionalNotesRate, 1);
  assert.equal(result.diversityRate, 1);
  assert.equal(result.byPersona.student.total, 67);
  assert.equal(result.byPersona.teacher.total, 67);
  assert.equal(result.byPersona.parent.total, 67);
  for (const entry of result.cases) {
    assert.equal(entry.passed, true, `${entry.subjectId}/${entry.chapterId}/${entry.persona} failed`);
    assert.equal(entry.headingsOk, true);
    assert.equal(entry.grounded, true);
    assert.equal(entry.noCopy, true);
    assert.equal(entry.evidenceOk, true);
    assert.equal(entry.traceOk, true);
    assert.equal(entry.additionalNotesOk, true);
  }
});

test('outcome eval caches metrics and exposes a health snapshot', async () => {
  const first = await getOutcomeEval({ refresh: true });
  const second = await getOutcomeEval();
  assert.equal(first, second);
  assert.equal(outcomeEvalSnapshot().ok, true);
  assert.ok(OUTCOME_DRIFT_FLOORS.passRate >= 0.9);
  assert.ok(OUTCOME_DRIFT_FLOORS.diversityRate >= 0.9);
  assert.ok(OUTCOME_DRIFT_FLOORS.additionalNotesRate >= 0.9);
});
