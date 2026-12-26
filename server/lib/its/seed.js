// Deterministic ITS seed for Class X Mathematics -> Real Numbers.
// Every fact is extracted from the authored lesson and question bank only.

import { cleanText, foldText, slugify, tokenize, tokenSet, overlapCount } from './text.js';

export const ITS_SUBJECT_ID = 'mathematics';
export const ITS_CHAPTER_ID = 'real-numbers';

const CONCEPT_IDS = [
  'number-family',
  'euclid-division-lemma',
  'hcf-division-algorithm',
  'fundamental-theorem-arithmetic',
  'decimal-expansions',
  'irrational-proofs',
];

const CONCEPT_SKILLS = {
  'number-family': { skills: ['classify-numbers', 'identify-number-sets'], prerequisites: [] },
  'euclid-division-lemma': { skills: ['state-division-lemma'], prerequisites: ['number-family'] },
  'hcf-division-algorithm': { skills: ['find-hcf-euclid'], prerequisites: ['euclid-division-lemma'] },
  'fundamental-theorem-arithmetic': { skills: ['prime-factorise', 'find-lcm-hcf'], prerequisites: ['number-family'] },
  'decimal-expansions': { skills: ['classify-decimal-expansion'], prerequisites: ['fundamental-theorem-arithmetic'] },
  'irrational-proofs': { skills: ['prove-irrational'], prerequisites: ['decimal-expansions', 'fundamental-theorem-arithmetic'] },
};

const CONCEPT_KEYWORDS = {
  'number-family': ['natural', 'whole', 'integer', 'rational', 'irrational', 'number family', 'real number', 'classification'],
  'euclid-division-lemma': ['euclid', 'lemma', 'division lemma', 'a = bq + r', 'bq', 'remainder', 'positive integers'],
  'hcf-division-algorithm': ['hcf', 'gcd', 'highest common factor', 'division algorithm', 'euclid algorithm', 'euclid division algorithm'],
  'fundamental-theorem-arithmetic': ['fundamental theorem', 'prime factor', 'prime factors', 'prime numbers', 'prime factorisation', 'prime factorization', 'lcm', 'least common multiple', 'composite number', 'composite'],
  'decimal-expansions': ['decimal', 'terminating', 'non-terminating', 'recurring', 'denominator', '2^m', '5^n', 'decimal expansion'],
  'irrational-proofs': ['irrational', 'proof', 'prove', 'sqrt', 'square root', 'contradiction', 'rationalisation', 'rationalization'],
};

function conceptIdForIndex(index, concept) {
  if (CONCEPT_IDS[index]) return CONCEPT_IDS[index];
  return slugify(concept?.name || `concept-${index}`);
}

function tokenizeForMatch(value) {
  return foldText(value).split(/[^a-z0-9]+/).filter((token) => token.length >= 3).map((token) => (
    token.endsWith('ies') ? `${token.slice(0, -3)}y` : token.endsWith('s') && !token.endsWith('ss') ? token.slice(0, -1) : token
  ));
}

function wholeTerm(foldedQuery, term) {
  if (!term) return false;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(foldedQuery);
}

const CONCEPT_STOP = new Set(['and', 'the', 'their', 'his', 'her', 'with', 'for', 'from', 'into', 'that', 'this', 'are', 'was', 'were', 'what', 'which', 'who', 'how', 'why', 'when', 'where']);

export function scoreConceptMatch(concept, query) {
  const foldedQuery = foldText(query);
  const queryTokens = new Set(tokenizeForMatch(foldedQuery).filter((token) => !CONCEPT_STOP.has(token)));
  const nameTokens = [...new Set(tokenizeForMatch(concept.name || '').filter((token) => !CONCEPT_STOP.has(token)))];
  let nameHits = 0;
  for (const token of nameTokens) {
    if (queryTokens.has(token)) nameHits += 1;
  }
  const coverage = nameTokens.length ? nameHits / nameTokens.length : 0;
  let score = nameHits * 2 + coverage * (nameHits >= 2 ? 8 : 4);
  for (const keyword of concept.keywords || []) {
    const k = foldText(keyword);
    if (!k) continue;
    if (k.includes(' ')) {
      if (wholeTerm(foldedQuery, k)) score += 4;
    } else if (queryTokens.has(k)) {
      score += 2;
      if (nameTokens.includes(k)) score += 1;
    }
  }
  return Math.round(score * 10) / 10;
}

