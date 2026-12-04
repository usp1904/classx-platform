import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERSONA_GOLDEN_SET,
  getPersonaEval,
  personaEvalSnapshot,
} from '../server/lib/persona-eval.js';

test('B9 persona golden set covers every persona with chapter hits, depth floors, layer order, and refusals', async () => {
  assert.ok(PERSONA_GOLDEN_SET.length >= 10, 'golden set must contain at least 10 questions');
  const roles = new Set(PERSONA_GOLDEN_SET.map((entry) => entry.role));
  for (const role of ['student', 'teacher', 'parent', 'aspirant']) {
    assert.ok(roles.has(role), `golden set must include the ${role} persona`);
  }
  assert.ok(PERSONA_GOLDEN_SET.some((entry) => entry.exam === 'DSC'), 'golden set must include DSC');
  assert.ok(PERSONA_GOLDEN_SET.some((entry) => entry.exam === 'UPSC_CSE'), 'golden set must include UPSC');

  const metrics = await getPersonaEval({ refresh: true });
  const failed = metrics.cases.filter((entry) => !entry.passed);
  assert.deepEqual(failed, [], `persona eval failures: ${JSON.stringify(failed)}`);
  assert.equal(metrics.ok, true);
  assert.equal(metrics.total, PERSONA_GOLDEN_SET.length);
  assert.equal(metrics.failed, 0);
  assert.equal(metrics.hitRate, 1);
  assert.equal(metrics.refusalRate, 1);
  assert.equal(metrics.depthRate, 1);
  assert.equal(metrics.orderRate, 1);
});

test('B9 metrics snapshot is exposed for the health surface after evaluation', async () => {
  const metrics = await getPersonaEval();
  const snapshot = personaEvalSnapshot();
  assert.equal(snapshot.total, metrics.total);
  assert.equal(snapshot.passed, metrics.passed);
  assert.equal(snapshot.ok, true);
  assert.equal(snapshot.byPersona.student.passRate, 1);
  assert.equal(snapshot.byPersona.aspirant.passRate, 1);
});
