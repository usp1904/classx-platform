import { getChapter, getLesson, subjects } from '../data.js';
import { composeAidAnswer } from './aid-compose.js';

const SOURCE_MARKER = 'GOLDEN_RAW_SOURCE_MARKER_7F3C';
const PERSONAS = ['student', 'teacher', 'parent'];
const PERSONA_RULES = {
  student: {
    minWords: 120,
    headings: [/##\s+Big idea/i, /##\s+Why it works/i, /##\s+Check yourself/i],
  },
  teacher: {
    minWords: 120,
    headings: [/##\s+Teaching objective/i, /##\s+Board-ready explanation/i, /##\s+Classroom check/i],
  },
  parent: {
    minWords: 90,
    headings: [/##\s+What your child is learning/i, /##\s+How to help at home/i, /##\s+What to ask/i],
  },
};

export const OUTCOME_DRIFT_FLOORS = {
  passRate: 0.95,
  groundedRate: 0.95,
  noCopyRate: 0.95,
  evidenceRate: 0.95,
  diversityRate: 0.95,
  additionalNotesRate: 0.95,
};

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const words = (value) => clean(value).split(/\s+/).filter(Boolean);
const round = (value) => Math.round(value * 10000) / 10000;

function keyTokens(value) {
  return [...new Set(clean(value).toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 4))];
}

function firstConcept(lesson) {
  const concept = (lesson?.concepts || []).find((item) => clean(item?.name || item?.title));
  return clean(concept?.name || concept?.title) || '';
}

function rawSourceFor(chapter, conceptName) {
  return `Raw textbook paragraph for ${chapter.name} about ${conceptName || 'the chapter topic'}. ${SOURCE_MARKER}`;
}

function chapterEntries() {
  const entries = [];
  for (const subject of subjects) {
    for (const chapterSummary of subject.chapters) {
      const chapter = getChapter(subject.id, chapterSummary.id) || chapterSummary;
      const lesson = getLesson(subject.id, chapterSummary.id);
      const conceptName = firstConcept(lesson) || clean(chapter.name);
      entries.push({ subject, chapter, lesson, conceptName });
    }
  }
  return entries;
}

function evaluateCase({ subject, chapter, lesson, conceptName, persona }) {
  const rawSource = rawSourceFor(chapter, conceptName);
  const question = `Explain ${conceptName} in ${chapter.name} with a worked example.`;
  const result = composeAidAnswer({
    question,
    subjectId: subject.id,
    chapterId: chapter.id,
    chapter,
    lesson,
    aidId: 'tutormode',
    aidLabel: 'Tutor Mode',
    persona,
    okfTopics: chapter.topics || [],
    chunks: [{
      id: `golden:${subject.id}:${chapter.id}`,
      type: 'textbook',
      title: `${chapter.name} source`,
      text: rawSource,
      chapterName: chapter.name,
      subjectName: chapter.subjectName || subject.name,
      page: 1,
    }],
  });

  const answer = clean(result.answer);
  const rule = PERSONA_RULES[persona];
  const answerWords = words(answer).length;
  const headingsOk = rule.headings.every((pattern) => pattern.test(answer));
  const grounded = keyTokens(`${conceptName} ${chapter.name}`).some((token) => answer.toLowerCase().includes(token));
  const noCopy = !answer.includes(SOURCE_MARKER) && answer !== clean(rawSource);
  const evidence = Array.isArray(result.evidence) ? result.evidence : [];
  const evidenceOk = evidence.some((item) => clean(item?.text).includes(SOURCE_MARKER));
  const trace = result.agentTrace || {};
  const traceOk = [trace.observe, trace.think, trace.act].every((part) => Array.isArray(part) && part.length > 0);
  const additionalNotes = clean(result.additionalNotes);
  const additionalNotesOk = Boolean(additionalNotes)
    && /##\s+Additional notes/i.test(result.answer)
    && /why it is required/i.test(additionalNotes)
    && /how it helps/i.test(additionalNotes)
    && /beyond-the-textbook/i.test(additionalNotes)
    && /\+\d\/\+\d/.test(additionalNotes)
    && /foundation link/i.test(additionalNotes);
  const textOk = answerWords >= rule.minWords && !answer.includes('[object Object]') && !/\bNaN\b/.test(answer);
  const passed = textOk && headingsOk && grounded && noCopy && evidenceOk && traceOk && additionalNotesOk;

  return {
    subjectId: subject.id,
    chapterId: chapter.id,
    persona,
    answer,
    answerWords,
    textOk,
    headingsOk,
    grounded,
    noCopy,
    evidenceOk,
    traceOk,
    additionalNotesOk,
    passed,
  };
}

export function runOutcomeGoldenSet() {
  const entries = chapterEntries();
  const cases = [];
  const answersByChapter = new Map();

  for (const entry of entries) {
    const chapterKey = `${entry.subject.id}/${entry.chapter.id}`;
    answersByChapter.set(chapterKey, {});
    for (const persona of PERSONAS) {
      const result = evaluateCase({ ...entry, persona });
      answersByChapter.get(chapterKey)[persona] = result.answer;
      cases.push(result);
    }
  }

  const diverseChapters = [...answersByChapter.values()].filter((answers) => new Set(PERSONAS.map((persona) => answers[persona])).size === PERSONAS.length);
  const diversityRate = answersByChapter.size ? round(diverseChapters.length / answersByChapter.size) : 1;

  const byPersona = {};
  for (const persona of PERSONAS) {
    const personaCases = cases.filter((entry) => entry.persona === persona);
    const passed = personaCases.filter((entry) => entry.passed).length;
    byPersona[persona] = {
      total: personaCases.length,
      passed,
      passRate: personaCases.length ? round(passed / personaCases.length) : 1,
    };
  }

  const bySubject = {};
  for (const subject of subjects) {
    const subjectCases = cases.filter((entry) => entry.subjectId === subject.id);
    const passed = subjectCases.filter((entry) => entry.passed).length;
    bySubject[subject.id] = {
      total: subjectCases.length,
      passed,
      passRate: subjectCases.length ? round(passed / subjectCases.length) : 1,
    };
  }

  const passed = cases.filter((entry) => entry.passed).length;
  const passRate = cases.length ? round(passed / cases.length) : 1;
  const groundedRate = cases.length ? round(cases.filter((entry) => entry.grounded).length / cases.length) : 1;
  const noCopyRate = cases.length ? round(cases.filter((entry) => entry.noCopy).length / cases.length) : 1;
  const evidenceRate = cases.length ? round(cases.filter((entry) => entry.evidenceOk).length / cases.length) : 1;
  const traceRate = cases.length ? round(cases.filter((entry) => entry.traceOk).length / cases.length) : 1;
  const additionalNotesRate = cases.length ? round(cases.filter((entry) => entry.additionalNotesOk).length / cases.length) : 1;

  const breached = [];
  if (passRate < OUTCOME_DRIFT_FLOORS.passRate) breached.push('passRate');
  if (groundedRate < OUTCOME_DRIFT_FLOORS.groundedRate) breached.push('groundedRate');
  if (noCopyRate < OUTCOME_DRIFT_FLOORS.noCopyRate) breached.push('noCopyRate');
  if (evidenceRate < OUTCOME_DRIFT_FLOORS.evidenceRate) breached.push('evidenceRate');
  if (diversityRate < OUTCOME_DRIFT_FLOORS.diversityRate) breached.push('diversityRate');
  if (additionalNotesRate < OUTCOME_DRIFT_FLOORS.additionalNotesRate) breached.push('additionalNotesRate');

  return {
    ok: passed === cases.length && breached.length === 0,
    generatedAt: new Date().toISOString(),
    total: cases.length,
    passed,
    failed: cases.length - passed,
    passRate,
    groundedRate,
    noCopyRate,
    evidenceRate,
    traceRate,
    additionalNotesRate,
    diversityRate,
    drift: { floors: { ...OUTCOME_DRIFT_FLOORS }, breached },
    byPersona,
    bySubject,
    cases: cases.map(({ answer, ...rest }) => rest),
  };
}

let cachedResult = null;
let inFlight = null;

export function getOutcomeEval({ refresh = false } = {}) {
  if (refresh) {
    cachedResult = null;
    inFlight = null;
  }
  if (cachedResult) return Promise.resolve(cachedResult);
  if (!inFlight) {
    inFlight = Promise.resolve()
      .then(() => runOutcomeGoldenSet())
      .then((result) => {
        cachedResult = result;
        inFlight = null;
        return result;
      })
      .catch((error) => {
        inFlight = null;
        throw error;
      });
  }
  return inFlight;
}

export function outcomeEvalSnapshot() {
  return cachedResult || { status: 'not-run', endpoint: '/api/eval/outcome' };
}
