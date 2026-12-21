import test from 'node:test';
import assert from 'node:assert/strict';

import { composeAidAnswer } from '../server/lib/agents/aid-compose.js';
import { buildLearningAids } from '../server/lib/learning-aids.js';
import { getChapter, getLesson } from '../server/lib/data.js';
import { okfIndex } from '../server/lib/okf-metadata.js';

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const SOURCE_MARKER = 'ORIGINAL_TEXTBOOK_PARAGRAPH_MARKER_91B2';

function composeFor(persona = 'student', question = 'Explain the surface area of a cone in detail.') {
  const chapter = getChapter('mathematics', 'surface-areas-and-volumes');
  const lesson = getLesson('mathematics', 'surface-areas-and-volumes');
  const rawSource = [
    'A cone has a circular base and a curved surface that meets at a single vertex.',
    'The curved surface area is the region that wraps around the cone, while the total surface area adds the circular base.',
    'The slant height links the radius and the vertical height.',
    SOURCE_MARKER,
  ].join(' ');
  const answer = composeAidAnswer({
    question,
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    chapter,
    lesson,
    aidId: 'tutormode',
    aidLabel: 'Tutor Mode',
    persona,
    okfTopics: okfIndex.topicsForChapter('mathematics', chapter),
    chunks: [{
      id: 'test:source-cone',
      type: 'textbook',
      title: 'Surface Area of a Cone',
      text: rawSource,
      chapterName: chapter.name,
      subjectName: chapter.subjectName,
      page: 145,
    }],
  });
  return { answer, rawSource, chapter, lesson };
}

test('learning-aid outcome synthesizes a polished response instead of pasting source paragraphs', () => {
  const { answer, rawSource } = composeFor('student');
  assert.equal(answer.ok, true);
  assert.ok(typeof answer.answer === 'string' && answer.answer.length > 400, 'answer must be substantive');
  assert.ok(!answer.answer.includes(SOURCE_MARKER), 'raw source paragraph must not be pasted into the answer');
  assert.notEqual(clean(answer.answer), clean(rawSource));
  assert.match(answer.answer, /##\s+Big idea/i);
  assert.match(answer.answer, /##\s+Why it works|##\s+How it works/i);
  assert.match(answer.answer, /##\s+Check yourself|##\s+Self-check/i);
  assert.match(answer.answer, /cone|surface area/i);
  assert.ok(Array.isArray(answer.evidence) && answer.evidence.length >= 1, 'full evidence must stay available separately');
  assert.ok(answer.evidence.some((item) => String(item.text || '').includes(SOURCE_MARKER)), 'evidence keeps the full source passage');
  assert.ok(answer.agentTrace && Array.isArray(answer.agentTrace.observe) && Array.isArray(answer.agentTrace.think) && Array.isArray(answer.agentTrace.act),
    'response must document observe/think/act purpose');
});

test('student, teacher and parent outcomes are meaningfully different and audience-aware', () => {
  const student = composeFor('student').answer.answer;
  const teacher = composeFor('teacher').answer.answer;
  const parent = composeFor('parent').answer.answer;

  assert.notEqual(student, teacher);
  assert.notEqual(student, parent);
  assert.notEqual(teacher, parent);

  assert.match(student, /Big idea/i);
  assert.match(student, /Check yourself|Self-check/i);
  assert.match(teacher, /Teaching objective/i);
  assert.match(teacher, /Board-ready|marking/i);
  assert.match(teacher, /Misconception|Common error/i);
  assert.match(parent, /What your child is learning/i);
  assert.match(parent, /How to help at home/i);
  assert.match(parent, /What to ask/i);

  for (const text of [student, teacher, parent]) {
    assert.match(text, /cone|surface area/i);
    assert.ok(!text.includes('[object Object]'));
    assert.ok(!text.includes(SOURCE_MARKER));
  }
});

test('learning aid chapter overview is a polished orientation, not the raw summary', () => {
  const chapter = getChapter('mathematics', 'real-numbers');
  const payload = buildLearningAids('mathematics', 'real-numbers');
  const overview = payload.aids.find((aid) => aid.id === 'chapteroverview').data;
  assert.ok(overview.summary.length > 80, 'overview should orient the learner in full sentences');
  assert.notEqual(clean(overview.summary), clean(chapter.summary));
  assert.match(overview.summary, /Euclid|Fundamental Theorem/i);
  assert.match(overview.summary, /this chapter|you will|you can/i);
  assert.ok(Array.isArray(overview.sections) && overview.sections.length > 0);
});
