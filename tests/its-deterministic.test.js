import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { buildRealNumbersSeed, getRealNumbersSeed, ITS_SUBJECT_ID, ITS_CHAPTER_ID } from '../server/lib/its/seed.js';
import { createItsEngine, getItsEngine, FOLLOW_UP_ACTIONS, buildHintLadder, detectItsIntent } from '../server/lib/its/tutor.js';
import {
  buildItsFlashcards,
  buildSkillMap,
  conceptMastery,
  conceptState,
  deriveMasteryMap,
  emptyLearnerState,
  gradeItsQuiz,
  mistakeNotebook,
  nextBestSkill,
  prerequisitesMet,
  recordAttempt,
  revisionQueue,
  selectAdaptiveQuiz,
} from '../server/lib/its/mastery.js';
import { runGoldenEval, buildGoldenCases } from '../server/lib/its/eval.js';
import { itsAsk, itsQuiz, itsSubmitQuiz, itsExamples, itsFlashcards, itsRevision, itsSkillMap, itsState, itsEval } from '../server/lib/its/service.js';

const root = path.resolve(process.cwd());
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

test('ITS seed extracts Real Numbers lesson facts with retained provenance only', () => {
  const lesson = readJson('server/data/lessons/mathematics/real-numbers.json');
  const questions = readJson('server/data/questions.json').filter((q) => q.chapterId === 'real-numbers');
  const seed = buildRealNumbersSeed(lesson, questions);
  assert.equal(seed.subjectId, ITS_SUBJECT_ID);
  assert.equal(seed.chapterId, ITS_CHAPTER_ID);
  assert.equal(seed.concepts.length, lesson.concepts.length);
  assert.equal(seed.questionRecords.length, 59);
  assert.ok(seed.quizRecords.length >= 20);
  assert.equal(seed.workedExamples.length, lesson.worked_examples.length);
  assert.equal(seed.exercises.length, Object.values(lesson.exercises).reduce((sum, group) => sum + (group.problems || []).length, 0));
  for (const concept of seed.concepts) {
    assert.ok(concept.sourceId.startsWith('lesson:mathematics:real-numbers:concept:'));
    assert.ok(concept.name.length > 0);
    assert.ok(concept.text.length > 20);
  }
  for (const question of [...seed.questionRecords, ...seed.quizRecords]) {
    assert.ok(question.sourceId.startsWith('question:'));
    assert.ok(seed.conceptById.has(question.conceptId), `missing concept for ${question.id}`);
  }
  for (const unit of seed.units) {
    assert.ok(unit.sourceId && unit.text, `unit ${unit.id} missing provenance/text`);
    assert.ok(unit.sourceId.startsWith('lesson:') || unit.sourceId.startsWith('question:'));
  }
  assert.ok(seed.skillGraph.edges.length >= 5);
  assert.ok(seed.concepts.some((c) => c.id === 'irrational-proofs' && c.prerequisites.includes('decimal-expansions')));
});

test('ITS tutor routes all deterministic intents with grounded confidence and source ids', () => {
  const seed = getRealNumbersSeed();
  const engine = createItsEngine(seed);
  const state = emptyLearnerState('intent-user');
  const checks = [
    ['Explain why the square root of 2 is irrational', 'explain', 'irrational-proofs'],
    ['Show a worked example for Euclid division algorithm', 'example', 'hcf-division-algorithm'],
    ['Give a real-life analogy for decimal expansions', 'analogy', 'decimal-expansions'],
    ['Give me a hint on the fundamental theorem of arithmetic', 'hint', 'fundamental-theorem-arithmetic'],
    ['Quiz me on Euclid division lemma', 'quiz', 'euclid-division-lemma'],
    ['Why is my answer wrong for HCF?', 'why-wrong', 'hcf-division-algorithm'],
    ['What should I learn next?', 'next-step', null],
    ['Show my revision queue', 'revision', null],
  ];
  for (const [question, intent, conceptId] of checks) {
    const res = engine.ask({ question, state, userId: 'intent-user', now: 1000 });
    assert.equal(res.ok, true);
    assert.equal(res.deterministic, true);
    assert.equal(res.provider, 'deterministic-its');
    assert.equal(res.intent, intent, question);
    if (conceptId) assert.equal(res.concept.id, conceptId, question);
    assert.equal(res.state, 'answered', question);
    assert.ok(res.confidence > 0, question);
    assert.ok(res.answer.length > 20, question);
    if (conceptId) assert.ok(res.sourceId, question);
    assert.deepEqual(res.followUpActions, FOLLOW_UP_ACTIONS);
  }
  const example = engine.ask({ question: 'Show a worked example for Euclid division algorithm', state, now: 1000 });
  assert.match(example.answer, /12576|4052|135|225/);
  assert.match(example.answer, /HCF = 4/);
  const quiz = engine.ask({ question: 'Quiz me on HCF', state, now: 1000 });
  assert.ok(quiz.quiz?.question?.id);
  assert.ok(Array.isArray(quiz.quiz.question.options));
  assert.equal(quiz.quiz.question.correctIndex, undefined, 'quiz response must not leak the answer');
});

