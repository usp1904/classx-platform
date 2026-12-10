import test from 'node:test';
import assert from 'node:assert/strict';
import { startExam } from '../server/lib/practice.js';

const byId = (paper) => Object.fromEntries(paper.sections.map((s) => [s.id, s]));

test('blueprint maths: official 2026-27 sections and 80 marks', () => {
  const paper = startExam({ subjectId: 'mathematics' });
  assert.equal(paper.ok, true);
  assert.equal(paper.blueprint, 'CBSE 2026-27');
  const s = byId(paper);
  assert.deepEqual(Object.keys(s), ['A', 'B', 'C', 'D', 'E']);
  assert.equal(s.A.questions.length, 20);
  assert.equal(s.A.questions.filter((q) => q.questionType === 'assertion-reason').length, 2);
  assert.equal(s.B.questions.length, 5);
  assert.ok(s.B.questions.every((q) => q.marks === 2));
  assert.equal(s.C.questions.length, 6);
  assert.ok(s.C.questions.every((q) => q.marks === 3));
  assert.equal(s.D.questions.length, 4);
  assert.ok(s.D.questions.every((q) => q.marks === 5));
  assert.equal(s.E.questions.length, 3);
  assert.ok(s.E.questions.every((q) => q.marks === 4));
  assert.equal(paper.totalMarks, 80);
});

test('blueprint science: 20 objective (16+4 A-R), 6x2, 7x3, 3x5, 3x4 = 80', () => {
  const paper = startExam({ subjectId: 'science' });
  assert.equal(paper.ok, true);
  const s = byId(paper);
  assert.equal(s.A.questions.length, 20);
  assert.equal(s.A.questions.filter((q) => q.questionType === 'assertion-reason').length, 4);
  assert.equal(s.B.questions.length, 6);
  assert.equal(s.C.questions.length, 7);
  assert.equal(s.D.questions.length, 3);
  assert.equal(s.E.questions.length, 3);
  assert.equal(paper.totalMarks, 80);
});

test('blueprint social science: 20/4x2/5x3/4x5/3x4 + map 5 = 80', () => {
  const paper = startExam({ subjectId: 'social-science' });
  assert.equal(paper.ok, true);
  const s = byId(paper);
  assert.equal(s.A.questions.length, 20);
  assert.equal(s.B.questions.length, 4);
  assert.equal(s.C.questions.length, 5);
  assert.equal(s.D.questions.length, 4);
  assert.equal(s.E.questions.length, 3);
  assert.ok(s.F, 'map section present');
  assert.equal(s.F.questions.length, 5);
  assert.equal(paper.totalMarks, 80);
});

test('blueprint english: Reading 20 + Writing/Grammar 20 + Literature 40', () => {
  const paper = startExam({ subjectId: 'english' });
  assert.equal(paper.ok, true);
  const s = byId(paper);
  assert.equal(s.A.marks, 20);
  assert.equal(s.B.marks, 20);
  assert.equal(s.C.marks, 40);
  assert.equal(paper.totalMarks, 80);
});

test('legacy custom counts still honoured', () => {
  const paper = startExam({ subjectId: 'mathematics', counts: { mcq: 3, short: 1, long: 1 } });
  assert.equal(paper.ok, true);
  assert.equal(paper.blueprint, undefined);
});
