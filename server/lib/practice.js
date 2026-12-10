import crypto from 'node:crypto';
import { getChapter, getQuestions, subjects } from './data.js';
import { sessionSet, sessionGet, sessionDel, sessionExists, isRedisReady } from './session-store.js';

const TTL_SECONDS = 3 * 60 * 60; // 3 hours

const shuffle = (list) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const publicQuestion = (q) => ({
  id: q.id,
  type: q.type,
  ...(q.type === 'mcq' ? { questionType: q.questionType || 'mcq' } : {}),
  question: q.question,
  options: q.options,
  marks: q.marks,
  difficulty: q.difficulty,
  chapterId: q.chapterId,
  chapterName: q.chapterName,
  subjectId: q.subjectId,
  source: q.source,
});

// Official CBSE Class X 2026-27 blueprints (80 theory marks per subject).
// Generation fills exact pools first; any deviation (bank shortfall) is
// recorded in paper.blueprintShortfalls, never silently invented.
export const EXAM_BLUEPRINTS = {
  mathematics: [
    { id: 'A', kind: 'objective', mcq: 18, ar: 2, title: 'Section A · Objective (MCQ + Assertion-Reason)', instruction: 'All questions are compulsory. Choose the single best option.' },
    { id: 'B', kind: 'subjective', marks: 2, count: 5, title: 'Section B · Very Short Answer', instruction: 'Answer briefly with the governing formula and every key substitution.' },
    { id: 'C', kind: 'subjective', marks: 3, count: 6, title: 'Section C · Short Answer', instruction: 'Write step-by-step working; marks are awarded per step.' },
    { id: 'D', kind: 'subjective', marks: 5, count: 4, title: 'Section D · Long Answer', instruction: 'Write a complete step-by-step answer with reasoning.' },
    { id: 'E', kind: 'case', marks: 4, count: 3, title: 'Section E · Case-Based Questions', instruction: 'Read the case and answer the linked questions.' },
  ],
  science: [
    { id: 'A', kind: 'objective', mcq: 16, ar: 4, title: 'Section A · Objective (MCQ + Assertion-Reason)', instruction: 'All questions are compulsory. Choose the single best option.' },
    { id: 'B', kind: 'subjective', marks: 2, count: 6, title: 'Section B · Very Short Answer', instruction: 'Answer briefly with the governing formula and every key substitution.' },
    { id: 'C', kind: 'subjective', marks: 3, count: 7, title: 'Section C · Short Answer', instruction: 'Write step-by-step working; marks are awarded per step.' },
    { id: 'D', kind: 'subjective', marks: 5, count: 3, title: 'Section D · Long Answer', instruction: 'Write a complete step-by-step answer with reasoning.' },
    { id: 'E', kind: 'case', marks: 4, count: 3, title: 'Section E · Case-Based Questions', instruction: 'Read the case and answer the linked questions.' },
  ],
  'social-science': [
    { id: 'A', kind: 'objective', mcq: 20, ar: 0, title: 'Section A · Objective', instruction: 'All questions are compulsory. Choose the single best option.' },
    { id: 'B', kind: 'subjective', marks: 2, count: 4, title: 'Section B · Very Short Answer', instruction: 'Answer in about 40 words.' },
    { id: 'C', kind: 'subjective', marks: 3, count: 5, title: 'Section C · Short Answer', instruction: 'Answer in about 60 words with points.' },
    { id: 'D', kind: 'subjective', marks: 5, count: 4, title: 'Section D · Long Answer', instruction: 'Answer in about 120 words with structured points.' },
    { id: 'E', kind: 'case', marks: 4, count: 3, title: 'Section E · Source-Based Questions', instruction: 'Read the source and answer the linked questions in about 100 words.' },
    { id: 'F', kind: 'map', history: 2, geography: 3, title: 'Section F · Map Work', instruction: 'Identify and label the locations asked for.' },
  ],
  english: [
    { id: 'A', kind: 'reading', targetMarks: 20, title: 'Section A · Reading Skills', instruction: 'Read the passages and answer the linked questions.' },
    { id: 'B', kind: 'writingGrammar', targetMarks: 20, title: 'Section B · Writing Skills and Grammar', instruction: 'Write in the correct format; grammar items carry one mark each.' },
    { id: 'C', kind: 'literature', targetMarks: 40, title: 'Section C · Literature', instruction: 'Answer from First Flight and Footprints without Feet with textual evidence.' },
  ],
};

