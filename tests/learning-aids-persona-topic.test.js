import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLearningAids } from '../server/lib/learning-aids.js';
import { resolvePersona, PERSONA_IDS } from '../server/lib/agents/personas.js';
import { resolveTopic } from '../server/lib/agents/topics.js';
import { getChapter, getLesson } from '../server/lib/data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const byId = (payload, id) => payload.aids.find((aid) => aid.id === id);
const chapter = getChapter('mathematics', 'real-numbers');
const lesson = getLesson('mathematics', 'real-numbers');
const officialTopic = chapter.topics.find((t) => typeof t === 'object').name;

test('persona: resolves student by default and for unknown ids', () => {
  assert.deepEqual(PERSONA_IDS, ['student', 'teacher', 'parent']);
  assert.equal(resolvePersona(''), 'student');
  assert.equal(resolvePersona('nope'), 'student');
  assert.equal(resolvePersona('teacher'), 'teacher');
  assert.equal(resolvePersona('PARENT'), 'parent');
});

test('persona: teacher framing carries objective, board wording and common errors', () => {
  const payload = buildLearningAids('mathematics', 'real-numbers', { persona: 'teacher' });
  assert.equal(payload.persona, 'teacher');
  assert.equal(payload.personaLabel, 'Teacher');
  const aid = byId(payload, 'cheatsheet');
  assert.equal(typeof aid.whyItHelps, 'string');
  assert.ok(aid.whyItHelps.length > 20);
  assert.equal(aid.personaView.persona, 'teacher');
  assert.ok(aid.personaView.objective.length > 0);
  assert.ok(Array.isArray(aid.personaView.commonErrors));
  assert.ok(aid.personaView.markSchemeHint.length > 0);
  assert.ok(!JSON.stringify(aid.personaView).includes('[object Object]'));
});

test('persona: parent framing is plain-language and student framing is study-oriented', () => {
  const parent = buildLearningAids('mathematics', 'real-numbers', { persona: 'parent' });
  const pv = byId(parent, 'tldr').personaView;
  assert.equal(pv.persona, 'parent');
  assert.ok(pv.whatTheyLearn.length > 0);
  assert.ok(Array.isArray(pv.askThem) && pv.askThem.every((q) => typeof q === 'string'));
  assert.ok(pv.supportAtHome.length > 0);
  assert.ok(!JSON.stringify(pv).includes('[object Object]'));

  const student = buildLearningAids('mathematics', 'real-numbers');
  const sv = byId(student, 'tldr').personaView;
  assert.equal(student.persona, 'student');
  assert.equal(sv.persona, 'student');
  assert.ok(Array.isArray(sv.checkYourself) && sv.checkYourself.every((q) => typeof q === 'string'));
  assert.ok(sv.nextStep.length > 0);
});

test('topic: whole chapter is the default and exposes the topic index', () => {
  const payload = buildLearningAids('mathematics', 'real-numbers');
  assert.equal(payload.topic.all, true);
  assert.equal(payload.topic.id, 'all');
  assert.ok(Array.isArray(payload.topics) && payload.topics.length > 0);
  assert.ok(payload.topics.some((t) => t.id === 'all'));
  assert.ok(payload.topics.some((t) => t.type === 'syllabus'));
  assert.ok(payload.topics.some((t) => t.type === 'concept'));
});

test('topic: selecting a syllabus topic narrows the focused concepts without inventing any', () => {
  const full = buildLearningAids('mathematics', 'real-numbers');
  const scoped = buildLearningAids('mathematics', 'real-numbers', { topic: officialTopic });
  assert.equal(scoped.topic.all, false);
  assert.equal(scoped.topic.name, officialTopic);
  assert.ok(scoped.topic.basedOn.includes('syllabus'));
  const allIds = new Set(full.sharedContext.allConcepts.map((c) => c.id));
  assert.ok(scoped.sharedContext.focusConcepts.length > 0);
  assert.ok(scoped.sharedContext.focusConcepts.length <= full.sharedContext.allConcepts.length);
  assert.ok(scoped.sharedContext.focusConcepts.every((c) => allIds.has(c.id)), 'focused concepts must be authored concepts');
});

test('topic: weak mode is automatic and grounded in progress', () => {
  const weak = buildLearningAids('mathematics', 'real-numbers', {
    mode: 'weak',
    progress: { practice: { answered: 10, correct: 3 }, completedChapters: {} },
  });
  assert.equal(weak.topic.auto, true);
  assert.equal(weak.topic.id, 'weak');
  assert.ok(weak.topic.basedOn.includes('accuracy'));
  const direct = resolveTopic({ chapter, lesson, mode: 'weak', progress: { practice: { answered: 10, correct: 3 } } });
  assert.equal(direct.auto, true);
  assert.ok(direct.concepts.length > 0);
});

test('grounding: every aid exposes syllabus topics, concept ids and sources', () => {
  const payload = buildLearningAids('mathematics', 'real-numbers');
  for (const aid of payload.aids) {
    assert.ok(aid.grounding, `${aid.id} needs a grounding block`);
    assert.ok(Array.isArray(aid.grounding.syllabusTopics), `${aid.id} syllabusTopics`);
    assert.ok(Array.isArray(aid.grounding.conceptIds), `${aid.id} conceptIds`);
    assert.ok(Array.isArray(aid.grounding.sources), `${aid.id} sources`);
  }
  assert.ok(payload.aids[0].grounding.syllabusTopics.length > 0);
});

test('ui: api client forwards persona/topic/mode and the screen renders the persona lens', () => {
  const api = fs.readFileSync(path.join(ROOT, 'web/src/api.ts'), 'utf8');
  assert.ok(api.includes("persona"), 'api.ts must forward persona');
  assert.ok(api.includes("topic"), 'api.ts must forward topic');
  assert.ok(api.includes("mode"), 'api.ts must forward mode');

  const screen = fs.readFileSync(path.join(ROOT, 'web/src/screens/LearningAids.tsx'), 'utf8');
  for (const token of ['personaView', 'whyItHelps', 'grounding', 'persona', 'topic']) {
    assert.ok(screen.includes(token), `LearningAids screen must reference ${token}`);
  }
});
