// Deterministic learner model: mastery, prerequisites, SM-2 revision, mistakes,
// adaptive quiz selection. No network/fs imports.

export const MASTERY_STATES = ['locked', 'learning', 'practising', 'mastered', 'needs-revision'];
export const MASTERY_PASS_THRESHOLD = 50;
export const MASTERY_MASTERED_THRESHOLD = 80;

export function emptyLearnerState(userId = 'guest') {
  return {
    version: 1,
    userId,
    concepts: {},
    mistakeNotebook: [],
    attempts: 0,
    recentQuestionIds: [],
    updatedAt: null,
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function cloneState(state) {
  const base = state && typeof state === 'object' ? state : emptyLearnerState();
  return {
    ...emptyLearnerState(base.userId || 'guest'),
    ...base,
    concepts: { ...(base.concepts || {}) },
    mistakeNotebook: Array.isArray(base.mistakeNotebook) ? base.mistakeNotebook.map((item) => ({ ...item })) : [],
    recentQuestionIds: Array.isArray(base.recentQuestionIds) ? [...base.recentQuestionIds] : [],
  };
}

export function emptyConceptRecord() {
  return {
    attempts: 0,
    correct: 0,
    incorrect: 0,
    hintsUsed: 0,
    misconceptions: {},
    correctStreak: 0,
    lastPractisedAt: null,
    nextRevisionAt: null,
    intervalDays: 0,
    ease: 2.5,
    repetitions: 0,
    lastQuality: null,
    history: [],
  };
}

export function conceptMastery(record) {
  if (!record || !record.attempts) return 0;
  const accuracy = record.correct / record.attempts;
  const hintPenalty = Math.min(0.25, (record.hintsUsed || 0) / Math.max(record.attempts * 2, 1) * 0.2);
  const volume = Math.min(1, record.attempts / 5);
  const score = 100 * (Math.max(0, accuracy - hintPenalty) * 0.82 + volume * 0.18);
  return Math.round(clamp(score, 0, 100));
}

export function prerequisitesMet(seed, state, conceptId) {
  const concept = seed?.conceptById?.get?.(conceptId) || (seed?.concepts || []).find((c) => c.id === conceptId);
  if (!concept) return false;
  return (concept.prerequisites || []).every((prereqId) => {
    const record = state?.concepts?.[prereqId];
    return conceptMastery(record) >= MASTERY_PASS_THRESHOLD;
  });
}

export function conceptState(seed, state, conceptId, now = Date.now()) {
  const record = state?.concepts?.[conceptId];
  const mastery = conceptMastery(record);
  if (!prerequisitesMet(seed, state, conceptId) && mastery < MASTERY_PASS_THRESHOLD) return 'locked';
  if (!record || !record.attempts) return 'learning';
  const due = record.nextRevisionAt ? new Date(record.nextRevisionAt).getTime() <= now : false;
  if (due && mastery < MASTERY_MASTERED_THRESHOLD) return 'needs-revision';
  if (due && (record.lastQuality || 0) <= 2) return 'needs-revision';
  if (mastery >= MASTERY_MASTERED_THRESHOLD && record.attempts >= 4 && (record.correctStreak || 0) >= 2) return 'mastered';
  if (mastery >= 45 || record.attempts >= 2) return 'practising';
  return 'learning';
}

export function nextRevisionDate(now, intervalDays) {
  return new Date(now + Math.max(1, intervalDays) * 86400000).toISOString();
}

export function scheduleSm2(record, { correct, hintUsed = false, now = Date.now() } = {}) {
  const next = { ...emptyConceptRecord(), ...(record || {}) };
  const quality = correct ? (hintUsed ? 4 : 5) : (hintUsed ? 1 : 2);
  let ease = Number(next.ease) || 2.5;
  let repetitions = Number(next.repetitions) || 0;
  let intervalDays;
  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
    ease = Math.max(1.3, ease - 0.2);
  } else {
    repetitions += 1;
    if (repetitions === 1) intervalDays = 1;
    else if (repetitions === 2) intervalDays = 6;
    else intervalDays = Math.max(1, Math.round((Number(next.intervalDays) || 1) * ease));
    ease = Math.min(3, Math.max(1.3, ease + (quality === 5 ? 0.1 : quality === 4 ? 0 : -0.1)));
  }
  return {
    intervalDays,
    ease: Math.round(ease * 100) / 100,
    repetitions,
    quality,
    nextRevisionAt: nextRevisionDate(now, intervalDays),
  };
}

export function recordAttempt(state, {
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
  if (!conceptId) throw new Error('conceptId is required');
  const next = cloneState(state);
  const previous = next.concepts[conceptId] || emptyConceptRecord();
  const record = {
    ...emptyConceptRecord(),
    ...previous,
    misconceptions: { ...(previous.misconceptions || {}) },
    history: [...(previous.history || [])],
  };
  record.attempts += 1;
  if (correct) {
    record.correct += 1;
    record.correctStreak = (record.correctStreak || 0) + 1;
  } else {
    record.incorrect += 1;
    record.correctStreak = 0;
    if (misconception) {
      record.misconceptions[misconception] = (record.misconceptions[misconception] || 0) + 1;
    }
  }
  if (hintUsed) record.hintsUsed += 1;
  const schedule = scheduleSm2(record, { correct, hintUsed, now });
  Object.assign(record, {
    intervalDays: schedule.intervalDays,
    ease: schedule.ease,
    repetitions: schedule.repetitions,
    lastQuality: schedule.quality,
    lastPractisedAt: new Date(now).toISOString(),
    nextRevisionAt: schedule.nextRevisionAt,
  });
  record.history = [
    ...record.history.slice(-19),
    { at: new Date(now).toISOString(), questionId, correct: Boolean(correct), hintUsed: Boolean(hintUsed) },
  ];
  next.concepts[conceptId] = record;
  next.attempts = (next.attempts || 0) + 1;
  if (questionId) {
    next.recentQuestionIds = [...next.recentQuestionIds.filter((id) => id !== questionId), questionId].slice(-10);
  }
  const existingIndex = questionId
    ? next.mistakeNotebook.findIndex((item) => item.questionId === questionId)
    : -1;
  if (!correct) {
    const entry = {
      id: `mistake:${questionId || `${conceptId}:${now}`}`,
      questionId,
      conceptId,
      question,
      selected,
      correctIndex,
      explanation,
      wrongExplanation,
      createdAt: existingIndex >= 0 ? next.mistakeNotebook[existingIndex].createdAt : new Date(now).toISOString(),
      lastWrongAt: new Date(now).toISOString(),
      attempts: existingIndex >= 0 ? (next.mistakeNotebook[existingIndex].attempts || 1) + 1 : 1,
      resolved: false,
    };
    if (existingIndex >= 0) next.mistakeNotebook[existingIndex] = entry;
    else next.mistakeNotebook.push(entry);
  } else if (existingIndex >= 0) {
    next.mistakeNotebook[existingIndex] = {
      ...next.mistakeNotebook[existingIndex],
      resolved: true,
      resolvedAt: new Date(now).toISOString(),
    };
  }
  next.updatedAt = new Date(now).toISOString();
  return next;
}

export function deriveMasteryMap(seed, state, now = Date.now()) {
  const concepts = (seed?.concepts || []).map((concept) => {
    const record = state?.concepts?.[concept.id] || emptyConceptRecord();
    return {
      id: concept.id,
      name: concept.name,
      skillId: concept.skills?.[0] || concept.id,
      mastery: conceptMastery(record),
      state: conceptState(seed, state, concept.id, now),
      attempts: record.attempts,
      correct: record.correct,
      hintsUsed: record.hintsUsed,
      misconceptions: record.misconceptions || {},
      lastPractisedAt: record.lastPractisedAt,
      nextRevisionAt: record.nextRevisionAt,
      prerequisites: concept.prerequisites || [],
      prerequisitesMet: prerequisitesMet(seed, state, concept.id),
    };
  });
  const average = concepts.length
    ? Math.round(concepts.reduce((sum, item) => sum + item.mastery, 0) / concepts.length)
    : 0;
  return { concepts, average };
}

const STATE_PRIORITY = {
  'needs-revision': 40,
  learning: 25,
  practising: 15,
  mastered: 0,
  locked: -100,
};

export function nextBestSkill(seed, state, now = Date.now()) {
  const map = deriveMasteryMap(seed, state, now);
  const unlocked = map.concepts.filter((item) => item.state !== 'locked');
  if (!unlocked.length) {
    const first = map.concepts[0];
    return first ? { conceptId: first.id, name: first.name, state: first.state, mastery: first.mastery, reason: 'Start with the foundation concept first.' } : null;
  }
  const ranked = [...unlocked].sort((a, b) => {
    const pa = STATE_PRIORITY[a.state] - a.mastery;
    const pb = STATE_PRIORITY[b.state] - b.mastery;
    return pb - pa;
  });
  const pick = ranked[0];
  let reason = 'Continue building mastery on this skill.';
  if (pick.state === 'needs-revision') reason = 'Revision is due from the SM-2 schedule.';
  else if (pick.state === 'learning') reason = 'This is the next unlocked foundational skill.';
  else if (pick.state === 'practising') reason = 'More practice will move this skill to mastered.';
  else if (pick.state === 'mastered') reason = 'All unlocked skills are mastered; polish with revision.';
  return {
    conceptId: pick.id,
    name: pick.name,
    state: pick.state,
    mastery: pick.mastery,
    reason,
    nextRevisionAt: pick.nextRevisionAt,
  };
}

export function difficultyOrder(target) {
  if (target === 'simple') return ['simple', 'medium', 'complex'];
  if (target === 'complex') return ['complex', 'medium', 'simple'];
  return ['medium', 'simple', 'complex'];
}

export function targetDifficultyForState(state) {
  if (state === 'learning') return 'simple';
  if (state === 'practising' || state === 'needs-revision') return 'medium';
  if (state === 'mastered') return 'complex';
  return 'medium';
}

export function allQuizQuestions(seed) {
  const byId = new Map();
  for (const question of [...(seed.questionRecords || []), ...(seed.quizRecords || [])]) {
    if (question.type !== 'mcq') continue;
    if (question.correct === null || question.correct === undefined) continue;
    if (!Array.isArray(question.options) || question.options.length < 2) continue;
    if (!byId.has(question.id)) byId.set(question.id, question);
  }
  return [...byId.values()];
}

export function selectAdaptiveQuiz(seed, state, { count = 5, now = Date.now() } = {}) {
  const map = deriveMasteryMap(seed, state, now);
  const unlocked = map.concepts
    .filter((item) => item.state !== 'locked')
    .sort((a, b) => (STATE_PRIORITY[b.state] - b.mastery) - (STATE_PRIORITY[a.state] - a.mastery));
  const pool = allQuizQuestions(seed);
  const recent = new Set(state?.recentQuestionIds || []);
  const picked = [];
  const pickedIds = new Set();
  const usage = new Map();

  const candidatesFor = (concept, target, { allowRecent = false } = {}) => {
    const order = difficultyOrder(target);
    const conceptPool = pool.filter((q) => q.conceptId === concept.id);
    const ranked = [...conceptPool].sort((a, b) => {
      const da = order.indexOf(a.difficulty);
      const db = order.indexOf(b.difficulty);
      const ra = recent.has(a.id) && !allowRecent ? 1 : 0;
      const rb = recent.has(b.id) && !allowRecent ? 1 : 0;
      return ra - rb || da - db || a.id.localeCompare(b.id);
    });
    return ranked;
  };

  for (let round = 0; picked.length < count && unlocked.length; round += 1) {
    let added = false;
    for (const concept of unlocked) {
      if (picked.length >= count) break;
      if ((usage.get(concept.id) || 0) > round) continue;
      const target = targetDifficultyForState(concept.state);
      const ordered = candidatesFor(concept, target);
      const nextQuestion = ordered.find((q) => !pickedIds.has(q.id));
      if (!nextQuestion) continue;
      picked.push(nextQuestion);
      pickedIds.add(nextQuestion.id);
      usage.set(concept.id, (usage.get(concept.id) || 0) + 1);
      added = true;
    }
    if (!added) break;
  }

  if (picked.length < count) {
    for (const question of pool) {
      if (picked.length >= count) break;
      if (pickedIds.has(question.id)) continue;
      const stateName = map.concepts.find((c) => c.id === question.conceptId)?.state;
      if (stateName === 'locked') continue;
      picked.push(question);
      pickedIds.add(question.id);
    }
  }
  return picked;
}

export function publicQuizQuestion(seed, question, { includeAnswer = false } = {}) {
  const base = {
    id: question.id,
    type: 'mcq',
    question: question.question,
    options: question.options,
    marks: question.marks || 1,
    difficulty: question.difficulty || 'medium',
    subjectId: seed.subjectId,
    chapterId: seed.chapterId,
    chapterName: seed.chapterName,
    source: question.source || 'ITS adaptive quiz',
    conceptId: question.conceptId,
  };
  if (!includeAnswer) return base;
  return {
    ...base,
    correctIndex: question.correct,
    correct: true,
    explanation: question.explanation,
    wrongExplanations: question.wrongExplanations || {},
  };
}

export function gradeItsQuiz(seed, state, { answers = {}, questionIds = [], userId = 'guest', now = Date.now() } = {}) {
  const pool = new Map();
  for (const q of [...seed.questionRecords, ...seed.quizRecords]) {
    if (!pool.has(q.id)) pool.set(q.id, q);
  }
  const ids = (questionIds.length ? questionIds : Object.keys(answers)).filter((id) => pool.has(id));
  let nextState = cloneState(state);
  nextState.userId = userId;
  let score = 0;
  let total = 0;
  let attempted = 0;
  const review = [];
  for (const id of ids) {
    const question = pool.get(id);
    total += question.marks || 1;
    const raw = answers[id];
    const selected = Number.isInteger(raw) ? raw : (typeof raw === 'string' && raw !== '' ? Number(raw) : null);
    const hasAnswer = selected !== null && Number.isFinite(selected);
    const correct = hasAnswer && selected === question.correct;
    if (hasAnswer) attempted += 1;
    if (correct) score += question.marks || 1;
    const wrongExplanation = hasAnswer ? (question.wrongExplanations?.[String(selected)] || '') : '';
    if (hasAnswer) {
      nextState = recordAttempt(nextState, {
        conceptId: question.conceptId,
        questionId: question.id,
        correct,
        question: question.question,
        selected,
        correctIndex: question.correct,
        explanation: question.explanation,
        wrongExplanation,
        now,
      });
    }
    review.push({
      id: question.id,
      type: 'mcq',
      question: question.question,
      options: question.options,
      selected: hasAnswer ? selected : null,
      correctIndex: question.correct,
      correct,
      awarded: correct ? (question.marks || 1) : 0,
      marks: question.marks || 1,
      explanation: question.explanation,
      chapterName: seed.chapterName,
      source: question.source || 'ITS adaptive quiz',
      conceptId: question.conceptId,
    });
  }
  const questionCount = ids.length;
  const accuracy = attempted ? Math.round((review.filter((r) => r.correct).length / attempted) * 100) : 0;
  const result = {
    ok: true,
    sessionId: `its-${now}`,
    kind: 'practice',
    score,
    total,
    percentage: total ? Math.round((score / total) * 100) : 0,
    attempted,
    questionCount,
    accuracy,
    review,
    deterministic: true,
    engine: 'its',
  };
  return { result, state: nextState };
}

export function revisionQueue(seed, state, { now = Date.now(), limit = 20 } = {}) {
  const map = deriveMasteryMap(seed, state, now);
  const due = map.concepts
    .filter((item) => item.attempts > 0 && item.nextRevisionAt && new Date(item.nextRevisionAt).getTime() <= now)
    .sort((a, b) => new Date(a.nextRevisionAt).getTime() - new Date(b.nextRevisionAt).getTime());
  const neverPractised = map.concepts.filter((item) => item.state !== 'locked' && item.attempts === 0);
  const upcoming = map.concepts
    .filter((item) => item.attempts > 0 && item.nextRevisionAt && new Date(item.nextRevisionAt).getTime() > now)
    .sort((a, b) => new Date(a.nextRevisionAt).getTime() - new Date(b.nextRevisionAt).getTime());
  return {
    due: due.slice(0, limit).map((item) => ({ ...item, reason: 'SM-2 revision due' })),
    next: [...neverPractised, ...upcoming].slice(0, limit).map((item) => ({
      ...item,
      reason: item.attempts === 0 ? 'Not practised yet' : 'Scheduled next revision',
    })),
    counts: { due: due.length, next: neverPractised.length + upcoming.length },
  };
}

export function mistakeNotebook(state, { includeResolved = false } = {}) {
  const items = Array.isArray(state?.mistakeNotebook) ? state.mistakeNotebook : [];
  return (includeResolved ? items : items.filter((item) => !item.resolved))
    .map((item) => ({ ...item }))
    .sort((a, b) => new Date(b.lastWrongAt || b.createdAt).getTime() - new Date(a.lastWrongAt || a.createdAt).getTime());
}

export function buildItsFlashcards(seed, state, { now = Date.now() } = {}) {
  const map = deriveMasteryMap(seed, state, now);
  const stateById = new Map(map.concepts.map((item) => [item.id, item]));
  const cards = [];
  for (const concept of seed.concepts) {
    const mastery = stateById.get(concept.id);
    const keyPoint = concept.realLife || concept.explanation;
    cards.push({
      id: `its-fc-${concept.id}-basic`,
      mode: 'basic',
      front: `What is the key idea of ${concept.name}?`,
      back: keyPoint,
      concept: concept.name,
      difficulty: mastery?.state === 'mastered' ? 'complex' : mastery?.state === 'practising' ? 'medium' : 'simple',
      conceptId: concept.id,
      sourceId: concept.sourceId,
      mastery: mastery?.mastery ?? 0,
      state: mastery?.state || 'learning',
      due: Boolean(mastery?.nextRevisionAt && new Date(mastery.nextRevisionAt).getTime() <= now),
    });
  }
  for (const question of seed.quizRecords.slice(0, 10)) {
    if (!question.explanation) continue;
    const concept = seed.conceptById.get(question.conceptId);
    cards.push({
      id: `its-fc-${question.id}`,
      mode: 'cloze',
      front: `${question.question} (Answer: ___)`,
      back: question.options?.[question.correct] || question.explanation,
      concept: concept?.name || '',
      difficulty: question.difficulty,
      conceptId: question.conceptId,
      sourceId: question.sourceId,
      mastery: stateById.get(question.conceptId)?.mastery ?? 0,
      state: stateById.get(question.conceptId)?.state || 'learning',
    });
  }
  return cards;
}

export function buildSkillMap(seed, state, now = Date.now()) {
  const map = deriveMasteryMap(seed, state, now);
  const byId = new Map(map.concepts.map((item) => [item.id, item]));
  return {
    title: 'Real Numbers skill map',
    nodes: seed.concepts.map((concept) => {
      const item = byId.get(concept.id);
      return {
        id: concept.id,
        label: `${concept.name} (${item?.mastery ?? 0}%)`,
        group: item?.state === 'mastered' ? 'method' : item?.state === 'locked' ? 'foundation' : 'concept',
        state: item?.state || 'learning',
        mastery: item?.mastery ?? 0,
        prerequisites: concept.prerequisites,
        skillId: item?.skillId || concept.id,
      };
    }),
    edges: seed.concepts.flatMap((concept) => concept.prerequisites.map((prereq) => [prereq, concept.id])),
    concepts: map.concepts,
    averageMastery: map.average,
    next: nextBestSkill(seed, state, now),
  };
}