test('ITS hint ladder never reveals the answer at level one and escalates deterministically', () => {
  const seed = getRealNumbersSeed();
  const ladder = buildHintLadder(seed, { conceptId: 'hcf-division-algorithm', now: 1000 });
  assert.ok(ladder.ladder.length >= 3);
  assert.equal(ladder.ladder[0].toLowerCase().includes('answer check'), false);
  assert.equal(ladder.ladder[0].includes('HCF = 45'), false);
  assert.ok(ladder.revealAtLevel >= 4);
  const engine = createItsEngine(seed);
  const state = emptyLearnerState('hint-user');
  const one = engine.ask({ question: 'Give me a hint on HCF', hintLevel: 1, state, now: 1000 });
  const two = engine.ask({ question: 'Give me a hint on HCF', hintLevel: 2, state, now: 1000 });
  const three = engine.ask({ question: 'Give me a hint on HCF', hintLevel: 3, state, now: 1000 });
  assert.equal(one.hint.level, 1);
  assert.equal(two.hint.level, 2);
  assert.equal(three.hint.level, 3);
  assert.notEqual(one.answer, two.answer);
  assert.notEqual(two.answer, three.answer);
  assert.equal(one.answer.includes('Full answer check'), false);
});

test('ITS follow-ups resolve from history and out-of-syllabus gets an honest fallback', () => {
  const seed = getRealNumbersSeed();
  const engine = createItsEngine(seed);
  const state = emptyLearnerState('follow-user');
  const history = [
    { role: 'user', content: 'Explain Euclid division lemma' },
    { role: 'assistant', content: 'Lemma statement' },
    { role: 'user', content: 'Give example' },
  ];
  const res = engine.ask({ question: 'Give example', history, state, now: 1000 });
  assert.equal(res.intent, 'example');
  assert.equal(res.concept.id, 'euclid-division-lemma');
  assert.equal(res.followUp, true);
  const oos = engine.ask({ question: 'Explain photosynthesis in plants', state, now: 1000 });
  assert.equal(oos.state, 'out_of_syllabus');
  assert.equal(oos.sources.length, 0);
  assert.match(oos.answer, /outside that scope/);
  const first = engine.ask({ question: 'Why is √2 irrational?', state, now: 1000 });
  const second = engine.ask({ question: 'Why is √2 irrational?', state, now: 1000 });
  assert.deepEqual({ ...first, generatedAt: null }, { ...second, generatedAt: null });
});

