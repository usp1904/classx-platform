import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLearningAids } from '../server/lib/learning-aids.js';
import { evaluateAids } from '../server/lib/agents/aid-eval.js';
import { subjects } from '../server/lib/data.js';

const byId = (payload, id) => payload.aids.find((aid) => aid.id === id);
const samples = [
  ['mathematics', 'real-numbers'],
  ['science', 'life-processes'],
  ['social-science', 'power-sharing'],
  ['english', 'determiners'],
  ['english', 'reading-comprehension-factual-literary-discursive'],
];

const DANGLING = /\b(and|or|but|the|of|to|when|where|which|you|with|from|in|on|is|are|was|were)\.$/i;

test('big picture: hook is a bounded, readable lead not a run-on of outcomes', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'bigpicture').data;
    const words = data.hook.split(/\s+/).filter(Boolean).length;
    assert.ok(words <= 34, `${subjectId}/${chapterId} hook run-on (${words} words): ${data.hook}`);
    assert.ok(/[.!?]$/.test(data.hook), `${subjectId}/${chapterId} hook missing terminal punctuation: ${data.hook}`);
    assert.ok(!/\bintegers Explain\b/.test(data.hook), `${subjectId}/${chapterId} hook concatenated outcomes`);
    assert.ok(data.summary.length >= 40, `${subjectId}/${chapterId} big picture summary too thin`);
    const sentences = data.summary.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    assert.equal(new Set(sentences).size, sentences.length, `${subjectId}/${chapterId} big picture summary duplicates sentences`);
    assert.ok(Array.isArray(data.conceptArc) && data.conceptArc.length > 0, `${subjectId}/${chapterId} conceptArc empty`);
    assert.ok(Array.isArray(data.prerequisites), `${subjectId}/${chapterId} prerequisites not an array`);
  }
});

test('chapter overview: summary is bounded to one readable lead', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'chapteroverview').data;
    const words = data.summary.split(/\s+/).filter(Boolean).length;
    assert.ok(words <= 19, `${subjectId}/${chapterId} overview summary run-on (${words} words)`);
    assert.ok(/[.!?]$/.test(data.summary), `${subjectId}/${chapterId} overview summary missing punctuation`);
  }
});

test('eli: every level ends cleanly, never on a dangling connector or missing punctuation', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'eli').data;
    for (const level of data.levels) {
      for (const concept of level.concepts) {
        assert.ok(/[.!?]$/.test(concept.text), `${subjectId}/${chapterId} ELI ${level.label} no terminal punctuation: ${concept.text}`);
        assert.ok(!DANGLING.test(concept.text), `${subjectId}/${chapterId} ELI ${level.label} dangling ending: ${concept.text}`);
      }
    }
  }
});

test('evals: all 32 skill checks pass for every chapter', () => {
  let checks = 0;
  for (const subject of subjects) {
    for (const chapter of subject.chapters) {
      const results = evaluateAids(buildLearningAids(subject.id, chapter.id));
      const failed = results.filter((r) => !r.ok);
      assert.deepEqual(failed, [], `${subject.id}/${chapter.id} failed: ${JSON.stringify(failed)}`);
      checks += results.length;
    }
  }
  assert.equal(checks, subjects.reduce((sum, s) => sum + s.chapters.length, 0) * 32);
});