function buildQuestionConceptId(question, concepts) {
  const hay = `${question.question || ''}`;
  const scores = concepts.map((concept, order) => ({
    id: concept.id,
    order,
    score: scoreConceptMatch(concept, hay),
  }));
  const folded = foldText(hay);
  for (const entry of scores) {
    if (entry.id === 'hcf-division-algorithm' && (wholeTerm(folded, 'hcf') || wholeTerm(folded, 'gcf') || wholeTerm(folded, 'division algorithm') || wholeTerm(folded, 'remainder'))) entry.score += 5;
    if (entry.id === 'fundamental-theorem-arithmetic' && (wholeTerm(folded, 'lcm') || wholeTerm(folded, 'prime factor') || wholeTerm(folded, 'prime factorisation') || wholeTerm(folded, 'prime factorization') || wholeTerm(folded, 'composite'))) entry.score += 5;
    if (entry.id === 'irrational-proofs' && (wholeTerm(folded, 'prove') || wholeTerm(folded, 'irrational'))) entry.score += 3;
    if (entry.id === 'decimal-expansions' && (wholeTerm(folded, 'terminating') || wholeTerm(folded, 'decimal') || wholeTerm(folded, 'denominator'))) entry.score += 3;
    if (entry.id === 'euclid-division-lemma' && wholeTerm(folded, 'lemma')) entry.score += 3;
    if (entry.id === 'number-family' && (wholeTerm(folded, 'rational number') || wholeTerm(folded, 'natural number') || wholeTerm(folded, 'whole number') || wholeTerm(folded, 'integer'))) entry.score += 3;
  }
  scores.sort((a, b) => b.score - a.score || a.order - b.order);
  return scores[0]?.score > 0 ? scores[0].id : 'number-family';
}

function questionRecord(question, concepts) {
  const conceptId = question.conceptId || buildQuestionConceptId(question, concepts);
  return {
    id: question.id,
    sourceId: `question:${question.id}`,
    type: question.type || 'mcq',
    difficulty: question.difficulty || 'medium',
    question: cleanText(question.question),
    options: Array.isArray(question.options) ? question.options.map(cleanText) : [],
    correct: Number.isInteger(question.correct) ? question.correct : null,
    explanation: cleanText(question.explanation || ''),
    wrongExplanations: question.wrongExplanations || {},
    steps: Array.isArray(question.steps) ? question.steps.map(cleanText) : [],
    answer: cleanText(question.answer || question.final_answer || ''),
    marks: Number(question.marks) || 1,
    source: cleanText(question.source || ''),
    conceptId,
    text: cleanText([
      question.question,
      question.explanation,
      question.answer,
      (question.steps || []).join(' '),
      (question.options || []).join(' '),
    ].filter(Boolean).join(' ')),
  };
}