const ENGLISH_READING_CHAPTERS = ['reading-comprehension-factual-literary-discursive', 'case-based-passages'];
const ENGLISH_WRITING_CHAPTERS = ['formal-letter', 'analytical-paragraph', 'creative-writing'];
const ENGLISH_GRAMMAR_CHAPTERS = ['tenses', 'modals', 'subject-verb-concord', 'reported-speech', 'clauses', 'determiners', 'prepositions'];
const ENGLISH_LITERATURE_CHAPTERS = ['first-flight-prose', 'first-flight-poetry', 'footprints-without-feet-supplementary'];

function sessionKey(id) {
  return `classx:sess:${id}`;
}

function persistSession(session) {
  if (isRedisReady()) {
    sessionSet(session.id, session, TTL_SECONDS).catch(() => {});
  } else {
    // in-memory fallback (single-instance dev)
    global.__practiceSessions ||= new Map();
    global.__practiceSessions.set(session.id, session);
  }
}

export function startPractice({ subjectId = 'mathematics', chapterId, count = 12, difficulty }) {
  let pool = getQuestions({ subjectId, chapterId, type: 'mcq', difficulty: difficulty || undefined });
  if (pool.length < count && difficulty) pool = getQuestions({ subjectId, chapterId, type: 'mcq' });
  const picked = shuffle(pool).slice(0, Math.max(1, Math.min(Number(count) || 12, 40)));
  if (!picked.length) return { ok: false, error: 'No practice questions are available for this chapter yet.' };
  const session = {
    id: crypto.randomUUID(),
    kind: 'practice',
    createdAt: Date.now(),
    questions: picked,
    subjectId,
    chapterId: chapterId || null,
    durationMin: Math.max(5, Math.ceil(picked.length * 1.2)),
  };
  persistSession(session);
  return {
    ok: true,
    sessionId: session.id,
    durationMin: session.durationMin,
    questions: picked.map(publicQuestion),
    meta: { count: picked.length, subjectId, chapterId: chapterId || null, totalMarks: picked.reduce((sum, q) => sum + q.marks, 0) },
  };
}

