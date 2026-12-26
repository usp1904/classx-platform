// Deterministic ITS tutor engine for Real Numbers.
// Pure: no LLM, no network, no fs. All facts come from the seeded lesson.

import { cleanText, foldText } from './text.js';
import { scoreConceptMatch } from './seed.js';
import { buildRetrievalIndex, normalizedConfidence, searchIts } from './retrieval.js';
import {
  deriveMasteryMap,
  mistakeNotebook,
  nextBestSkill,
  publicQuizQuestion,
  revisionQueue,
  selectAdaptiveQuiz,
} from './mastery.js';

export const FOLLOW_UP_ACTIONS = ['Explain simpler', 'Give example', 'Give analogy', 'Hint', 'Quiz me', 'Why wrong', 'What next'];

const INTENT_PATTERNS = [
  ['hint', /\bhint\b|\bclue\b|\bnudge\b|\bstuck\b|first step|guide me without/i],
  ['why-wrong', /why (is|was|am|are|did|do)?.*(wrong|incorrect|error|mistake|not the answer)|why wrong|what did i (do|get) wrong|my mistake|explain.*mistake/i],
  ['next-step', /what (should|do|shall) i (do|learn|practise|practice|study)? ?next|what next|next (step|skill|topic)|where (do|should) i go/i],
  ['revision', /revis|\bsrs\b|sm-?2|revision queue|what (should|to) (i )?(revise|study)|flashcards?/i],
  ['quiz', /\bquiz\b|test me|ask me a question|practice question|\bmcq\b|give me a question|question for me/i],
  ['analogy', /analogy|real[- ]life|real world|day[- ]to[- ]day|intuitive|explain like i.?m 5|simple story/i],
  ['example', /\bexample\b|worked example|illustrate|sample question|show me.*solve|solve.*example/i],
  ['explain', /explain|what is|what are|why|how|prove|state|define|meaning|difference|compare|describe|tell me about/i],
];

const OUT_OF_SYLLABUS_HINTS = [
  'photosynthesis', 'mitosis', 'french revolution', 'quadratic equation', 'trigonometry', 'chemical reaction',
  'democracy', 'probabi', 'integration', 'differentiation', 'mole concept', 'plant', 'blood', 'magnetic',
];

export function detectItsIntent(question, { history = [] } = {}) {
  const q = cleanText(question);
  for (const [intent, pattern] of INTENT_PATTERNS) {
    if (pattern.test(q)) return intent;
  }
  if (history.some((item) => item?.role === 'user')) return 'explain';
  return 'explain';
}

