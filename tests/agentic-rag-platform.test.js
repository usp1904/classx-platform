import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { alignSyllabusContent } from '../server/lib/agents/syllabus-align.js';
import { answerLearningAidQuestion, streamLearningAidAnswer } from '../server/lib/agents/aid-answer.js';
import { runStore, registerHook, checkpointSnapshot, listCheckpoints } from '../server/lib/agents/checkpoint-store.js';
import { buildLearningAids } from '../server/lib/learning-aids.js';
import { runAgenticRag } from '../server/lib/agentic-rag.js';
import { getChapter, getLesson } from '../server/lib/data.js';
import { okfIndex } from '../server/lib/okf-metadata.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('syllabus alignment: maps OKF topics, lesson concepts and textbook chunks onto one record', () => {
  const chapter = getChapter('mathematics', 'surface-areas-and-volumes');
  const lesson = getLesson('mathematics', 'surface-areas-and-volumes');
  const okfTopics = okfIndex.topicsForChapter('mathematics', chapter);
  const chunks = [
    {
      chunkId: 'tb:1',
      type: 'textbook',
      title: 'Surface Areas and Volumes',
      text: 'Surface area of a combination of solids and volume of a frustum.',
      page: 142,
      book: 'NCERT Mathematics',
      okf: { topic: okfTopics[0] ? { id: okfTopics[0].id, name: okfTopics[0].name } : null },
    },
    {
      chunkId: 'lesson:1',
      type: 'concept',
      title: 'Volume of a Frustum',
      text: 'Derive the volume of a frustum from two cones.',
    },
  ];
  const aligned = alignSyllabusContent({ subjectId: 'mathematics', chapter, lesson, okfTopics, chunks });
  assert.equal(aligned.subjectId, 'mathematics');
  assert.equal(aligned.chapterId, 'surface-areas-and-volumes');
  assert.ok(aligned.topics.length > 0, 'expected OKF topics');
  assert.ok(aligned.concepts.length > 0, 'expected authored concepts');
  assert.ok(aligned.coverage.alignedConcepts > 0, 'concepts should link to syllabus topics');
  assert.ok(aligned.coverage.alignedTopics > 0, 'topics should show content coverage');
  assert.ok(aligned.coverage.topicCoverage > 0 && aligned.coverage.topicCoverage <= 1, 'topic coverage metric');
  assert.ok(aligned.coverage.conceptCoverage > 0 && aligned.coverage.conceptCoverage <= 1, 'concept coverage metric');
  assert.deepEqual(aligned.textbookPages, [142]);
  assert.equal(aligned.chunksByType.textbook, 1);
  assert.equal(aligned.alignedChunks[0].topicId, okfTopics[0]?.id);
  assert.equal(aligned.alignedChunks[0].page, 142);
});

test('learning aids payload: exposes chapter syllabusAlignment for notes/content generation', () => {
  const payload = buildLearningAids('mathematics', 'introduction-to-trigonometry');
  assert.ok(payload.syllabusAlignment, 'payload must expose syllabusAlignment');
  assert.ok(payload.syllabusAlignment.topics.length > 0);
  assert.ok(payload.syllabusAlignment.concepts.length > 0);
  assert.ok(payload.syllabusAlignment.coverage.okfTopics >= 1);
  assert.ok(Array.isArray(payload.syllabusAlignment.textbookPages));
});

test('ask pipeline: returns alignment + checkpoint with ordered stages and no raw question storage', async () => {
  runStore.reset();
  const hookEvents = [];
  const off = registerHook('checkpoint', (event) => hookEvents.push(event));
  const stages = [];
  const marker = 'zzq-private-question-marker-98123';
  let answer;
  try {
    answer = await answerLearningAidQuestion({
      subjectId: 'mathematics',
      chapterId: 'real-numbers',
      aidId: 'tutormode',
      question: `Explain Real Numbers HCF with an example ${marker}`,
      onStage: (entry) => stages.push(entry),
    });
  } finally {
    off();
  }
  assert.equal(answer.ok, true);
  assert.ok(answer.checkpointId, 'answer must carry checkpointId');
  assert.ok(answer.alignment?.topics?.length > 0, 'answer must carry syllabus alignment');
  assert.ok(answer.alignment.coverage.retrievalChunks >= 1);
  const names = stages.map((s) => s.name);
  assert.deepEqual(names, ['received', 'metadata_aligned', 'retrieved', 'composed', 'completed']);
  assert.ok(hookEvents.length >= names.length, 'hooks should observe each checkpoint stage');

  const checkpoint = checkpointSnapshot(answer.checkpointId);
  assert.ok(checkpoint, 'checkpoint must be retrievable');
  assert.equal(checkpoint.status, 'completed');
  assert.match(checkpoint.questionHash, /^[a-f0-9]{24}$/);
  assert.ok(!JSON.stringify(checkpoint).includes(marker), 'raw question text must not be stored');
  assert.ok(checkpoint.stages.some((s) => s.name === 'retrieved'));
  assert.ok(listCheckpoints({ kind: 'learning-aid-ask' }).some((r) => r.id === answer.checkpointId));
});