function buildBlueprintSections(subjectId, pool, shortfalls) {
  const specs = EXAM_BLUEPRINTS[subjectId] || EXAM_BLUEPRINTS.mathematics;
  const used = new Set();
  const take = (candidates, n) => {
    const picked = shuffle(candidates.filter((q) => !used.has(q.id))).slice(0, n);
    picked.forEach((q) => used.add(q.id));
    return picked;
  };
  const mcqPool = pool.filter((q) => q.type === 'mcq');
  const subjectivePool = pool.filter((q) => q.type === 'subjective');
  const byChapterIds = (ids) => new Set(ids);
  const subject = subjects.find((s) => s.id === subjectId);
  const chaptersOfUnit = (fragment) => new Set((subject?.chapters || []).filter((c) => String(c.unitName || '').includes(fragment)).map((c) => c.id));

  const fillSubjective = (spec) => {
    let picked = take(subjectivePool.filter((q) => q.marks === spec.marks), spec.count);
    if (picked.length < spec.count) {
      const order = [spec.marks - 1, spec.marks + 1, spec.marks - 2, spec.marks + 2, 3, 5, 1].filter((m, i, a) => m >= 1 && a.indexOf(m) === i);
      for (const m of order) {
        if (picked.length >= spec.count) break;
        picked = [...picked, ...take(subjectivePool.filter((q) => q.marks === m), spec.count - picked.length)];
      }
      shortfalls.push(`${spec.id}: ${spec.count - Math.min(spec.count, picked.length)} of ${spec.count} questions could not be filled at ${spec.marks} marks from the bank`);
    }
    return picked;
  };

  return specs.map((spec) => {
    let questions = [];
    if (spec.kind === 'objective') {
      const arPool = mcqPool.filter((q) => q.questionType === 'assertion-reason');
      const plainPool = mcqPool.filter((q) => q.questionType !== 'assertion-reason');
      const arPicked = take(arPool, spec.ar || 0);
      if (arPicked.length < (spec.ar || 0)) shortfalls.push(`${spec.id}: only ${arPicked.length} of ${spec.ar} assertion-reason items in bank`);
      const plainPicked = take(plainPool, spec.mcq + Math.max(0, (spec.ar || 0) - arPicked.length));
      questions = [...plainPicked, ...arPicked];
    } else if (spec.kind === 'subjective' || spec.kind === 'case') {
      questions = fillSubjective(spec);
    } else if (spec.kind === 'map') {
      const histIds = chaptersOfUnit('Contemporary World');
      const geoIds = chaptersOfUnit('Contemporary India');
      const hist = take(mcqPool.filter((q) => histIds.has(q.chapterId)), spec.history);
      const geo = take(mcqPool.filter((q) => geoIds.has(q.chapterId)), spec.geography);
      if (hist.length < spec.history || geo.length < spec.geography) shortfalls.push(`${spec.id}: map items short (history ${hist.length}/${spec.history}, geography ${geo.length}/${spec.geography})`);
      questions = [...hist, ...geo];
    } else if (spec.kind === 'reading') {
      const readingIds = byChapterIds(ENGLISH_READING_CHAPTERS);
      questions = take(mcqPool.filter((q) => readingIds.has(q.chapterId)), spec.targetMarks);
      if (questions.length < spec.targetMarks) questions = [...questions, ...take(mcqPool, spec.targetMarks - questions.length)];
      if (questions.length < spec.targetMarks) shortfalls.push(`${spec.id}: reading objective pool short (${questions.length}/${spec.targetMarks})`);
    } else if (spec.kind === 'writingGrammar') {
      const writingIds = byChapterIds(ENGLISH_WRITING_CHAPTERS);
      const grammarIds = byChapterIds(ENGLISH_GRAMMAR_CHAPTERS);
      const writing = take(subjectivePool.filter((q) => writingIds.has(q.chapterId) && q.marks >= 3), 4);
      let marks = writing.reduce((s, q) => s + q.marks, 0);
      const grammar = take(mcqPool.filter((q) => grammarIds.has(q.chapterId)), Math.max(0, spec.targetMarks - marks));
      marks += grammar.reduce((s, q) => s + q.marks, 0);
      if (marks < spec.targetMarks) {
        const extra = take([...mcqPool, ...subjectivePool], spec.targetMarks - marks);
        questions = [...writing, ...grammar, ...extra];
      } else {
        questions = [...writing, ...grammar];
      }
      if (questions.reduce((s, q) => s + q.marks, 0) < spec.targetMarks) shortfalls.push(`${spec.id}: writing/grammar pool short`);
    } else if (spec.kind === 'literature') {
      const litIds = byChapterIds(ENGLISH_LITERATURE_CHAPTERS);
      const litSubjective = shuffle(subjectivePool.filter((q) => litIds.has(q.chapterId) && !used.has(q.id)));
      for (const q of litSubjective) {
        if (questions.reduce((s, x) => s + x.marks, 0) >= spec.targetMarks - 4) break;
        questions.push(q);
        used.add(q.id);
      }
      let marks = questions.reduce((s, q) => s + q.marks, 0);
      if (marks < spec.targetMarks) {
        const litMcq = take(mcqPool.filter((q) => litIds.has(q.chapterId)), spec.targetMarks - marks);
        questions = [...questions, ...litMcq];
        marks = questions.reduce((s, q) => s + q.marks, 0);
      }
      if (marks < spec.targetMarks) {
        const rest = take(mcqPool, spec.targetMarks - marks);
        questions = [...questions, ...rest];
      }
      if (questions.reduce((s, q) => s + q.marks, 0) < spec.targetMarks) shortfalls.push(`${spec.id}: literature pool short`);
    }
    return {
      id: spec.id,
      title: spec.title,
      instruction: spec.instruction,
      targetMarks: spec.targetMarks ?? null,
      questions,
    };
  }).filter((section) => section.questions.length);
}

export function startExam({ subjectId = 'mathematics', chapterIds, counts } = {}) {
  const chapterFilter = new Set(chapterIds && chapterIds.length ? chapterIds : []);
  let pool = getQuestions({ subjectId });
  if (chapterFilter.size) pool = pool.filter((q) => chapterFilter.has(q.chapterId));
  const useBlueprint = !counts;
  const blueprintShortfalls = [];
  let sections;
  if (useBlueprint) {
    sections = buildBlueprintSections(subjectId, pool, blueprintShortfalls);
  } else {
    const legacy = {
      mcq: counts.mcq ?? 20,
      short: counts.short ?? 10,
      long: counts.long ?? 6,
    };
    const mcq = shuffle(pool.filter((q) => q.type === 'mcq')).slice(0, legacy.mcq);
    const subjective = shuffle(pool.filter((q) => q.type === 'subjective'));
    const short = subjective.filter((q) => q.marks <= 3).slice(0, legacy.short);
    const long = subjective.filter((q) => q.marks > 3).slice(0, legacy.long);
    const fallbackLong = subjective.filter((q) => !short.includes(q) && !long.includes(q)).slice(0, Math.max(0, legacy.long - long.length));
    sections = [
      { id: 'A', title: 'Section A · Objective', instruction: 'All questions are compulsory. Choose the single best option.', questions: mcq },
      { id: 'B', title: 'Section B · Short answer', instruction: 'Show the governing formula and every key substitution.', questions: [...short, ...fallbackLong] },
      { id: 'C', title: 'Section C · Long answer', instruction: 'Write step-by-step. Marks are awarded for reasoning, not only the final answer.', questions: long },
    ].filter((section) => section.questions.length);
  }
  if (!sections.length) return { ok: false, error: 'No question bank available for that selection yet.' };
  const totalMarks = sections.reduce((sum, section) => sum + section.questions.reduce((s, q) => s + q.marks, 0), 0);
  const subject = subjects.find((s) => s.id === subjectId);
  const session = {
    id: crypto.randomUUID(),
    kind: 'exam',
    createdAt: Date.now(),
    subjectId,
    chapterIds: [...chapterFilter],
    sections,
    durationMin: Math.max(30, Math.round(totalMarks * 1.2)),
    totalMarks,
    subjectName: subject?.name || subjectId,
  };
  if (isRedisReady()) {
    sessionSet(session.id, session, TTL_SECONDS).catch(() => {});
  } else {
    global.__practiceSessions ||= new Map();
    global.__practiceSessions.set(session.id, session);
  }
  return {
    ok: true,
    paperId: session.id,
    subjectId,
    subjectName: session.subjectName,
    totalMarks,
    durationMin: session.durationMin,
    sectionCount: sections.length,
    ...(useBlueprint ? { blueprint: 'CBSE 2026-27', blueprintShortfalls: blueprintShortfalls } : {}),
    sections: sections.map((s) => ({ id: s.id, title: s.title, instruction: s.instruction, marks: s.questions.reduce((sum, q) => sum + q.marks, 0), questions: s.questions.map(publicQuestion) })),
    instructions: [
      '15 minutes reading time before the exam.',
      'Section A has objective questions with no negative marking.',
      'Section B and C require step-by-step working.',
      'Use the answer key only after submitting your responses.',
    ],
  };
}