function normalizeHistory(history) {
  const out = [];
  for (const item of Array.isArray(history) ? history : []) {
    if (typeof item === 'string') {
      if (cleanText(item)) out.push({ role: 'user', content: cleanText(item) });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const role = item.role === 'assistant' || item.role === 'tutor' ? 'assistant' : 'user';
    const content = cleanText(item.content ?? item.text ?? item.question ?? '');
    if (content) out.push({ role, content });
  }
  return out;
}

function resolveConcept(seed, { question, history, conceptId, state, now }) {
  if (conceptId && seed.conceptById.has(conceptId)) return { concept: seed.conceptById.get(conceptId), reason: 'explicit' };
  const priorUser = history.filter((item) => item.role === 'user').map((item) => item.content).join(' ');
  const combined = `${question} ${priorUser}`;
  const scores = seed.concepts.map((concept, order) => ({
    concept,
    order,
    score: scoreConceptMatch(concept, combined),
  }));
  scores.sort((a, b) => b.score - a.score || a.order - b.order);
  if (scores[0]?.score > 0) return { concept: scores[0].concept, reason: 'keyword' };
  if (priorUser) {
    const priorScores = seed.concepts.map((concept, order) => ({
      concept,
      order,
      score: scoreConceptMatch(concept, priorUser),
    }));
    priorScores.sort((a, b) => b.score - a.score || a.order - b.order);
    if (priorScores[0]?.score > 0) return { concept: priorScores[0].concept, reason: 'history' };
  }
  const next = nextBestSkill(seed, state, now);
  if (next && seed.conceptById.has(next.conceptId)) return { concept: seed.conceptById.get(next.conceptId), reason: 'next-best-skill' };
  return { concept: seed.concepts[0], reason: 'default' };
}

function sourceFor(seed, { kind, sourceId, title, conceptId }) {
  return [{
    id: sourceId,
    sourceId,
    kind,
    title: title || seed.chapterName,
    conceptId: conceptId || null,
    subjectId: seed.subjectId,
    chapterId: seed.chapterId,
  }];
}

function pickExamples(seed, conceptId) {
  const worked = seed.workedExamples.filter((item) => item.conceptId === conceptId);
  const exercises = seed.exercises.filter((item) => item.conceptId === conceptId);
  return [...worked.map((item) => ({ ...item, kind: 'worked-example' })), ...exercises.map((item) => ({ ...item, kind: 'exercise' }))];
}

function pickQuestion(seed, conceptId, state, now, questionId = null) {
  if (questionId) {
    const found = seed.questionRecords.find((q) => q.id === questionId) || seed.quizRecords.find((q) => q.id === questionId);
    if (found) return found;
  }
  const adaptive = selectAdaptiveQuiz(seed, state, { count: 12, now }).find((q) => q.conceptId === conceptId);
  if (adaptive) return adaptive;
  return seed.questionRecords.find((q) => q.conceptId === conceptId) || seed.questionRecords[0] || null;
}

export function buildHintLadder(seed, { conceptId, questionId = null, state = null, now = Date.now() } = {}) {
  const concept = seed.conceptById.get(conceptId) || seed.concepts[0];
  const question = questionId
    ? (seed.questionRecords.find((q) => q.id === questionId) || seed.quizRecords.find((q) => q.id === questionId))
    : pickQuestion(seed, concept.id, state, now);
  const formula = seed.formulas.find((item) => item.conceptId === concept.id) || seed.formulas[0] || null;
  const theorem = seed.theorems.find((item) => foldText(concept.text).includes(foldText(item.name.split("'")[0]))) || null;
  const example = pickExamples(seed, concept.id)[0] || seed.workedExamples[0] || null;
  const firstStep = example?.boardMode?.[0] || example?.solution?.[0] || example?.problem || '';
  const steps = (example?.boardMode || example?.solution || []).filter(Boolean);
  const answer = question?.options?.[question.correct] || question?.answer || example?.finalAnswer || example?.answer || '';
  const misconception = seed.misconceptions.find((item) => item.conceptId === concept.id);
  const ladder = [
    `Hint 1: Focus on ${concept.name}. Identify what the question is asking and recall the key idea from the lesson.`,
    `Hint 2: Use ${formula?.name || theorem?.name || 'the taught method'}. ${formula ? `Formula: ${formula.formula}${formula.note ? ` (${formula.note})` : ''}` : theorem?.statement || firstStep}`,
    `Hint 3: Work through it step by step. ${steps.length ? steps.slice(0, 3).join(' ') : firstStep}${misconception ? ` Watch out: ${misconception.text}` : ''}`,
  ];
  if (answer) ladder.push(`Full answer check: ${answer}`);
  return {
    conceptId: concept.id,
    questionId: question?.id || null,
    ladder,
    revealAtLevel: answer ? ladder.length : null,
    hintCount: answer ? ladder.length - 1 : ladder.length,
  };
}

function simpleSentence(text, max = 130) {
  const cleaned = cleanText(text);
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

function answerExplain(seed, concept, { simpler }) {
  const theorem = seed.theorems.find((item) => foldText(concept.text).includes(foldText(item.name.split("'")[0])));
  const formula = seed.formulas.find((item) => item.conceptId === concept.id);
  const example = pickExamples(seed, concept.id)[0];
  const misconception = seed.misconceptions.find((item) => item.conceptId === concept.id);
  const lines = [];
  lines.push(`**${concept.name}**`);
  if (simpler) {
    lines.push(concept.realLife || concept.explanation);
    if (concept.dayToDay[0]) lines.push(`Everyday picture: ${concept.dayToDay[0]}`);
  } else {
    lines.push(concept.explanation);
    if (concept.realLife) lines.push(`Why it matters: ${concept.realLife}`);
    if (concept.dayToDay.length) lines.push(`Real-life use: ${concept.dayToDay.slice(0, 2).join(' ')}`);
    if (theorem) lines.push(`**Theorem:** ${theorem.statement}`);
    if (formula) lines.push(`**Formula:** ${formula.formula}${formula.note ? ` — ${formula.note}` : ''}`);
    if (example) lines.push(`**Example:** ${example.problem || example.question} → ${example.finalAnswer || example.answer || ''}`);
    if (misconception) lines.push(`**Common mistake:** ${misconception.text}`);
  }
  return {
    answer: lines.join('\n'),
    source: { kind: 'concept', sourceId: concept.sourceId, title: concept.name, conceptId: concept.id },
    extraSources: [theorem, formula, example, misconception].filter(Boolean).map((item) => ({
      kind: item.sourceId.split(':').pop(),
      sourceId: item.sourceId,
      title: item.name || item.topic || item.problem || item.question || 'Lesson source',
      conceptId: concept.id,
    })),
  };
}

function answerExample(seed, concept) {
  const examples = pickExamples(seed, concept.id);
  const first = examples[0] || seed.workedExamples[0] || null;
  if (!first) {
    return {
      answer: `No worked example is authored for ${concept.name} yet. Ask for a hint or try the quiz on this concept.`,
      source: { kind: 'concept', sourceId: concept.sourceId, title: concept.name, conceptId: concept.id },
      extraSources: [],
    };
  }
  const steps = first.boardMode || first.solution || [];
  const finalAnswer = first.finalAnswer || first.answer || '';
  const lines = [
    `**Worked example — ${first.topic || first.groupTitle || concept.name}**`,
    first.problem || first.question,
    ...steps.map((step, index) => `${index + 1}. ${step}`),
  ];
  if (first.speedMode) lines.push(`**Speed tip:** ${first.speedMode}`);
  if (first.competitiveShortcut) lines.push(`**Competitive shortcut:** ${first.competitiveShortcut}`);
  if (finalAnswer) lines.push(`**Answer:** ${finalAnswer}`);
  if (examples[1]) lines.push(`Next practice problem: ${examples[1].problem || examples[1].question}`);
  return {
    answer: lines.join('\n'),
    source: { kind: first.kind, sourceId: first.sourceId, title: first.topic || first.groupTitle || 'Worked example', conceptId: concept.id },
    extraSources: examples.slice(1, 3).map((item) => ({
      kind: item.kind,
      sourceId: item.sourceId,
      title: item.topic || item.groupTitle || 'Example',
      conceptId: concept.id,
    })),
  };
}

function answerAnalogy(seed, concept) {
  const realLife = concept.realLife || seed.concepts.find((c) => c.realLife)?.realLife || '';
  const dayToDay = concept.dayToDay.length ? concept.dayToDay : (seed.concepts.find((c) => c.dayToDay.length)?.dayToDay || []);
  const example = pickExamples(seed, concept.id)[0];
  const lines = [
    `**Real-life analogy for ${concept.name}**`,
    realLife ? `Think of it like this: ${realLife}` : `Picture ${concept.name} using a daily situation.`,
    dayToDay[0] ? `In daily life: ${dayToDay[0]}` : '',
    example ? `Where the method appears: ${example.problem || example.question}` : '',
  ].filter(Boolean);
  return {
    answer: lines.join('\n'),
    source: { kind: 'concept', sourceId: concept.sourceId, title: concept.name, conceptId: concept.id },
    extraSources: [],
  };
}

function answerHint(seed, concept, { questionId, hintLevel = 1, state, now }) {
  const ladder = buildHintLadder(seed, { conceptId: concept.id, questionId, state, now });
  const level = Math.max(1, Math.min(Number(hintLevel) || 1, ladder.ladder.length));
  const text = ladder.ladder[level - 1];
  return {
    answer: text,
    source: { kind: 'concept', sourceId: concept.sourceId, title: concept.name, conceptId: concept.id },
    extraSources: [],
    hint: {
      level,
      maxLevel: ladder.ladder.length,
      text,
      ladder: ladder.ladder,
      questionId: ladder.questionId,
      revealAtLevel: ladder.revealAtLevel,
    },
  };
}

function answerWhyWrong(seed, concept, { questionId, selected, state, now }) {
  let question = questionId
    ? (seed.questionRecords.find((q) => q.id === questionId) || seed.quizRecords.find((q) => q.id === questionId))
    : null;
  if (!question) {
    const mistakes = mistakeNotebook(state).filter((item) => item.conceptId === concept.id);
    if (mistakes[0]?.questionId) {
      question = seed.questionRecords.find((q) => q.id === mistakes[0].questionId) || seed.quizRecords.find((q) => q.id === mistakes[0].questionId) || null;
      selected = mistakes[0].selected;
    }
  }
  if (!question) question = pickQuestion(seed, concept.id, state, now);
  const selectedIndex = Number.isInteger(selected) ? selected : (Number.isInteger(question?.selected) ? question.selected : null);
  const wrongExplanation = selectedIndex !== null && question?.wrongExplanations ? question.wrongExplanations[String(selectedIndex)] : '';
  const misconception = seed.misconceptions.find((item) => item.conceptId === concept.id);
  const correctText = question?.options?.[question.correct] ?? question?.answer ?? '';
  const lines = [
    `**Why that answer was wrong — ${concept.name}**`,
    question ? `Question: ${question.question}` : '',
    wrongExplanation ? `Your choice: ${wrongExplanation}.` : '',
    misconception ? `Common trap: ${misconception.text}` : '',
    question?.explanation ? `Correct reasoning: ${question.explanation}` : '',
    correctText ? `Correct answer: ${correctText}` : '',
    `Method reminder: ${buildHintLadder(seed, { conceptId: concept.id, questionId: question?.id, state, now }).ladder[1]}`,
  ].filter(Boolean);
  return {
    answer: lines.join('\n'),
    source: question
      ? { kind: 'question', sourceId: question.sourceId, title: 'Question analysis', conceptId: concept.id }
      : { kind: 'misconception', sourceId: misconception?.sourceId || concept.sourceId, title: 'Misconception', conceptId: concept.id },
    extraSources: misconception ? [{ kind: 'misconception', sourceId: misconception.sourceId, title: 'Misconception', conceptId: concept.id }] : [],
  };
}

function answerQuiz(seed, concept, { state, now }) {
  const question = pickQuestion(seed, concept.id, state, now);
  if (!question) {
    return {
      answer: `No quiz question is available for ${concept.name} yet. Try asking for an explanation or example.`,
      source: { kind: 'concept', sourceId: concept.sourceId, title: concept.name, conceptId: concept.id },
      extraSources: [],
      quiz: null,
    };
  }
  const publicQuestion = publicQuizQuestion(seed, question);
  const lines = [
    `**Quiz me — ${concept.name}**`,
    `Question: ${question.question}`,
    ...(question.options || []).map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`),
    'Answer in the quiz, then ask "Why wrong" if you miss it.',
  ];
  return {
    answer: lines.join('\n'),
    source: { kind: 'question', sourceId: question.sourceId, title: 'Adaptive quiz question', conceptId: concept.id },
    extraSources: [],
    quiz: { question: publicQuestion, conceptId: concept.id, difficulty: question.difficulty },
  };
}

function answerNextStep(seed, state, now) {
  const next = nextBestSkill(seed, state, now);
  const map = deriveMasteryMap(seed, state, now);
  if (!next) {
    return { answer: 'No skills are mapped for Real Numbers yet.', source: null, extraSources: [] };
  }
  const concept = seed.conceptById.get(next.conceptId) || seed.concepts[0];
  const lines = [
    '**What to do next**',
    `Focus skill: ${next.name} (${next.state}, mastery ${next.mastery}%).`,
    `Why: ${next.reason}`,
    `Next action: try a ${next.state === 'needs-revision' ? 'revision quiz' : '5-question adaptive quiz'} on this skill, then ask for a hint if you get stuck.`,
    `Overall Real Numbers mastery: ${map.average}%.`,
  ];
  return {
    answer: lines.join('\n'),
    source: { kind: 'concept', sourceId: concept.sourceId, title: concept.name, conceptId: concept.id },
    extraSources: [],
    nextSkill: next,
  };
}

function answerRevision(seed, state, now) {
  const queue = revisionQueue(seed, state, { now, limit: 6 });
  const mistakes = mistakeNotebook(state);
  const next = nextBestSkill(seed, state, now);
  const lines = [
    '**Real Numbers revision queue (SM-2)**',
    queue.due.length
      ? `Due now: ${queue.due.map((item) => `${item.name} (${item.mastery}%)`).join(', ')}`
      : 'Nothing is due right now.',
    queue.next.length
      ? `Up next: ${queue.next.slice(0, 4).map((item) => `${item.name} — ${item.reason}`).join('; ')}`
      : '',
    `Mistake notebook: ${mistakes.length} unresolved item${mistakes.length === 1 ? '' : 's'}.`,
    next ? `Suggested focus: ${next.name} — ${next.reason}` : '',
  ].filter(Boolean);
  return {
    answer: lines.join('\n'),
    source: { kind: 'concept', sourceId: seed.concepts[0].sourceId, title: 'Revision queue', conceptId: seed.concepts[0].id },
    extraSources: [],
    revision: queue,
  };
}

function clarificationResponse(seed, concept, question) {
  return {
    answer: `I could not confidently match "${cleanText(question)}" to a Real Numbers topic. Which one do you want: ${seed.concepts.map((c) => c.name).join('; ')}?`,
    source: null,
    extraSources: [],
    clarification: { options: seed.concepts.map((c) => ({ id: c.id, name: c.name })) },
  };
}

function outOfSyllabusResponse(seed, question) {
  return {
    answer: `This deterministic Real Numbers tutor only answers from the authored Class X Real Numbers chapter. "${cleanText(question)}" is outside that scope, so I will not invent an answer. Try a Real Numbers question about Euclid's division lemma, HCF, LCM, prime factorisation, decimal expansions, or irrationality proofs.`,
    source: null,
    extraSources: [],
    outOfSyllabus: true,
  };
}

export function createItsEngine(seed) {
  const index = buildRetrievalIndex(seed);

  function ask({
    question = '',
    history = [],
    conceptId = null,
    questionId = null,
    selected = null,
    hintLevel = 1,
    state = null,
    userId = 'guest',
    now = Date.now(),
  } = {}) {
    const q = cleanText(question);
    const prior = normalizeHistory(history);
    const followUp = prior.some((item) => item.role === 'user');
    const intent = detectItsIntent(q, { history: prior });
    const foldedQ = foldText(q);
    const outHint = OUT_OF_SYLLABUS_HINTS.some((term) => foldedQ.includes(term));
    const retrieval = q ? searchIts(index, `${q} ${prior.filter((m) => m.role === 'user').map((m) => m.content).join(' ')}`, { limit: 6 }) : { results: [], diagnostics: { strategy: 'its-bm25-tfidf', candidates: 0, topScore: 0 } };
    const resolved = resolveConcept(seed, { question: q, history: prior, conceptId, state, now });
    const concept = resolved.concept;
    const conceptScore = scoreConceptMatch(concept, q);
    const topScore = retrieval.diagnostics.topScore || 0;
    const confidence = Math.max(
      normalizedConfidence(topScore),
      conceptScore > 0 ? Math.min(1, 0.35 + conceptScore * 0.12 + normalizedConfidence(topScore) * 0.4) : 0,
    );
    const roundedConfidence = Math.round(Math.min(1, confidence) * 100) / 100;
    const genericIntent = ['next-step', 'revision', 'quiz'].includes(intent);

    let response;
    if (outHint || (!genericIntent && confidence < 0.2 && topScore === 0 && conceptScore === 0)) {
      response = outOfSyllabusResponse(seed, q);
    } else if (!genericIntent && confidence < 0.25 && conceptScore === 0) {
      response = clarificationResponse(seed, concept, q);
    } else if (intent === 'hint') {
      response = answerHint(seed, concept, { questionId, hintLevel, state, now });
    } else if (intent === 'why-wrong') {
      response = answerWhyWrong(seed, concept, { questionId, selected, state, now });
    } else if (intent === 'quiz') {
      response = answerQuiz(seed, concept, { state, now });
    } else if (intent === 'next-step') {
      response = answerNextStep(seed, state, now);
    } else if (intent === 'revision') {
      response = answerRevision(seed, state, now);
    } else if (intent === 'analogy') {
      response = answerAnalogy(seed, concept);
    } else if (intent === 'example') {
      response = answerExample(seed, concept);
    } else {
      const simpler = /simpler|simple|easy|in short|brief/.test(foldedQ) || intent === 'explain' && /simpler/.test(q.toLowerCase());
      response = answerExplain(seed, concept, { simpler });
    }

    const sourceList = response.source ? [response.source, ...(response.extraSources || [])] : (response.extraSources || []);
    const uniqueSources = [];
    const seen = new Set();
    for (const source of sourceList) {
      if (!source?.sourceId || seen.has(source.sourceId)) continue;
      seen.add(source.sourceId);
      uniqueSources.push(source);
    }
    const effectiveConfidence = genericIntent && !response.outOfSyllabus && !response.clarification ? 1 : roundedConfidence;
    const stateKind = response.outOfSyllabus
      ? 'out_of_syllabus'
      : response.clarification
        ? 'clarification'
        : genericIntent || effectiveConfidence >= 0.3
          ? 'answered'
          : 'fallback';
    const conceptMastery = deriveMasteryMap(seed, state, now).concepts.find((item) => item.id === concept.id) || null;

    return {
      ok: true,
      deterministic: true,
      engine: 'its-real-numbers-v1',
      provider: 'deterministic-its',
      intent,
      question: q,
      followUp,
      concept: { id: concept.id, name: concept.name, skillId: concept.skills?.[0] || concept.id },
      answer: response.answer,
      explanation: response.answer,
      sourceId: uniqueSources[0]?.sourceId || null,
      sources: uniqueSources.map((item) => ({
        id: item.sourceId,
        sourceId: item.sourceId,
        kind: item.kind,
        title: item.title,
        chapterId: seed.chapterId,
        subjectId: seed.subjectId,
      })),
      confidence: effectiveConfidence,
      confidenceLabel: effectiveConfidence >= 0.66 ? 'high' : effectiveConfidence >= 0.35 ? 'medium' : 'low',
      state: stateKind,
      followUpActions: FOLLOW_UP_ACTIONS,
      hint: response.hint || null,
      quiz: response.quiz || null,
      revision: response.revision || null,
      nextSkill: response.nextSkill || null,
      clarification: response.clarification || null,
      skill: conceptMastery ? {
        id: conceptMastery.id,
        state: conceptMastery.state,
        mastery: conceptMastery.mastery,
        prerequisitesMet: conceptMastery.prerequisitesMet,
      } : null,
      userId,
      trace: {
        understanding: { intent, followUp, resolvedFrom: resolved.reason, conceptId: concept.id },
        retrieval: retrieval.diagnostics,
        hintLevel: intent === 'hint' ? (response.hint?.level || hintLevel) : null,
        deterministic: true,
      },
      retrieval: {
        strategy: retrieval.diagnostics.strategy,
        candidates: retrieval.diagnostics.candidates,
        topScore: retrieval.diagnostics.topScore,
        latencyMs: 0,
      },
      generatedAt: new Date(now).toISOString(),
    };
  }

  return { ask, index, seed };
}

let cachedEngine = null;

export function getItsEngine(seed = null) {
  if (!seed) {
    if (cachedEngine) return cachedEngine;
    throw new Error('ITS seed is required');
  }
  if (!cachedEngine || cachedEngine.seed !== seed) cachedEngine = createItsEngine(seed);
  return cachedEngine;
}

export const __test = { detectItsIntent, resolveConcept, answerExplain, answerExample, answerAnalogy, pickExamples, simpleSentence };