test('ITS learner model tracks mastery, prerequisite gating, SM-2 and mistake notebook', () => {
  const seed = getRealNumbersSeed();
  let state = emptyLearnerState('learner');
  assert.equal(conceptState(seed, state, 'number-family'), 'learning');
  assert.equal(conceptState(seed, state, 'hcf-division-algorithm'), 'locked');
  assert.equal(prerequisitesMet(seed, state, 'hcf-division-algorithm'), false);
  assert.equal(selectAdaptiveQuiz(seed, state, { count: 6 }).every((q) => q.conceptId === 'number-family'), true);

  const t0 = 1_700_000_000_000;
  state = recordAttempt(state, { conceptId: 'number-family', questionId: 'q-1', correct: true, now: t0 });
  const record = state.concepts['number-family'];
  assert.equal(record.attempts, 1);
  assert.equal(record.intervalDays, 1);
  assert.ok(record.nextRevisionAt);
  assert.ok(conceptMastery(record) > 0);
  for (let i = 0; i < 3; i += 1) state = recordAttempt(state, { conceptId: 'number-family', questionId: `q-ok-${i}`, correct: true, now: t0 + i * 1000 });
  assert.ok(conceptMastery(state.concepts['number-family']) >= 50);
  assert.equal(prerequisitesMet(seed, state, 'euclid-division-lemma'), true);
  assert.equal(conceptState(seed, state, 'euclid-division-lemma'), 'learning');

  state = recordAttempt(state, {
    conceptId: 'number-family',
    questionId: 'q-wrong',
    correct: false,
    question: 'Which is rational?',
    selected: 0,
    correctIndex: 2,
    explanation: '√9 = 3 is rational.',
    wrongExplanation: '√2 is irrational.',
    now: t0 + 5000,
  });
  const mistakes = mistakeNotebook(state);
  assert.equal(mistakes.length, 1);
  assert.equal(mistakes[0].questionId, 'q-wrong');
  assert.equal(mistakes[0].wrongExplanation, '√2 is irrational.');
  state = recordAttempt(state, { conceptId: 'number-family', questionId: 'q-wrong', correct: true, now: t0 + 6000 });
  assert.equal(mistakeNotebook(state).length, 0);
  assert.equal(mistakeNotebook(state, { includeResolved: true }).length, 1);

  const map = deriveMasteryMap(seed, state, t0 + 7000);
  assert.equal(map.concepts.length, seed.concepts.length);
  assert.ok(map.concepts.some((c) => c.state === 'locked'));
  const next = nextBestSkill(seed, state, t0 + 7000);
  assert.ok(next?.conceptId);
  assert.ok(next.reason.length > 5);

  const later = t0 + 200 * 86400000;
  const queue = revisionQueue(seed, state, { now: later });
  assert.ok(queue.due.length >= 1);
  assert.equal(queue.due[0].id, 'number-family');
});

test('ITS adaptive quiz, grading, flashcards and skill map reuse existing surfaces', async () => {
  const seed = getRealNumbersSeed();
  const state = emptyLearnerState('quiz-user');
  const picked = selectAdaptiveQuiz(seed, state, { count: 5, now: 1000 });
  assert.equal(picked.length, 5);
  assert.equal(picked.every((q) => q.correct !== undefined && q.correct !== null), true);
  const graded = gradeItsQuiz(seed, state, {
    questionIds: picked.map((q) => q.id),
    answers: { [picked[0].id]: picked[0].correct, [picked[1].id]: (picked[1].correct + 1) % picked[1].options.length },
    now: 2000,
  });
  assert.equal(graded.result.ok, true);
  assert.equal(graded.result.questionCount, 5);
  assert.equal(graded.result.review.length, 5);
  assert.equal(graded.state.concepts[picked[0].conceptId].correct >= 1, true);

  const quiz = await itsQuiz({ userId: 'svc-user', count: 4 });
  assert.equal(quiz.questions.length, 4);
  assert.equal(quiz.questions.every((q) => q.correctIndex === undefined), true);
  const submitted = await itsSubmitQuiz({ userId: 'svc-user', questionIds: quiz.questions.map((q) => q.id), answers: {} });
  assert.equal(submitted.review.length, 4);
  assert.equal(submitted.engine, 'its');

  const cards = buildItsFlashcards(seed, state, { now: 2000 });
  assert.ok(cards.length >= seed.concepts.length);
  assert.equal(cards.some((c) => c.mode === 'basic' && c.back), true);
  assert.equal(cards.some((c) => c.mode === 'cloze' && c.back), true);
  assert.ok(cards.every((c) => c.sourceId && c.conceptId));

  const skillMap = buildSkillMap(seed, state, 3000);
  assert.equal(skillMap.nodes.length, seed.concepts.length);
  assert.equal(skillMap.edges.length, seed.skillGraph.edges.length);
  assert.ok(skillMap.nodes.every((n) => typeof n.mastery === 'number' && n.state));
  const examples = itsExamples({ conceptId: 'hf-division-algorithm' });
  assert.equal(Array.isArray(examples.workedExamples), true);
  const hcfExamples = itsExamples({ conceptId: 'hcf-division-algorithm' });
  assert.ok(hcfExamples.count >= 1);
});

