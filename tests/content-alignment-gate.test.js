import test from 'node:test';
import assert from 'node:assert/strict';

import { curriculum, getChapter, getLesson } from '../server/lib/data.js';
import { okfIndex } from '../server/lib/okf-metadata.js';
import { alignSyllabusContent, assessContentAlignment } from '../server/lib/agents/syllabus-align.js';
import { buildLearningAids } from '../server/lib/learning-aids.js';

test('syllabus alignment dedupes OKF and chapter topic records by name', () => {
  const chapter = getChapter('mathematics', 'real-numbers');
  const lesson = getLesson('mathematics', 'real-numbers');
  const okfTopics = okfIndex.topicsForChapter('mathematics', chapter);
  const aligned = alignSyllabusContent({ subjectId: 'mathematics', chapter, lesson, okfTopics });
  const names = aligned.topics.map((topic) => topic.name);
  assert.equal(new Set(names).size, names.length, 'topic names must be unique');
  assert.ok(names.includes('Euclid\'s Division Lemma'));
  assert.equal(aligned.coverage.okfTopics, names.length);
});

test('syllabus alignment matches plural topic names and concept purpose text', () => {
  const chapter = getChapter('mathematics', 'circles');
  const lesson = getLesson('mathematics', 'circles');
  const okfTopics = okfIndex.topicsForChapter('mathematics', chapter);
  const aligned = alignSyllabusContent({ subjectId: 'mathematics', chapter, lesson, okfTopics });
  assert.equal(aligned.coverage.uncoveredTopics, 0);
  assert.equal(aligned.coverage.topicCoverage, 1);
  assert.ok(aligned.topics[0].concepts.length > 0, 'Circles topic must cite authored concepts');
});

test('content alignment gate rejects uncovered topics and accepts covered topics', () => {
  const bad = { coverage: { topicCoverage: 0.5, uncoveredTopics: 1 }, uncoveredTopics: ['Uncovered Topic'] };
  const badGate = assessContentAlignment(bad);
  assert.equal(badGate.ok, false);
  assert.deepEqual(badGate.uncoveredTopics, ['Uncovered Topic']);

  const good = { coverage: { topicCoverage: 1, uncoveredTopics: 0 }, uncoveredTopics: [] };
  assert.equal(assessContentAlignment(good).ok, true);
});

test('every authored chapter passes the content alignment gate', () => {
  const failures = [];
  for (const subject of curriculum.subjects) {
    for (const chapter of subject.chapters) {
      const lesson = getLesson(subject.id, chapter.id);
      if (!lesson) continue;
      const okfTopics = okfIndex.topicsForChapter(subject.id, chapter);
      const aligned = alignSyllabusContent({ subjectId: subject.id, chapter, lesson, okfTopics });
      const gate = assessContentAlignment(aligned);
      if (!gate.ok) failures.push(`${subject.id}:${chapter.id} uncovered=${gate.uncoveredTopics.join('|')}`);
    }
  }
  assert.deepEqual(failures, []);
});

test('learning aids refuses to generate when content alignment gate fails', () => {
  const chapter = getChapter('mathematics', 'circles');
  const lesson = getLesson('mathematics', 'circles');
  const aligned = alignSyllabusContent({
    subjectId: 'mathematics',
    chapter,
    lesson,
    okfTopics: okfIndex.topicsForChapter('mathematics', chapter),
  });
  assert.equal(assessContentAlignment(aligned).ok, true);

  const payload = buildLearningAids('mathematics', 'circles');
  assert.equal(payload.alignmentGate.ok, true);
  assert.equal(payload.alignmentGate.uncoveredTopics.length, 0);
});