test('ask streaming: emits SSE stage events, grounded answer and done checkpoint', async () => {
  const headers = {};
  const writes = [];
  let ended = false;
  const res = {
    setHeader: (key, value) => { headers[key.toLowerCase()] = value; },
    flushHeaders: () => {},
    write: (chunk) => { writes.push(chunk); },
    end: () => { ended = true; },
  };
  const answer = await streamLearningAidAnswer({
    res,
    body: {
      subjectId: 'mathematics',
      chapterId: 'real-numbers',
      aidId: 'cheatsheet',
      question: 'What is the Fundamental Theorem of Arithmetic?',
    },
  });
  assert.equal(ended, true);
  assert.match(headers['content-type'], /text\/event-stream/);
  assert.equal(headers['cache-control'], 'no-cache, no-transform');
  const stream = writes.join('');
  assert.match(stream, /event: stage/);
  assert.match(stream, /event: answer/);
  assert.match(stream, /event: done/);
  const doneLine = stream.split('\n\n').find((block) => block.startsWith('event: done'));
  const done = JSON.parse(doneLine.split('data: ')[1]);
  assert.equal(done.ok, true);
  assert.equal(done.checkpointId, answer.checkpointId);
  assert.ok(answer.alignment?.topics?.length > 0);
});

test('tutor pipeline: runAgenticRag records checkpoint stages and emits hooks', async () => {
  const completed = [];
  const off = registerHook('rag:completed', (event) => completed.push(event));
  let result;
  try {
    result = await runAgenticRag({
      question: 'State the Fundamental Theorem of Arithmetic.',
      subjectId: 'mathematics',
      chapterId: 'real-numbers',
    });
  } finally {
    off();
  }
  assert.ok(result.checkpointId, 'tutor result must carry checkpointId');
  assert.ok(result.alignment?.coverage, 'tutor result must carry chapter alignment summary');
  assert.ok(result.alignment.chapterId === 'real-numbers');
  assert.ok(result.alignment.coverage.okfTopics >= 1);
  const checkpoint = checkpointSnapshot(result.checkpointId);
  assert.ok(checkpoint, 'tutor checkpoint must be retrievable');
  assert.ok(checkpoint.stages.some((s) => s.name === 'query_analyzer'));
  assert.ok(checkpoint.stages.some((s) => s.name === 'completed'));
  assert.ok(completed.some((e) => e.checkpointId === result.checkpointId));
});

test('platform wiring: streaming + checkpoint routes and docs exist', () => {
  const index = fs.readFileSync(path.join(ROOT, 'server/index.js'), 'utf8');
  assert.ok(index.includes("'/api/learning-aids/ask/stream'"), 'stream route missing');
  assert.ok(index.includes("'/api/tutor/stream'"), 'tutor stream route missing');
  assert.ok(index.includes("'/api/learning-aids/checkpoints/:id'"), 'checkpoint lookup route missing');
  assert.ok(index.includes('learningAidsAskRateLimit'), 'learning aid ask rate limit missing');
  assert.ok(index.includes('moderateText(question)'), 'learning aid ask moderation missing');
  assert.ok(index.includes("mode: `learning-aid:${String(body.aidId || 'tutormode')}`"), 'learning aid ask cache key missing');
  assert.ok(index.includes('summarizeTutorAlignment'), 'tutor alignment summary wiring missing');
  assert.ok(index.includes("'/api/eval/outcome'"), 'outcome golden-set route missing');
  assert.ok(index.includes('outcomeEvalSnapshot()'), 'outcome golden-set health wiring missing');
  const types = fs.readFileSync(path.join(ROOT, 'web/src/types.ts'), 'utf8');
  assert.ok(types.includes('syllabusAlignment'), 'types should describe syllabusAlignment');
  const instructions = fs.readFileSync(path.join(ROOT, 'INSTRUCTIONS.md'), 'utf8');
  assert.ok(instructions.includes('Checkpoints, stores, streaming, hooks'), 'INSTRUCTIONS must track platform progress');
});
