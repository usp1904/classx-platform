import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const LESSON_ROOT = path.resolve('server', 'data', 'lessons');
const SUBJECT_DIRS = ['mathematics', 'science', 'social-science', 'english'];
const EXPECTED_COUNTS = { mathematics: 15, science: 15, 'social-science': 22, english: 15 };
const BANNED_FILLER = /Read the question statement carefully|Write the standard formula|draw a rough diagram|Write the relevant formula first|Then apply it step-by-step|teacher-style solutions for every problem|Each problem is worked out exactly as a teacher explains in class/i;

const normalize = (value) => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();

function lessonFiles(subject) {
  const dir = path.join(LESSON_ROOT, subject);
  return fs.readdirSync(dir).filter((file) => file.endsWith('.json')).map((file) => path.join(dir, file));
}

function allProblems(lesson) {
  const worked = (lesson.worked_examples || []).map((item) => ({
    kind: 'worked_example',
    question: item.problem || item.question || '',
    final_answer: item.final_answer || item.answer || '',
  }));
  const exercises = Object.values(lesson.exercises || {}).flatMap((group) =>
    (group.problems || []).map((item) => ({
      kind: 'exercise',
      question: item.question || '',
      final_answer: item.final_answer || item.answer || '',
    })),
  );
  return [...worked, ...exercises];
}

test('notes expose every worked example and exercise with a specific solution and final answer', () => {
  for (const subject of SUBJECT_DIRS) {
    const files = lessonFiles(subject);
    assert.equal(files.length, EXPECTED_COUNTS[subject], `${subject}: unexpected chapter count`);
    for (const file of files) {
      const lesson = JSON.parse(fs.readFileSync(file, 'utf8'));
      const label = path.relative(LESSON_ROOT, file);
      const sections = lesson.notes?.sections || [];
      const solved = sections.flatMap((section) => (Array.isArray(section.problems) ? section.problems : []));
      const pools = new Map();
      for (const problem of solved) {
        const key = normalize(problem.question);
        if (!pools.has(key)) pools.set(key, []);
        pools.get(key).push(problem);
      }
      const expected = allProblems(lesson);
      assert.ok(expected.length > 0, `${label}: fixture has no problems`);
      for (const source of expected) {
        const candidates = pools.get(normalize(source.question)) || [];
        const matchIndex = candidates.findIndex((item) => source.kind !== 'exercise' || normalize(item.final_answer) === normalize(source.final_answer));
        assert.ok(candidates.length > 0, `${label}: notes missing ${source.kind} "${source.question.slice(0, 70)}"`);
        const problem = candidates.splice(matchIndex >= 0 ? matchIndex : 0, 1)[0];
        assert.ok(problem, `${label}: notes missing ${source.kind} with matching answer "${source.question.slice(0, 70)}"`);
        assert.ok(Array.isArray(problem.steps) && problem.steps.length >= 1, `${label}: solved problem missing steps for "${source.question.slice(0, 50)}"`);
        assert.ok(problem.steps.every((step) => typeof step === 'string' && step.trim().length > 0), `${label}: blank solution step for "${source.question.slice(0, 50)}"`);
        assert.ok(typeof problem.final_answer === 'string' && problem.final_answer.trim().length > 0, `${label}: solved problem missing final_answer for "${source.question.slice(0, 50)}"`);
        if (source.kind === 'exercise') {
          assert.equal(normalize(problem.final_answer), normalize(source.final_answer), `${label}: final answer mismatch for "${source.question.slice(0, 50)}"`);
        }
      }
      assert.doesNotMatch(JSON.stringify(lesson.notes), BANNED_FILLER, `${label}: generic notes filler present`);
      for (const section of sections) {
        assert.ok(typeof section.body === 'string' && section.body.trim().split(/\s+/).length >= 90, `${label}: section body under 90 words (${section.id})`);
        assert.ok(Array.isArray(section.key_points) && section.key_points.length >= 2, `${label}: section needs two key points (${section.id})`);
        assert.ok(typeof section.memory_hook === 'string' && section.memory_hook.length >= 20, `${label}: section needs memory hook (${section.id})`);
      }
    }
  }
});

test('notes UI schema renders solved problems and practice sets with student and teacher views', () => {
  const types = fs.readFileSync(path.resolve('web', 'src', 'types.ts'), 'utf8');
  const noteSection = types.match(/export interface NoteSection \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(types, /export interface NoteProblem \{/);
  assert.match(types, /export interface NotePracticeSet \{/);
  assert.match(noteSection, /problems\?: NoteProblem\[\]/);
  assert.match(noteSection, /practiceSets\?: NotePracticeSet\[\]/);

  const chapter = fs.readFileSync(path.resolve('web', 'src', 'screens', 'Chapter.tsx'), 'utf8');
  assert.match(chapter, /section\.problems/);
  assert.match(chapter, /section\.practiceSets/);
  assert.match(chapter, /'teacher'/);
  assert.match(chapter, /board_tip/);
  assert.match(chapter, /final_answer/);
});
