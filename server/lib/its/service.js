// Service facade for the deterministic Real Numbers ITS.
import { createHash } from 'node:crypto';
import { getLesson, getQuestions } from '../data.js';
import { buildRealNumbersSeed, getRealNumbersSeed, setRealNumbersSeedLoader } from './seed.js';
import { createHybridTutorCache, createTutorCache } from '../response-guard.js';
import { getRedis, isRedisReady } from '../session-store.js';
import { getItsEngine } from './tutor.js';
import { runGoldenEval } from './eval.js';
import { getItsLearnerState, saveItsLearnerState } from './store.js';
import {
  buildItsFlashcards,
  buildSkillMap,
  deriveMasteryMap,
  emptyLearnerState,
  gradeItsQuiz,
  mistakeNotebook,
  nextBestSkill,
  publicQuizQuestion,
  recordAttempt,
  revisionQueue,
  selectAdaptiveQuiz,
} from './mastery.js';

setRealNumbersSeedLoader(() => {
  const lesson = getLesson('mathematics', 'real-numbers');
  const questions = getQuestions({ subjectId: 'mathematics', chapterId: 'real-numbers' });
  return buildRealNumbersSeed(lesson, questions);
});

const ITS_CACHE_TTL_MS = 5 * 60 * 1000;
let itsCacheHits = 0;
let itsCacheMisses = 0;

function createItsCache() {
  return createHybridTutorCache({
    memory: createTutorCache({ ttlMs: ITS_CACHE_TTL_MS, maxEntries: 200 }),
    getClient: () => getRedis(),
    isReady: () => isRedisReady(),
    ttlMs: ITS_CACHE_TTL_MS,
    prefix: 'classx:itscache:',
  });
}

let itsCache = createItsCache();

function itsCacheKey({ userId, question, history, conceptId, questionId, selected, hintLevel, state }) {
  const payload = JSON.stringify([
    String(userId || 'guest'),
    String(question || '').trim().toLowerCase().replace(/\s+/g, ' '),
    Array.isArray(history) ? history.slice(-12) : [],
    conceptId || '',
    questionId || '',
    Number.isInteger(selected) ? selected : null,
    Number(hintLevel) || 1,
    state?.updatedAt || 0,
  ]);
  return createHash('sha256').update(payload).digest('hex');
}

export function itsCacheSnapshot() {
  return { ...itsCache.snapshot(), hits: itsCacheHits, misses: itsCacheMisses, ttlMs: ITS_CACHE_TTL_MS };
}

export function resetItsCache() {
  itsCache = createItsCache();
  itsCacheHits = 0;
  itsCacheMisses = 0;
}

export function getItsSeed() {
  return getRealNumbersSeed();
}

export function itsEngine() {
  const seed = getRealNumbersSeed();
  return { seed, engine: getItsEngine(seed) };
}

export async function itsAsk({
  userId = 'guest',
  question = '',
  history = [],
  conceptId = null,
  questionId = null,
  selected = null,
  hintLevel = 1,
  now = Date.now(),
} = {}) {
  const startedAt = performance.now();
  const { engine } = itsEngine();
  const state = await getItsLearnerState(userId);
  const cacheKey = itsCacheKey({ userId, question, history, conceptId, questionId, selected, hintLevel, state });
  const cached = await itsCache.get(cacheKey);
  if (cached) {
    itsCacheHits += 1;
    return {
      ...cached,
      cache: { hit: true, backend: itsCache.snapshot().backend },
      retrieval: { ...(cached.retrieval || {}), latencyMs: Math.max(0, Math.round(performance.now() - startedAt)) },
    };
  }
  itsCacheMisses += 1;
  const response = engine.ask({ question, history, conceptId, questionId, selected, hintLevel, state, userId, now });
  await itsCache.set(cacheKey, response, now);
  const elapsed = Math.max(0, Math.round(performance.now() - startedAt));
  return {
    ...response,
    cache: { hit: false, backend: itsCache.snapshot().backend },
    retrieval: { ...(response.retrieval || {}), latencyMs: elapsed },
  };
}

