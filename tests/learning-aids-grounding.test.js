import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLearningAids, getAllAidIds } from '../server/lib/learning-aids.js';
import { evaluateAids, AID_IDS as EVAL_IDS } from '../server/lib/agents/aid-eval.js';
import { subjects } from '../server/lib/data.js';

// Per-chapter grounding eval for all 32 learning-aid skills across all 67
// chapters (Mathematics, Science, Social Science, English). Each aid is
// validated against its purpose/output schema and must be sourced from real
// chapter content, never generic filler.

const FILLER = [
  /Widely used in scientific analysis and real-life scenarios related to/i,
  /Associate this concept with something you see daily/i,
  /Refer to NCERT textbook\./i,
  /Key syllabus module:/i,
  /This chapter covers .* and solve the exercises below/i,
  /Irrelevant topic excluded from CBSE evaluation/i,
  /Demonstrated mastery of/i,
  /Foundation for higher secondary and competitive examinations/i,
  /Standard Problem Framework/i,
];

const chapters = [];
for (const subject of subjects) {
  for (const chapter of subject.chapters) {
    chapters.push([subject.id, chapter.id]);
  }
}

test('grounding: eval covers all 32 skills', () => {
  assert.deepEqual(EVAL_IDS, getAllAidIds());
  assert.equal(EVAL_IDS.length, 32);
  assert.equal(chapters.length, 67);
});

test('grounding: every skill passes its purpose check on every chapter', () => {
  const failures = [];
  for (const [subjectId, chapterId] of chapters) {
    const aids = buildLearningAids(subjectId, chapterId);
    for (const result of evaluateAids(aids)) {
      if (!result.ok) failures.push(`${subjectId}/${chapterId}#${result.id}${result.reason ? ` (${result.reason})` : ''}`);
    }
  }
  assert.deepEqual(failures.slice(0, 12), [], `${failures.length} skill-chapter grounding failures`);
});

test('grounding: no aid leaks generic filler for any chapter', () => {
  const leaks = [];
  for (const [subjectId, chapterId] of chapters) {
    const aids = buildLearningAids(subjectId, chapterId);
    for (const aid of aids.aids) {
      const blob = JSON.stringify(aid.data ?? '');
      for (const re of FILLER) {
        if (re.test(blob)) leaks.push(`${subjectId}/${chapterId}#${aid.id} <- ${re}`);
      }
    }
  }
  assert.deepEqual(leaks.slice(0, 10), [], `${leaks.length} filler leaks`);
});

test('grounding: TL;DR summary is lesson-derived (answer to a TL;DR click)', () => {
  for (const [subjectId, chapterId] of chapters) {
    const tldr = buildLearningAids(subjectId, chapterId).aids.find((a) => a.id === 'tldr').data;
    assert.ok(typeof tldr.summary === 'string' && tldr.summary.length >= 20, `${subjectId}/${chapterId} TL;DR summary`);
    assert.ok(Array.isArray(tldr.points) && tldr.points.length >= 1, `${subjectId}/${chapterId} TL;DR points`);
    assert.ok(typeof tldr.takeaway === 'string' && tldr.takeaway.length >= 10, `${subjectId}/${chapterId} TL;DR takeaway`);
  }
});

test('grounding: no aid renders [object Object] or NaN', () => {
  const defects = [];
  const walk = (value, path, out) => {
    if (typeof value === 'string') {
      if (/\[object Object\]|\bNaN\b/.test(value)) out.push(`${path} => ${value.slice(0, 60)}`);
    } else if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${path}[${i}]`, out));
    } else if (value && typeof value === 'object') {
      for (const k of Object.keys(value)) walk(value[k], `${path}.${k}`, out);
    }
  };
  for (const [subjectId, chapterId] of chapters) {
    for (const aid of buildLearningAids(subjectId, chapterId).aids) {
      walk(aid.data, `${subjectId}/${chapterId}#${aid.id}`, defects);
    }
  }
  assert.deepEqual(defects.slice(0, 10), [], `${defects.length} rendering defects`);
});

test('grounding: QuizMe scenario steps are display strings (not {text,marks} objects)', () => {
  for (const [subjectId, chapterId] of chapters) {
    const quiz = buildLearningAids(subjectId, chapterId).aids.find((a) => a.id === 'quizme').data;
    for (const q of quiz.scenario) {
      assert.ok(Array.isArray(q.steps), `${subjectId}/${chapterId} scenario steps array`);
      for (const step of q.steps) {
        assert.equal(typeof step, 'string', `${subjectId}/${chapterId} scenario step type`);
        assert.ok(step.length > 0, `${subjectId}/${chapterId} scenario step empty`);
      }
      assert.equal(typeof q.explanation, 'string', `${subjectId}/${chapterId} scenario explanation type`);
    }
  }
});

test('grounding: solved-exercise formula labels match the chapter method', () => {
  const solved = (subjectId, chapterId) => buildLearningAids(subjectId, chapterId)
    .aids.find((a) => a.id === 'solveliketeacher').data;
  const realNumbers = solved('mathematics', 'real-numbers');
  assert.ok(realNumbers.some((s) => /HCF|Euclid/i.test(s.formulaUsed.formula)), 'Real Numbers should surface the HCF method');
  const linear = solved('mathematics', 'pair-of-linear-equations');
  assert.ok(linear.every((s) => !/Denominator Prime Factor Rule/i.test(s.formulaUsed.formula)), 'linear equations must not be labelled decimal-termination');
  const quadratic = solved('mathematics', 'quadratic-equations');
  assert.ok(quadratic.every((s) => !/Pythagoras/i.test(s.formulaUsed.formula)), 'quadratic equations must not be labelled Pythagoras');
});

test('grounding: ELI gloss keeps plurals and does not nest replacements', () => {
  const keyideas = buildLearningAids('mathematics', 'pair-of-linear-equations').aids.find((a) => a.id === 'keyideas').data;
  for (const row of keyideas) {
    assert.doesNotMatch(row.eli5, /a math sentence with = signs|a math sentence with an equals signs|\ba a\b|\ba an\b/i);
  }
});

test('grounding: ELI5/ELI10/ELI15/ELI18 stay populated across subjects', () => {
  for (const [subjectId, chapterId] of chapters) {
    const eli = buildLearningAids(subjectId, chapterId).aids.find((a) => a.id === 'eli').data;
    assert.deepEqual(eli.levels.map((l) => l.level), [5, 10, 15, 18], `${subjectId}/${chapterId} ELI levels`);
    for (const level of eli.levels) {
      assert.ok(level.concepts.length > 0, `${subjectId}/${chapterId} ELI ${level.level} concepts`);
      for (const concept of level.concepts) {
        assert.ok(typeof concept.text === 'string' && concept.text.length > 10, `${subjectId}/${chapterId} ELI ${level.level} text`);
      }
    }
  }
});
