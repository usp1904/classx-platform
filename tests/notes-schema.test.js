import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const LESSON_ROOT = path.resolve('server', 'data', 'lessons');

function lessonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...lessonFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.json')) out.push(full);
  }
  return out;
}

test('notes schema: every authored note pack has real, structured content', () => {
  const withNotes = lessonFiles(LESSON_ROOT).filter((file) => {
    const lesson = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Boolean(lesson.notes || lesson.exam_questions);
  });
  assert.ok(withNotes.length >= 1, 'at least one chapter must ship notes + exam questions');

  for (const file of withNotes) {
    const lesson = JSON.parse(fs.readFileSync(file, 'utf8'));
    const label = path.relative(LESSON_ROOT, file);
    if (lesson.notes) {
      assert.ok(typeof lesson.notes.overview === 'string' && lesson.notes.overview.length >= 80, `${label}: notes.overview too short`);
      assert.ok(Array.isArray(lesson.notes.sections) && lesson.notes.sections.length >= 4, `${label}: needs >= 4 note sections`);
      for (const section of lesson.notes.sections) {
        assert.ok(section.title, `${label}: note section missing title`);
        assert.ok(typeof section.body === 'string' && section.body.split(/\s+/).length >= 90, `${label}: note section "${section.title}" is under 90 words`);
        assert.ok(Array.isArray(section.key_points) && section.key_points.length >= 2, `${label}: "${section.title}" needs >= 2 key points`);
        assert.ok(typeof section.memory_hook === 'string' && section.memory_hook.length >= 20, `${label}: "${section.title}" needs a memory hook`);
      }
    }
    if (lesson.exam_questions) {
      assert.ok(lesson.exam_questions.length >= 5, `${label}: needs >= 5 exam questions`);
      for (const question of lesson.exam_questions) {
        assert.ok(question.id && question.question, `${label}: exam question missing id/question`);
        assert.ok([1, 2, 3, 4, 5].includes(question.marks), `${label}: ${question.id} has invalid marks ${question.marks}`);
        assert.ok(Array.isArray(question.answer_steps) && question.answer_steps.length >= 1, `${label}: ${question.id} missing answer steps`);
        const total = question.answer_steps.reduce((sum, step) => sum + Number(step.marks || 0), 0);
        assert.equal(total, question.marks, `${label}: ${question.id} step marks ${total} != ${question.marks}`);
        assert.ok(question.final_answer, `${label}: ${question.id} missing final answer`);
        assert.ok(question.memory_hook, `${label}: ${question.id} missing memory hook`);
      }
    }
  }
});
