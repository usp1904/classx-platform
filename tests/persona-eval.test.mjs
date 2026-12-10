import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERSONA_GOLDEN_SET,
  getPersonaEval,
  personaEvalSnapshot,
  runPersonaGoldenSet,
  DRIFT_FLOORS,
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

test('post-phase7 recall@k: ranks computed and drift breach fails ok even when hits pass', async () => {
  // Fake search: every expected chapter hits within limit 8, but two
  // positives land at rank 5-6 (outside Recall@4) → drift must breach.
  let call = 0;
  const fakeSearch = async () => {
    call += 1;
    const entry = PERSONA_GOLDEN_SET[(call - 1) % PERSONA_GOLDEN_SET.length];
    const rank5 = entry.id === 'student-quadratic-roots' || entry.id === 'parent-resources';
    const chapters = entry.expectedChapterId
      ? (rank5
        ? ['wrong-a', 'wrong-b', 'wrong-c', 'wrong-d', entry.expectedChapterId]
        : [entry.expectedChapterId, 'other-chapter'])
      : ['other-chapter'];
    return { results: chapters.map((chapterId) => ({ chapterId, title: chapterId, text: 'grounded text', content: 'grounded text' })) };
  };
  const metrics = await runPersonaGoldenSet({ search: fakeSearch });
  assert.equal(typeof metrics.recallAt1, 'number');
  assert.equal(typeof metrics.recallAt4, 'number');
  assert.ok(metrics.cases.every((c) => 'rank' in c && 'hitAt4' in c));
  assert.ok(metrics.drift.breached.includes('recallAt4'), `expected recallAt4 drift breach, got ${JSON.stringify(metrics.drift)}`);
  assert.equal(metrics.ok, false, 'drift breach must fail ok even though chapter hits pass');
  assert.equal(DRIFT_FLOORS.recallAt4, 0.9);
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