export async function itsAttempt({
  userId = 'guest',
  conceptId,
  questionId = null,
  correct = false,
  hintUsed = false,
  misconception = '',
  question = '',
  selected = null,
  correctIndex = null,
  explanation = '',
  wrongExplanation = '',
  now = Date.now(),
} = {}) {
  const { seed } = itsEngine();
  const current = await getItsLearnerState(userId);
  const next = recordAttempt(current, {
    conceptId,
    questionId,
    correct,
    hintUsed,
    misconception,
    question,
    selected,
    correctIndex,
    explanation,
    wrongExplanation,
    now,
  });
  const saved = await saveItsLearnerState(userId, next);
  const map = deriveMasteryMap(seed, saved, now);
  return {
    ok: true,
    deterministic: true,
    concept: map.concepts.find((item) => item.id === conceptId) || null,
    nextSkill: nextBestSkill(seed, saved, now),
    averageMastery: map.average,
  };
}

export async function itsQuiz({ userId = 'guest', count = 5, now = Date.now() } = {}) {
  const { seed } = itsEngine();
  const state = await getItsLearnerState(userId);
  const picked = selectAdaptiveQuiz(seed, state, { count, now });
  return {
    ok: true,
    deterministic: true,
    sessionId: `its-quiz-${now}`,
    durationMin: Math.max(5, picked.length * 2),
    questions: picked.map((question) => publicQuizQuestion(seed, question)),
    meta: {
      count: picked.length,
      subjectId: seed.subjectId,
      chapterId: seed.chapterId,
      totalMarks: picked.reduce((sum, q) => sum + (q.marks || 1), 0),
      adaptive: true,
      engine: 'its',
      nextSkill: nextBestSkill(seed, state, now),
    },
  };
}

export async function itsSubmitQuiz({ userId = 'guest', answers = {}, questionIds = [], now = Date.now() } = {}) {
  const { seed } = itsEngine();
  const current = await getItsLearnerState(userId);
  const { result, state } = gradeItsQuiz(seed, current, { answers, questionIds, userId, now });
  await saveItsLearnerState(userId, state);
  const map = deriveMasteryMap(seed, state, now);
  return {
    ...result,
    mastery: map,
    nextSkill: nextBestSkill(seed, state, now),
    deterministic: true,
    engine: 'its',
  };
}

export async function itsState({ userId = 'guest', now = Date.now() } = {}) {
  const { seed } = itsEngine();
  const state = await getItsLearnerState(userId);
  const map = deriveMasteryMap(seed, state, now);
  return {
    ok: true,
    deterministic: true,
    userId,
    mastery: map,
    nextSkill: nextBestSkill(seed, state, now),
    revision: revisionQueue(seed, state, { now }),
    mistakes: mistakeNotebook(state),
    updatedAt: state.updatedAt,
  };
}

export async function itsRevision({ userId = 'guest', now = Date.now() } = {}) {
  const { seed } = itsEngine();
  const state = await getItsLearnerState(userId);
  return {
    ok: true,
    deterministic: true,
    queue: revisionQueue(seed, state, { now }),
    mistakes: mistakeNotebook(state),
    mastery: deriveMasteryMap(seed, state, now),
    nextSkill: nextBestSkill(seed, state, now),
  };
}

export function itsExamples({ conceptId = '', query = '' } = {}) {
  const { seed } = itsEngine();
  const filterConcept = conceptId || null;
  const q = String(query || '').toLowerCase();
  const match = (item) => {
    if (filterConcept && item.conceptId !== filterConcept) return false;
    if (!q) return true;
    return `${item.topic || item.groupTitle || ''} ${item.problem || item.question || ''} ${item.text || ''}`.toLowerCase().includes(q);
  };
  const workedExamples = seed.workedExamples.filter(match);
  const exercises = seed.exercises.filter(match);
  return {
    ok: true,
    deterministic: true,
    conceptId: filterConcept,
    workedExamples,
    exercises,
    count: workedExamples.length + exercises.length,
  };
}

export async function itsFlashcards({ userId = 'guest', now = Date.now() } = {}) {
  const { seed } = itsEngine();
  const state = await getItsLearnerState(userId);
  return {
    ok: true,
    deterministic: true,
    cards: buildItsFlashcards(seed, state, { now }),
    srs: revisionQueue(seed, state, { now }),
  };
}

export async function itsSkillMap({ userId = 'guest', now = Date.now() } = {}) {
  const { seed } = itsEngine();
  const state = await getItsLearnerState(userId);
  return {
    ok: true,
    deterministic: true,
    ...buildSkillMap(seed, state, now),
    nextSkill: nextBestSkill(seed, state, now),
  };
}

export function itsEval() {
  const { seed, engine } = itsEngine();
  return runGoldenEval(seed, engine);
}

export const __test = { emptyLearnerState };
