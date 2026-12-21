import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { composeAidAnswer, clip } from '../server/lib/agents/aid-compose.js';
import { simpleExplain, memoryHook } from '../server/lib/agents/student-voice.js';
import { answerLearningAidQuestion } from '../server/lib/agents/aid-answer.js';
import { buildLearningAids } from '../server/lib/learning-aids.js';
import { buildPrompt } from '../server/lib/ai.js';
import { getChapter, getLesson } from '../server/lib/data.js';
import { okfIndex } from '../server/lib/okf-metadata.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const marker = 'UNLIMITED_END_MARKER_7F3A9C';
const longExplanation = Array.from({ length: 22 }, (_, i) => (
  `Concept sentence ${i + 1} explains how the surface area of a cone is built from its circular base and curved surface using the radius, height and slant height.`
)).join(' ') + ` ${marker}`;

test('response helpers keep full authored text instead of clipping to word or character caps', () => {
  assert.equal(clip(longExplanation, 40), clean(longExplanation));
  assert.ok(simpleExplain(longExplanation, 5).includes(marker), 'simpleExplain must preserve all sentences');
  assert.ok(memoryHook(longExplanation, 'Cone').includes(marker), 'memoryHook must not slice long text');
});

test('composed learning-aid answer keeps the full retrieved explanation as evidence and synthesizes the answer', () => {
  const chapter = getChapter('mathematics', 'surface-areas-and-volumes');
  const lesson = getLesson('mathematics', 'surface-areas-and-volumes');
  const okfTopics = okfIndex.topicsForChapter('mathematics', chapter);
  const answer = composeAidAnswer({
    question: 'Explain the surface area of a cone in detail.',
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    chapter,
    lesson,
    aidId: 'tutormode',
    aidLabel: 'Tutor Mode',
    okfTopics,
    chunks: [{
      id: 'test:long-cone',
      type: 'concept',
      title: 'Surface Area of a Cone',
      text: longExplanation,
      chapterName: chapter.name,
      subjectName: chapter.subjectName,
    }],
  });
  assert.ok(Array.isArray(answer.evidence) && answer.evidence.length >= 1, 'evidence must expose the retrieval set');
  assert.equal(clean(answer.evidence[0].text), clean(longExplanation), 'evidence text must not be clipped before the end of the passage');
  assert.ok(!answer.answer.includes(marker), 'raw source passage must not be pasted into the learner-facing answer');
  assert.ok(answer.answer.length > 400, 'answer must remain substantive after synthesis');
  assert.ok(Array.isArray(answer.keyPoints) && answer.keyPoints.length > 0, 'answer should expose clear bullet key points');
});

test('learning aids preserve the full chapter summary as source while overview is synthesized', () => {
  const chapter = getChapter('mathematics', 'real-numbers');
  const payload = buildLearningAids('mathematics', 'real-numbers');
  const overview = payload.aids.find((aid) => aid.id === 'chapteroverview').data;
  assert.ok(chapter.summary, 'fixture chapter needs an authored summary');
  assert.equal(clean(overview.sourceSummary), clean(chapter.summary), 'full authored summary must be preserved as source');
  assert.notEqual(clean(overview.summary), clean(chapter.summary), 'overview must be a synthesized orientation, not a raw copy');
  assert.ok(overview.summary.length > 80, 'overview must be a substantial orientation');
  assert.match(overview.summary, /Real Numbers/i);
});

test('follow-up question expands the previous topic explanation and keeps prior focus', async () => {
  const first = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'How do I find the surface area of a cone?',
    persona: 'student',
  });
  const history = [
    { role: 'user', content: first.question },
    { role: 'assistant', content: first.answer },
  ];
  const followUp = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'Why does that formula work? Please explain the topic in more detail.',
    persona: 'student',
    history,
  });
  assert.equal(followUp.ok, true);
  assert.equal(followUp.followUp, true, 'server must detect follow-up turns');
  assert.ok(followUp.followUpDepth >= 1);
  assert.match(`${followUp.focusConcept || ''} ${followUp.answer}`, /cone|surface area/i, 'follow-up must retain the prior topic');
  assert.ok(typeof followUp.expandedExplanation === 'string' && followUp.expandedExplanation.length >= 80,
    'follow-up must include an expanded explanation');
  assert.ok(Array.isArray(followUp.keyPoints) && followUp.keyPoints.length >= 2, 'follow-up should keep bullet key points');
  assert.ok(!JSON.stringify(followUp).includes('[object Object]'));
  assert.ok(followUp.followUpStepByStep?.length >= 2, 'follow-up should add a deeper step ladder');
});

test('tutor prompt keeps full context and conversation history and asks for thorough answers', () => {
  const context = `${'Grounding passage. '.repeat(200)}CONTEXT_END_MARKER`;
  const history = Array.from({ length: 4 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `History turn ${i} HISTORY_MARKER_${i}`,
  }));
  const prompt = buildPrompt({
    question: 'Explain why the formula works.',
    mode: 'board',
    context,
    chapter: { subjectName: 'Mathematics', name: 'Surface Areas and Volumes' },
    history,
  });
  assert.match(prompt[0].content, /thorough|expand|bullet/i);
  assert.ok(prompt[1].content.includes('CONTEXT_END_MARKER'), 'prompt context must not be truncated');
  for (let i = 0; i < history.length; i += 1) {
    assert.ok(prompt[1].content.includes(`HISTORY_MARKER_${i}`), `history turn ${i} must reach the prompt`);
  }
  const aiSource = fs.readFileSync(path.join(ROOT, 'server/lib/ai.js'), 'utf8');
  assert.ok(!/max_tokens\s*:/.test(aiSource), 'provider request must not cap response tokens');
});

test('ask UI forwards conversation history so follow-ups can expand the topic', () => {
  const api = fs.readFileSync(path.join(ROOT, 'web/src/api.ts'), 'utf8');
  assert.ok(/learningAidsAsk[\s\S]*history/.test(api), 'api.ts must accept ask history');
  const screen = fs.readFileSync(path.join(ROOT, 'web/src/screens/LearningAids.tsx'), 'utf8');
  assert.ok(/learningAidsAsk[\s\S]*history/.test(screen), 'AidAskBox must send prior turns');
  assert.ok(screen.includes('keyPoints'), 'AidAskBox must render bullet key points');
  assert.ok(screen.includes('expandedExplanation'), 'AidAskBox must render follow-up expansion');
});