export function buildRealNumbersSeed(lesson, questions = []) {
  if (!lesson) throw new Error('Real Numbers lesson is required for the ITS seed');
  const rawConcepts = Array.isArray(lesson.concepts) ? lesson.concepts : [];
  const concepts = rawConcepts.map((concept, index) => {
    const id = conceptIdForIndex(index, concept);
    const skill = CONCEPT_SKILLS[id] || { skills: [id], prerequisites: [] };
    const keywords = CONCEPT_KEYWORDS[id] || [];
    const explanation = cleanText(concept.purpose || concept.explanation || '');
    const realLife = cleanText(concept.real_life_application || concept.real_life_example || '');
    const dayToDay = Array.isArray(concept.day_to_day_usage) ? concept.day_to_day_usage.map(cleanText) : [];
    const name = cleanText(concept.name || id);
    const text = cleanText([
      name,
      explanation,
      realLife,
      dayToDay.join(' '),
      keywords.join(' '),
    ].filter(Boolean).join(' '));
    return {
      id,
      order: index,
      name,
      explanation,
      realLife,
      dayToDay,
      keywords,
      text,
      prerequisites: skill.prerequisites,
      skills: skill.skills,
      sourceId: `lesson:${ITS_SUBJECT_ID}:${ITS_CHAPTER_ID}:concept:${index}`,
      sourceRef: lesson.source_references || null,
    };
  });

  const questionRecords = (Array.isArray(questions) ? questions : []).map((question) => questionRecord(question, concepts));

  const workedExamples = (Array.isArray(lesson.worked_examples) ? lesson.worked_examples : []).map((example, index) => {
    const conceptId = buildQuestionConceptId({ question: example.problem, explanation: `${example.topic} ${(example.board_mode || []).join(' ')}` }, concepts);
    return {
      id: cleanText(example.id || `we-${index + 1}`),
      index,
      topic: cleanText(example.topic || example.title || 'Worked example'),
      problem: cleanText(example.problem || example.question || ''),
      boardMode: (example.board_mode || example.solution || []).map(cleanText),
      speedMode: cleanText(example.speed_mode || example.board_tip || example.exam_tip || ''),
      answer: cleanText(example.answer || ''),
      competitiveShortcut: cleanText(example.competitive_shortcut || ''),
      conceptId,
      sourceId: `lesson:${ITS_SUBJECT_ID}:${ITS_CHAPTER_ID}:worked_example:${index}`,
      text: cleanText([
        example.topic,
        example.problem,
        (example.board_mode || example.solution || []).join(' '),
        example.speed_mode,
        example.competitive_shortcut,
        example.answer,
      ].filter(Boolean).join(' ')),
    };
  });

  const exercises = [];
  for (const [groupKey, group] of Object.entries(lesson.exercises || {})) {
    for (const [index, problem] of (Array.isArray(group?.problems) ? group.problems : []).entries()) {
      const conceptId = buildQuestionConceptId({ question: problem.question, explanation: `${problem.concept_insight || ''} ${(problem.solution || []).join(' ')}` }, concepts);
      exercises.push({
        id: cleanText(problem.id || `${groupKey}-${index}`),
        groupKey,
        groupTitle: cleanText(group?.title || groupKey),
        question: cleanText(problem.question || ''),
        solution: (problem.solution || []).map(cleanText),
        finalAnswer: cleanText(problem.final_answer || ''),
        bookSource: cleanText(problem.book_source || ''),
        conceptId,
        sourceId: `lesson:${ITS_SUBJECT_ID}:${ITS_CHAPTER_ID}:exercise:${groupKey}:${index}`,
        text: cleanText([
          problem.question,
          (problem.solution || []).join(' '),
          problem.concept_insight,
          problem.final_answer,
        ].filter(Boolean).join(' ')),
      });
    }
  }

  const theorem = (() => {
    const list = Array.isArray(lesson.theorems) ? lesson.theorems : [];
    return list.map((item, index) => ({
      id: `theorem:${index}`,
      name: cleanText(item.name || `Theorem ${index + 1}`),
      statement: cleanText(item.statement || ''),
      sourceId: `lesson:${ITS_SUBJECT_ID}:${ITS_CHAPTER_ID}:theorem:${index}`,
      text: cleanText([item.name, item.statement].filter(Boolean).join(' ')),
    }));
  })();

  const formulas = (Array.isArray(lesson.notes?.formula_sheet) ? lesson.notes.formula_sheet : []).map((formula, index) => {
    const conceptId = buildQuestionConceptId({ question: formula.name, explanation: `${formula.formula || ''} ${formula.note || ''}` }, concepts);
    return {
      id: `formula:${index}`,
      name: cleanText(formula.name || `Formula ${index + 1}`),
      formula: cleanText(formula.formula || ''),
      note: cleanText(formula.note || ''),
      conceptId,
      sourceId: `lesson:${ITS_SUBJECT_ID}:${ITS_CHAPTER_ID}:formula:${index}`,
      text: cleanText([formula.name, formula.formula, formula.note].filter(Boolean).join(' ')),
    };
  });

  const misconceptions = (Array.isArray(lesson.common_misconceptions) ? lesson.common_misconceptions : []).map((item, index) => {
    const text = cleanText(typeof item === 'string' ? item : item?.misconception || item?.statement || '');
    const conceptId = buildQuestionConceptId({ question: text }, concepts);
    return {
      id: `misconception:${index}`,
      text,
      conceptId,
      sourceId: `lesson:${ITS_SUBJECT_ID}:${ITS_CHAPTER_ID}:misconception:${index}`,
    };
  });

  const quizRecords = [];
  for (const [difficulty, list] of Object.entries(lesson.quizzes || {})) {
    for (const quiz of (Array.isArray(list) ? list : [])) {
      const explanation = quiz.explanation && typeof quiz.explanation === 'object'
        ? cleanText(quiz.explanation.correct || '')
        : cleanText(quiz.explanation || '');
      const record = questionRecord({
        id: quiz.id,
        type: 'mcq',
        difficulty,
        question: quiz.question,
        options: quiz.options,
        correct: quiz.correct,
        explanation,
        wrongExplanations: quiz.explanation?.wrong_options || quiz.wrongExplanations || {},
        marks: 1,
        source: 'Lesson quiz',
      }, concepts);
      if (!questionRecords.some((item) => item.id === record.id)) quizRecords.push(record);
    }
  }

  const shortcuts = (Array.isArray(lesson.vedic_math_shortcuts) ? lesson.vedic_math_shortcuts : []).map((item, index) => ({
    id: `shortcut:${index}`,
    title: cleanText(item.title || item.concept || `Shortcut ${index + 1}`),
    concept: cleanText(item.concept || ''),
    application: cleanText(item.real_numbers_application || ''),
    sourceId: `lesson:${ITS_SUBJECT_ID}:${ITS_CHAPTER_ID}:shortcut:${index}`,
    text: cleanText([item.title, item.concept, item.real_numbers_application].filter(Boolean).join(' ')),
  }));

  const units = [
    ...concepts.map((concept) => ({
      id: `unit:concept:${concept.id}`,
      kind: 'concept',
      conceptId: concept.id,
      title: concept.name,
      text: concept.text,
      sourceId: concept.sourceId,
    })),
    ...theorem.map((item) => ({
      id: `unit:theorem:${item.id}`,
      kind: 'theorem',
      conceptId: buildQuestionConceptId({ question: item.name, explanation: item.statement }, concepts),
      title: item.name,
      text: item.text,
      sourceId: item.sourceId,
    })),
    ...formulas.map((item) => ({
      id: `unit:formula:${item.id}`,
      kind: 'formula',
      conceptId: item.conceptId,
      title: item.name,
      text: item.text,
      sourceId: item.sourceId,
    })),
    ...workedExamples.map((item) => ({
      id: `unit:example:${item.id}`,
      kind: 'example',
      conceptId: item.conceptId,
      title: item.topic,
      text: item.text,
      sourceId: item.sourceId,
    })),
    ...exercises.map((item) => ({
      id: `unit:exercise:${item.id}`,
      kind: 'exercise',
      conceptId: item.conceptId,
      title: item.groupTitle,
      text: item.text,
      sourceId: item.sourceId,
    })),
    ...misconceptions.map((item) => ({
      id: `unit:misconception:${item.id}`,
      kind: 'misconception',
      conceptId: item.conceptId,
      title: 'Common misconception',
      text: item.text,
      sourceId: item.sourceId,
    })),
    ...questionRecords.map((item) => ({
      id: `unit:question:${item.id}`,
      kind: 'question',
      conceptId: item.conceptId,
      questionId: item.id,
      title: item.question,
      text: item.text,
      sourceId: item.sourceId,
    })),
  ];

  const conceptMap = lesson.concept_maps && Array.isArray(lesson.concept_maps.nodes)
    ? lesson.concept_maps
    : { title: 'How Real Numbers Connect', nodes: concepts.map((c) => ({ id: c.id, label: c.name, group: 'concept' })), edges: [] };

  return {
    subjectId: ITS_SUBJECT_ID,
    chapterId: ITS_CHAPTER_ID,
    chapterName: cleanText(lesson.title || lesson.chapter || 'Real Numbers'),
    language: 'English-medium',
    sourceReferences: lesson.source_references || null,
    concepts,
    conceptById: new Map(concepts.map((c) => [c.id, c])),
    units,
    questionRecords,
    quizRecords,
    workedExamples,
    exercises,
    theorems: theorem,
    formulas,
    misconceptions,
    shortcuts,
    skillGraph: {
      title: cleanText(conceptMap.title || 'Real Numbers skills'),
      nodes: concepts.map((concept) => ({ id: concept.id, label: concept.name, group: 'concept', prerequisites: concept.prerequisites })),
      edges: concepts.flatMap((concept) => concept.prerequisites.map((prereq) => [prereq, concept.id])),
      originNodes: conceptMap.nodes,
    },
  };
}

let cachedSeed = null;
let seedLoader = null;

export function setRealNumbersSeedLoader(loader) {
  seedLoader = typeof loader === 'function' ? loader : null;
  cachedSeed = null;
}

export function getRealNumbersSeed() {
  if (cachedSeed) return cachedSeed;
  if (!seedLoader) return null;
  cachedSeed = seedLoader();
  return cachedSeed;
}

export function resetSeedCache() {
  cachedSeed = null;
}

export const __test = { CONCEPT_IDS, CONCEPT_KEYWORDS, buildQuestionConceptId };

export function conceptMatchScore(concept, query) {
  const q = tokenSet(query);
  const c = tokenSet(concept.text || '');
  const overlap = overlapCount(q, c);
  const keywordHits = (concept.keywords || []).filter((keyword) => foldText(query).includes(foldText(keyword))).length;
  return overlap + keywordHits * 3;
}

export function textTokens(value) {
  return tokenize(value);
}