async function getSessionFromStore(sessionId) {
  if (isRedisReady()) {
    return await sessionGet(sessionId);
  }
  return global.__practiceSessions?.get(sessionId) || null;
}

async function delSessionFromStore(sessionId) {
  if (isRedisReady()) {
    await sessionDel(sessionId);
  } else {
    global.__practiceSessions?.delete(sessionId);
  }
}

export async function submitSession({ sessionId, answers = {}, subjectiveMarks = {} }) {
  const session = await getSessionFromStore(sessionId);
  if (!session) return { ok: false, error: 'Session expired. Start a new test.' };
  const flat = session.kind === 'practice' ? session.questions : session.sections.flatMap((s) => s.questions);
  let score = 0;
  let total = 0;
  let attempted = 0;
  let correct = 0;
  let mcqAttempted = 0;
  const review = flat.map((q) => {
    total += q.marks;
    if (q.type === 'mcq') {
      const selected = answers[q.id];
      const isAttempted = selected !== undefined && selected !== null && selected !== '';
      if (isAttempted) {
        attempted += 1;
        mcqAttempted += 1;
      }
      const isCorrect = Number(selected) === q.correct;
      if (isCorrect) {
        correct += 1;
        score += q.marks;
      }
      return {
        id: q.id,
        type: q.type,
        question: q.question,
        options: q.options,
        selected: isAttempted ? Number(selected) : null,
        correctIndex: q.correct,
        correct: isCorrect,
        marks: q.marks,
        explanation: q.explanation,
        chapterName: q.chapterName,
      };
    }
    const self = subjectiveMarks[q.id];
    const awarded = self === undefined || self === null ? 0 : Math.max(0, Math.min(Number(self) || 0, q.marks));
    score += awarded;
    if (self !== undefined && self !== null) attempted += 1;
    return {
      id: q.id,
      type: q.type,
      question: q.question,
      marks: q.marks,
      awarded,
      steps: q.steps,
      answer: q.answer,
      hints: q.hints,
      chapterName: q.chapterName,
      source: q.source,
    };
  });
  await delSessionFromStore(sessionId);
  return {
    ok: true,
    sessionId,
    kind: session.kind,
    score,
    total,
    percentage: total ? Math.round((score / total) * 1000) / 10 : 0,
    attempted,
    questionCount: flat.length,
    accuracy: mcqAttempted ? Math.round((correct / mcqAttempted) * 1000) / 10 : 0,
    review,
  };
}

export async function getExamKey(paperId) {
  const session = await getSessionFromStore(paperId);
  if (!session || session.kind !== 'exam') return { ok: false, error: 'Paper expired. Generate a new mock test.' };
  return {
    ok: true,
    paperId,
    subjective: session.sections
      .flatMap((section) => section.questions.map((question) => ({ section: section.title, ...question })))
      .filter((question) => question.type !== 'mcq')
      .map((question) => ({
        id: question.id,
        section: question.section,
        question: question.question,
        marks: question.marks,
        steps: question.steps,
        answer: question.answer,
        hints: question.hints,
        source: question.source,
      })),
  };
}

export async function getSession(sessionId) {
  return await getSessionFromStore(sessionId);
}
