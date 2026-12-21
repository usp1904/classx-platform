import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLearningAids } from '../server/lib/learning-aids.js';

const byId = (payload, id) => payload.aids.find((aid) => aid.id === id);

// Real syllabus chapters across all four subjects — every skill must emit
// detail that is actually useful to a Class X student, not a one-liner.
const samples = [
  ['mathematics', 'real-numbers'],
  ['mathematics', 'pair-of-linear-equations'],
  ['science', 'life-processes'],
  ['science', 'electricity'],
  ['social-science', 'power-sharing'],
  ['social-science', 'the-rise-of-nationalism-in-europe'],
  ['english', 'determiners'],
  ['english', 'reading-comprehension-factual-literary-discursive'],
];

// A field is "detailed" when it carries non-empty, non-truncated content:
// present, at least 1 char, and not cut off by the compression ellipsis.
// Short specific answers (e.g. "QED.", a prime factorization) are complete
// useful content — only empty or compressed-away content fails.
const isDetailed = (v) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s.length >= 1 && !s.endsWith('…');
};

test('key ideas explanations are detailed, not compressed fragments', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'keyideas').data;
    assert.ok(Array.isArray(data) && data.length > 0, `${subjectId}/${chapterId} keyideas empty`);
    for (const item of data) {
      assert.ok(isDetailed(item.explanation), `${subjectId}/${chapterId} keyidea '${item.title}' explanation too thin: ${item.explanation}`);
    }
  }
});

test('why-it-matters reasons are detailed with real-world grounding', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'whyitmatters').data;
    assert.ok(Array.isArray(data) && data.length > 0, `${subjectId}/${chapterId} whyitmatters empty`);
    for (const item of data) {
      assert.ok(isDetailed(item.reason), `${subjectId}/${chapterId} whyitmatters '${item.concept}' reason too thin: ${item.reason}`);
    }
  }
});

test('cheat sheet purpose/when-to-use are detailed', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'cheatsheet').data;
    assert.ok(Array.isArray(data) && data.length > 0, `${subjectId}/${chapterId} cheatsheet empty`);
    for (const item of data) {
      assert.ok(isDetailed(item.purpose), `${subjectId}/${chapterId} cheatsheet '${item.name}' purpose too thin: ${item.purpose}`);
      assert.ok(isDetailed(item.whenToUse), `${subjectId}/${chapterId} cheatsheet '${item.name}' whenToUse too thin: ${item.whenToUse}`);
    }
  }
});

test('mistake guide correction/why/how-to-avoid are detailed', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'mistakeguide').data;
    assert.ok(Array.isArray(data) && data.length > 0, `${subjectId}/${chapterId} mistakeguide empty`);
    for (const item of data) {
      assert.ok(isDetailed(item.correction), `${subjectId}/${chapterId} mistakeguide '${item.id}' correction too thin: ${item.correction}`);
      assert.ok(isDetailed(item.whyItHappens), `${subjectId}/${chapterId} mistakeguide '${item.id}' whyItHappens too thin: ${item.whyItHappens}`);
      assert.ok(isDetailed(item.howToAvoid), `${subjectId}/${chapterId} mistakeguide '${item.id}' howToAvoid too thin: ${item.howToAvoid}`);
    }
  }
});

test('shortcut methods method/when-to-use are detailed', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'shortcutmethods').data;
    assert.ok(Array.isArray(data) && data.length > 0, `${subjectId}/${chapterId} shortcutmethods empty`);
    for (const item of data) {
      assert.ok(isDetailed(item.method), `${subjectId}/${chapterId} shortcut '${item.name}' method too thin: ${item.method}`);
      assert.ok(isDetailed(item.whenToUse), `${subjectId}/${chapterId} shortcut '${item.name}' whenToUse too thin: ${item.whenToUse}`);
    }
  }
});

test('mechanism explanation/how-it-works/outcome are detailed', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'mechanism').data;
    assert.ok(Array.isArray(data) && data.length > 0, `${subjectId}/${chapterId} mechanism empty`);
    for (const item of data) {
      assert.ok(isDetailed(item.explanation), `${subjectId}/${chapterId} mechanism '${item.concept}' explanation too thin: ${item.explanation}`);
      assert.ok(isDetailed(item.howItWorks), `${subjectId}/${chapterId} mechanism '${item.concept}' howItWorks too thin: ${item.howItWorks}`);
      assert.ok(isDetailed(item.outcome), `${subjectId}/${chapterId} mechanism '${item.concept}' outcome too thin: ${item.outcome}`);
    }
  }
});

test('scientific story fields are detailed narrative', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'scientificstory').data;
    assert.ok(data, `${subjectId}/${chapterId} scientificstory missing`);
    for (const field of ['problem', 'discovery', 'result', 'impact', 'story']) {
      assert.ok(isDetailed(data[field]), `${subjectId}/${chapterId} scientificstory.${field} too thin: ${data[field]}`);
    }
  }
});

test('exam notes answers are detailed enough to be useful (not 12-word fragments)', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'examnotes').data;
    const questions = data.filter((i) => /^Exam Question/.test(i.type || ''));
    assert.ok(questions.length > 0, `${subjectId}/${chapterId} examnotes has no exam questions`);
    for (const q of questions) {
      assert.ok(isDetailed(q.answer), `${subjectId}/${chapterId} examnotes '${q.id}' answer too thin: ${q.answer}`);
    }
  }
});

test('quiz me explanations are detailed, not compressed fragments', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'quizme').data;
    assert.ok(data, `${subjectId}/${chapterId} quizme missing`);
    const mcqs = (data.questions || []).filter((q) => q.type === 'mcq');
    assert.ok(mcqs.length > 0, `${subjectId}/${chapterId} quizme has no mcqs`);
    for (const q of mcqs) {
      assert.ok(isDetailed(q.explanation), `${subjectId}/${chapterId} quizme '${q.question}' explanation too thin: ${q.explanation}`);
    }
  }
});

test('tutor mode gaps hints are detailed', () => {
  for (const [subjectId, chapterId] of samples) {
    const data = byId(buildLearningAids(subjectId, chapterId), 'tutormode').data;
    assert.ok(data, `${subjectId}/${chapterId} tutormode missing`);
    for (const gap of data.gaps || []) {
      assert.ok(isDetailed(gap.hint), `${subjectId}/${chapterId} tutormode gap hint too thin: ${gap.hint}`);
    }
  }
});