test('ITS 50-question golden evaluation is deterministic and reports accuracy plus fallback behavior', () => {
  const seed = getRealNumbersSeed();
  const engine = createItsEngine(seed);
  const cases = buildGoldenCases(seed);
  assert.equal(cases.length, 50);
  const report = runGoldenEval(seed, engine);
  assert.equal(report.total, 50);
  assert.equal(report.passed, 50);
  assert.equal(report.accuracy >= 0.9, true);
  assert.equal(report.fallbackCount, 0);
  assert.equal(report.outOfSyllabusCount, 0);
  assert.equal(report.fallbackProbesPassed, 2);
  assert.ok(report.cases.every((c) => c.response.sourceId || !c.expectedConceptId || c.group === 'next-step' || c.group === 'revision'));
  const live = itsEval();
  assert.equal(live.passed, 50);
});

test('ITS service endpoints return deterministic shapes', async () => {
  const ask = await itsAsk({ userId: 'svc', question: 'Explain Euclid division algorithm' });
  assert.equal(ask.intent, 'explain');
  assert.equal(ask.concept.id, 'hcf-division-algorithm');
  const state = await itsState({ userId: 'svc' });
  assert.equal(state.ok, true);
  assert.equal(state.mastery.concepts.length, 6);
  const revision = await itsRevision({ userId: 'svc' });
  assert.equal(revision.ok, true);
  assert.ok(Array.isArray(revision.mistakes));
  const cards = await itsFlashcards({ userId: 'svc' });
  assert.equal(cards.deterministic, true);
  assert.ok(cards.cards.length > 0);
  const map = await itsSkillMap({ userId: 'svc' });
  assert.equal(map.nodes.length, 6);
  assert.ok(map.nextSkill);
});

test('SPEC-32 UI and API wiring reuses existing surfaces with no new screen or route', () => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const server = read('server/index.js');
  for (const route of [
    "'/api/its/ask'", "'/api/its/attempt'", "'/api/its/quiz'", "'/api/its/quiz/submit'",
    "'/api/its/state'", "'/api/its/revision'", "'/api/its/examples'", "'/api/its/flashcards'",
    "'/api/its/skill-map'", "'/api/its/eval'",
  ]) {
    assert.ok(server.includes(route), `missing route ${route}`);
  }
  const api = read('web/src/api.ts');
  for (const method of ['itsAsk', 'itsQuiz', 'itsSubmitQuiz', 'itsAttempt', 'itsState', 'itsRevision', 'itsExamples', 'itsFlashcards', 'itsSkillMap']) {
    assert.ok(api.includes(`${method}:`), `missing api method ${method}`);
  }
  const tutor = read('web/src/screens/Tutor.tsx');
  assert.ok(tutor.includes('api.itsAsk'));
  assert.ok(tutor.includes('real-numbers'));
  assert.ok(tutor.includes('followUpActions'));
  const chapter = read('web/src/screens/Chapter.tsx');
  assert.ok(chapter.includes('ItsRevision') || chapter.includes('api.itsRevision'));
  assert.ok(chapter.includes('RealNumbers') || chapter.includes('api.itsExamples'));
  const practice = read('web/src/components/PracticeRunner.tsx');
  assert.ok(practice.includes('api.itsQuiz'));
  assert.ok(practice.includes('api.itsSubmitQuiz'));
  const helpers = read('web/src/components/learning-aids/ItsRealNumbers.tsx');
  assert.ok(helpers.includes('api.itsExamples') || helpers.includes('api.itsFlashcards') || helpers.includes('api.itsRevision'));
  const learningAids = read('web/src/screens/LearningAids.tsx');
  assert.ok(learningAids.includes('ItsRealNumbersFlashcards') || learningAids.includes('ItsRealNumbers'));
  const progress = read('web/src/screens/Progress.tsx');
  assert.ok(progress.includes('ItsSkillMap') || progress.includes('api.itsSkillMap'));
  const app = read('web/src/App.tsx');
  assert.equal((app.match(/path="\/its/g) || []).length, 0, 'ITS must not add a new route');
});
