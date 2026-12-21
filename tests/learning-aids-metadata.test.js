import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildLearningAids } from '../server/lib/learning-aids.js';
import { answerLearningAidQuestion } from '../server/lib/agents/aid-answer.js';
import { resolveTopic } from '../server/lib/agents/topics.js';
import { getChapter, getLesson } from '../server/lib/data.js';
import { getMultimodelRag } from '../server/lib/rag-multimodel.js';
import { okfIndex } from '../server/lib/okf-metadata.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isObject = (v) => v && typeof v === 'object';
const wordCount = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
const hasMetadata = (answer) => Array.isArray(answer.okfTopics) && answer.okfTopics.length > 0
  && answer.okfTopics.every((t) => isObject(t) && t.id && t.name);

test('OKF metadata: multimodel RAG chunks carry aligned OKF topic metadata', async () => {
  const rag = getMultimodelRag();
  const { results } = await rag.search('Real Numbers HCF and Euclid division lemma', {
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
    limit: 6,
  });
  assert.ok(results.length > 0, 'expected retrieval results');
  const aligned = results.filter((r) => r.okf && r.okf.topic && r.okf.topic.id);
  assert.ok(aligned.length > 0, `no chunk had an aligned OKF topic: ${JSON.stringify(results.map((r) => r.okf))}`);
  assert.ok(aligned.some((r) => r.okf.topic.name === 'Real Numbers' || (r.okf.tags || []).includes('real_numbers')),
    `aligned OKF metadata did not identify Real Numbers: ${JSON.stringify(aligned.map((r) => r.okf))}`);
  const stats = okfIndex.stats();
  assert.ok(stats.loaded && stats.topicCount > 0);
});

test('metadata topic resolution: partial metadata terms focus the right authored concept', () => {
  const chapter = getChapter('mathematics', 'introduction-to-trigonometry');
  const lesson = getLesson('mathematics', 'introduction-to-trigonometry');

  const angles = resolveTopic({ chapter, lesson, topic: 'standard angles' });
  assert.equal(angles.all, false, 'partial metadata term should focus a topic');
  assert.ok(angles.concepts.length > 0, 'focused concepts must not be empty');
  assert.ok(angles.concepts.some((c) => /Standard Angles/i.test(c.name || c.title || '')),
    `expected standard angles concept, got ${angles.concepts.map((c) => c.name)}`);

  const identities = resolveTopic({ chapter, lesson, topic: 'trigonometric identities' });
  assert.equal(identities.all, false);
  assert.ok(identities.concepts.some((c) => /Identities/i.test(c.name || c.title || '')));
});

test('learning-aid answer: student question is correlated through RAG/OKF metadata and answered in detail', async () => {
  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'How do I find the surface area of a cone?',
    persona: 'student',
  });

  assert.equal(answer.ok, true);
  assert.ok(wordCount(answer.answer) >= 35, `answer too thin (${wordCount(answer.answer)} words): ${answer.answer}`);
  assert.ok(wordCount(answer.simpleExplanation) >= 8, 'simple explanation missing');
  assert.ok(Array.isArray(answer.stepByStep) && answer.stepByStep.length >= 2, 'student needs a step ladder');
  assert.ok(typeof answer.example === 'string' && answer.example.length >= 20, 'worked example missing');
  assert.ok(typeof answer.whyItMatters === 'string' && answer.whyItMatters.length >= 20);
  assert.ok(Array.isArray(answer.followUps) && answer.followUps.length >= 2);
  assert.ok(Array.isArray(answer.sources) && answer.sources.length > 0, 'answer must carry grounded sources');
  assert.equal(answer.mode, 'grounded-metadata');
  assert.ok(hasMetadata(answer), `answer must carry OKF metadata topics: ${JSON.stringify(answer.okfTopics)}`);
  assert.ok(!JSON.stringify(answer).includes('[object Object]'));
});

test('learning-aid answer: simple-language check for a grammar question keeps the student explanation', async () => {
  const answer = await answerLearningAidQuestion({
    subjectId: 'english',
    chapterId: 'determiners',
    aidId: 'tutormode',
    question: 'When do we use a and when do we use an?',
    persona: 'student',
  });
  assert.equal(answer.ok, true);
  assert.match(`${answer.answer} ${answer.simpleExplanation} ${answer.example}`, /sound|vowel|honest|university/i);
  assert.ok(Array.isArray(answer.stepByStep) && answer.stepByStep.length >= 2);
  assert.ok(hasMetadata(answer));
});

test('learning-aid answer: sparse or unmatched questions still orient the student from chapter metadata', async () => {
  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'learnfromscratch',
    question: 'why does this chapter matter in daily life?',
    persona: 'student',
  });
  assert.equal(answer.ok, true);
  assert.ok(wordCount(answer.answer) >= 25, `orientation answer too thin: ${answer.answer}`);
  assert.ok(Array.isArray(answer.stepByStep) && answer.stepByStep.length >= 2);
  assert.ok(Array.isArray(answer.sources) && answer.sources.length > 0);
  assert.ok(hasMetadata(answer));
});

test('learning aids payload: exposes chapter OKF metadata and grounds each aid in it', () => {
  const payload = buildLearningAids('mathematics', 'introduction-to-trigonometry');
  assert.ok(Array.isArray(payload.okfTopics) && payload.okfTopics.length > 0, 'payload must expose OKF topics');
  assert.ok(payload.okfTopics.some((t) => /Trigonometry/i.test(t.name)));
  for (const aid of payload.aids) {
    assert.ok(Array.isArray(aid.grounding?.okfTopics), `${aid.id} grounding needs okfTopics`);
  }
});

test('ui wiring: ask box uses the skill-aware metadata endpoint and forwards the aid id', async () => {
  const api = (await import('node:fs')).readFileSync(path.join(ROOT, 'web/src/api.ts'), 'utf8');
  assert.ok(api.includes('/api/learning-aids/ask'), 'api.ts must call the learning-aids ask endpoint');
  assert.ok(api.includes('/api/learning-aids/ask/stream'), 'api.ts must call the streaming learning-aids ask endpoint');
  const screen = (await import('node:fs')).readFileSync(path.join(ROOT, 'web/src/screens/LearningAids.tsx'), 'utf8');
  assert.ok(screen.includes('aidId'), 'LearningAids screen must forward aidId to the ask box');
  assert.ok(screen.includes('learningAidsAskStream'), 'LearningAids screen must call the streaming ask helper');
  assert.ok(screen.includes('onStage'), 'AidAskBox must surface streamed stages');
  assert.ok(screen.includes('Evidence ('), 'AidAskBox must render an Evidence panel');
  assert.ok(screen.includes('Agent trace'), 'AidAskBox must render an Agent trace panel');
  assert.ok(!/api\.tutor\(/.test(screen), 'AidAskBox must not fall back to the generic tutor call');
});
