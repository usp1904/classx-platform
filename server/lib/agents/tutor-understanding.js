// Pure question understanding for the Learning Aids ask tutor.
// Determines what the user is actually asking, which authored focus item the
// question names (formula, concept, topic), and which supporting example and
// misconception belong to it. No fs/network imports so the static mock client
// can use the same deterministic fallback.

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const STOP = new Set([
  'about', 'after', 'again', 'also', 'and', 'any', 'are', 'because', 'been', 'before', 'being', 'between',
  'both', 'but', 'can', 'could', 'did', 'does', 'doing', 'done', 'for', 'from', 'had', 'has', 'have', 'here',
  'how', 'into', 'its', 'just', 'like', 'more', 'most', 'not', 'now', 'off', 'once', 'only', 'other', 'our',
  'out', 'over', 'own', 'same', 'should', 'some', 'such', 'than', 'that', 'the', 'their', 'them', 'then',
  'there', 'these', 'they', 'this', 'those', 'through', 'too', 'under', 'until', 'very', 'was', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your',
  'teach', 'teacher', 'student', 'parent', 'child', 'please', 'help', 'explain', 'tell', 'give', 'find',
  'question', 'answer', 'chapter', 'class', 'cbse', 'ncert', 'board', 'exam', 'detail', 'detailed',
  'simple', 'simply', 'easily', 'understand', 'learn', 'study', 'example', 'worked', 'step', 'steps',
  'marks', 'mark', 'question', 'ask', 'want', 'need', 'using', 'use', 'used',
]);

const INSTRUCTION_ONLY = new Set([
  'difference', 'different', 'compare', 'comparison', 'versus', 'vs', 'distinguish',
  'reason', 'reasons', 'why', 'how', 'work', 'works', 'formula', 'rule', 'method', 'solve',
  'calculate', 'compute', 'state', 'define', 'meaning', 'means', 'detail', 'details',
]);

function rawTokens(text) {
  return clean(text).toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 2);
}

function normalizeToken(word) {
  const w = clean(word).toLowerCase();
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

export function questionTokens(text) {
  return rawTokens(text)
    .filter((word) => !STOP.has(word))
    .map(normalizeToken);
}

export function tokenSet(text) {
  return new Set(questionTokens(text));
}

function unique(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const text = clean(value);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

function normalizeHistory(history = []) {
  const out = [];
  for (const item of Array.isArray(history) ? history : []) {
    if (typeof item === 'string') {
      const content = clean(item);
      if (content) out.push({ role: 'user', content });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const role = item.role === 'assistant' || item.role === 'tutor' ? 'assistant' : 'user';
    const content = clean(item.content ?? item.text ?? item.answer ?? item.question ?? '');
    if (content) out.push({ role, content });
  }
  return out;
}

export function detectMeasures(text) {
  const value = clean(text).toLowerCase();
  const measures = [];
  if (/\bcsa\b|curved surface area/.test(value)) measures.push('csa');
  if (/\btsa\b|total surface area/.test(value)) measures.push('tsa');
  if (/\blsa\b|lateral surface area/.test(value)) measures.push('lsa');
  if (/\bsurface area\b|\bsurface\b/.test(value)) measures.push('surface');
  if (/\bvolume\b|\bcapacity\b/.test(value)) measures.push('volume');
  if (/\bslant height\b/.test(value)) measures.push('slant');
  return unique(measures);
}

function formulaMatchesMeasure(row, measure) {
  const text = `${row?.name || ''} ${row?.formula || ''} ${row?.note || ''} ${row?.usage || ''} ${row?.explanation || ''}`.toLowerCase();
  if (measure === 'csa') return /\bcsa\b|curved surface/.test(text);
  if (measure === 'tsa') return /\btsa\b|total surface/.test(text);
  if (measure === 'lsa') return /\blsa\b|lateral surface/.test(text);
  if (measure === 'surface') return /\bcsa\b|\btsa\b|\blsa\b|surface/.test(text);
  if (measure === 'volume') return /\bv\b|volume/.test(text);
  if (measure === 'slant') return /slant|l\s*=/.test(text);
  return false;
}

function narrowFormulaName(name, queryTokensSet) {
  const base = clean(name).replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (!base.includes('/')) return base;
  const parts = base.split('/').map(clean).filter(Boolean);
  let best = base;
  let bestHits = -1;
  for (const part of parts) {
    const hits = [...tokenSet(part)].filter((token) => queryTokensSet.has(token)).length;
    if (hits > bestHits) {
      best = part;
      bestHits = hits;
    }
  }
  return bestHits > 0 ? best : base;
}

function formulaParts(row) {
  return clean(row?.formula || '')
    .split(/\n|;\s*/)
    .map(clean)
    .filter(Boolean);
}

function selectFormulaParts(formula, measures) {
  if (!formula) return [];
  const parts = formulaParts(formula);
  if (!parts.length) return [];
  if (!measures.length) return parts;
  const picked = parts.filter((part) => {
    const lower = part.toLowerCase();
    return measures.some((measure) => {
      if (measure === 'csa') return /\bcsa\b|curved/.test(lower);
      if (measure === 'tsa') return /\btsa\b|total/.test(lower);
      if (measure === 'lsa') return /\blsa\b|lateral/.test(lower);
      if (measure === 'volume') return /\bv\b|volume/.test(lower);
      if (measure === 'slant') return /slant|l\s*=/.test(lower);
      if (measure === 'surface') return /\bcsa\b|\btsa\b|\blsa\b|surface/.test(lower);
      return false;
    });
  });
  return picked.length ? picked : parts;
}

function conceptName(concept) {
  return clean(concept?.name || concept?.title || '');
}

function conceptCore(concept) {
  if (!concept) return '';
  return clean(
    concept.explanation
    || concept.purpose
    || concept.real_life_application
    || concept.real_life_example
    || (Array.isArray(concept.key_points) ? concept.key_points[0] : '')
    || '',
  );
}

function conceptText(concept) {
  const keyPoints = Array.isArray(concept?.key_points) ? concept.key_points.join(' ') : '';
  return [
    conceptName(concept),
    concept.explanation,
    concept.purpose,
    keyPoints,
    concept.real_life_application,
    concept.real_life_example,
    Array.isArray(concept?.day_to_day_usage) ? concept.day_to_day_usage.join(' ') : '',
  ].map(clean).filter(Boolean).join(' ');
}

function sampleText(item) {
  const solution = Array.isArray(item?.solution)
    ? item.solution.join(' ')
    : item?.solution || item?.board_mode || item?.answer_steps || '';
  return [item?.question || item?.problem, solution, item?.final_answer].map(clean).filter(Boolean).join(' ');
}

function normalizeMisconception(value) {
  if (!value) return '';
  if (typeof value === 'string') return clean(value);
  return clean(value.misconception || value.statement || value.error || value.correction || '');
}

function withArticle(name) {
  const text = clean(name).toLowerCase();
  if (!text) return '';
  if (/^(a|an|the)\b/.test(text)) return text;
  return `${/^[aeiou]/.test(text) ? 'an' : 'a'} ${text}`;
}

function formulaDisplayLabel(formula, measures) {
  if (!formula) return '';
  const name = formula.shortName;
  if (!name) return clean(formula.name);
  const hasCsa = measures.includes('csa') || measures.includes('lsa');
  const hasTsa = measures.includes('tsa');
  if (hasCsa && hasTsa) return `CSA and TSA of ${withArticle(name)}`;
  if (measures.includes('csa') || measures.includes('lsa')) return `curved surface area of ${withArticle(name)}`;
  if (hasTsa) return `total surface area of ${withArticle(name)}`;
  if (measures.includes('volume')) return `volume of ${withArticle(name)}`;
  if (measures.includes('slant')) return `slant height of ${withArticle(name)}`;
  if (measures.includes('surface')) return `surface area of ${withArticle(name)}`;
  return clean(formula.name);
}

function buildFormulaCandidates(lesson, qSet) {
  const rows = Array.isArray(lesson?.notes?.formula_sheet) && lesson.notes.formula_sheet.length
    ? lesson.notes.formula_sheet
    : (Array.isArray(lesson?.important_formulae) ? lesson.important_formulae : []);
  return rows
    .filter((row) => clean(row?.name) || clean(row?.formula))
    .map((row, index) => {
      const name = clean(row?.name) || `Formula ${index + 1}`;
      const shortName = narrowFormulaName(name, qSet);
      return {
        kind: 'formula',
        id: `formula:${index}:${shortName.toLowerCase()}`,
        name,
        shortName,
        row,
        text: [
          name,
          row?.formula,
          row?.note,
          row?.when_to_use,
          row?.explanation,
          row?.usage,
        ].map(clean).filter(Boolean).join(' '),
      };
    });
}

function buildCandidatePool({ chapter, lesson, okfTopics, qSet }) {
  const candidates = [];
  for (const formula of buildFormulaCandidates(lesson, qSet)) candidates.push(formula);

  for (const concept of Array.isArray(lesson?.concepts) ? lesson.concepts : []) {
    const name = conceptName(concept);
    if (!name) continue;
    candidates.push({
      kind: 'concept',
      id: `concept:${name.toLowerCase()}`,
      name,
      shortName: name,
      concept,
      text: conceptText(concept),
    });
  }

  for (const topic of Array.isArray(okfTopics) ? okfTopics : []) {
    const name = clean(topic?.name || topic?.topic || '');
    if (!name) continue;
    candidates.push({
      kind: 'topic',
      id: `topic:${clean(topic?.id) || name.toLowerCase()}`,
      name,
      shortName: name,
      topic,
      text: [name, topic?.difficulty, Array.isArray(topic?.tags) ? topic.tags.join(' ') : ''].map(clean).filter(Boolean).join(' '),
    });
  }

  const chapterName = clean(chapter?.name);
  if (chapterName) {
    candidates.push({
      kind: 'chapter',
      id: `chapter:${clean(chapter?.id) || chapterName.toLowerCase()}`,
      name: chapterName,
      shortName: chapterName,
      text: [chapterName, chapter?.summary].map(clean).filter(Boolean).join(' '),
    });
  }
  return candidates;
}

function candidateScore({ candidate, qSet, focusLower, measures }) {
  const name = clean(candidate.shortName || candidate.name).toLowerCase();
  const nameTokens = tokenSet(name);
  const nameHits = [...qSet].filter((token) => nameTokens.has(token)).length;
  const phraseHit = name.length >= 3 && focusLower.includes(name);
  const textTokens = tokenSet(candidate.text || '');
  const textHits = [...qSet].filter((token) => textTokens.has(token)).length;
  const nameCoverage = nameTokens.size ? nameHits / nameTokens.size : 0;
  let score = nameHits * 5 + nameCoverage * 10 + (phraseHit ? 10 : 0) + Math.min(textHits, 6) * 0.8;
  if (candidate.kind === 'formula') {
    score += 0.5 + (nameCoverage === 1 ? 5 : 0);
    if (measures.length) {
      const matched = measures.filter((measure) => formulaMatchesMeasure(candidate.row, measure)).length;
      score += matched * 4;
    }
  }
  if (candidate.kind === 'concept' && nameHits === 0 && !phraseHit && textHits === 0) score = 0;
  if (candidate.kind === 'topic' && nameHits === 0 && !phraseHit) score *= 0.6;
  if (candidate.kind === 'chapter' && nameHits === 0 && !phraseHit) score *= 0.3;
  return { score, nameHits, phraseHit, textHits };
}

function pickExamples({ lesson, focusTokens, qSet, focusName }) {
  const pool = [];
  for (const item of Array.isArray(lesson?.worked_examples) ? lesson.worked_examples : []) {
    pool.push({
      source: 'worked-example',
      title: clean(item?.topic || item?.title || 'Worked example'),
      problem: clean(item?.problem || item?.question || ''),
      solution: Array.isArray(item?.solution) ? item.solution.map(clean).filter(Boolean)
        : Array.isArray(item?.board_mode) ? item.board_mode.map(clean).filter(Boolean) : [],
      finalAnswer: clean(item?.final_answer || ''),
      text: sampleText(item),
    });
  }
  for (const group of Object.values(lesson?.exercises || {})) {
    for (const item of Array.isArray(group?.problems) ? group.problems : []) {
      pool.push({
        source: 'exercise',
        title: clean(group?.title || item?.id || 'Exercise'),
        problem: clean(item?.question || ''),
        solution: Array.isArray(item?.solution) ? item.solution.map(clean).filter(Boolean) : [],
        finalAnswer: clean(item?.final_answer || ''),
        text: sampleText(item),
      });
    }
  }
  if (!pool.length) return [];
  const focusLower = clean(focusName).toLowerCase();
  return pool
    .map((item, index) => {
      const textTokens = tokenSet(`${item.title} ${item.text}`);
      const focusHits = [...focusTokens].filter((token) => textTokens.has(token)).length;
      const queryHits = [...qSet].filter((token) => textTokens.has(token)).length;
      const phraseHit = focusLower.length >= 4 && clean(`${item.title} ${item.problem}`).toLowerCase().includes(focusLower);
      return { ...item, index, score: focusHits * 3 + queryHits + (phraseHit ? 4 : 0) };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .filter((item) => item.score > 0);
}

function pickMisconception({ lesson, focusTokens, qSet, formula }) {
  const pool = [
    ...(Array.isArray(lesson?.common_misconceptions) ? lesson.common_misconceptions : []),
    ...(Array.isArray(lesson?.misconceptions) ? lesson.misconceptions : []),
  ].map(normalizeMisconception).filter(Boolean);
  const scored = unique(pool)
    .map((text, index) => {
      const textTokens = tokenSet(text);
      const focusHits = [...focusTokens].filter((token) => textTokens.has(token)).length;
      const queryHits = [...qSet].filter((token) => textTokens.has(token)).length;
      return { text, index, score: focusHits * 2 + queryHits };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .filter((item) => item.score > 0);
  if (scored.length) return scored[0].text;
  if (formula?.note) return `Do not ignore the condition attached to the formula: ${formula.note}`;
  return '';
}

function resolveFocus({ question, prior, chapter, lesson, okfTopics }) {
  const history = normalizeHistory(prior);
  const priorUser = history.filter((message) => message.role === 'user').map((message) => message.content).join(' ');
  const focusText = [question, priorUser].filter(Boolean).join(' ');
  const qSet = tokenSet(focusText);
  const focusLower = clean(focusText).toLowerCase();
  const measures = detectMeasures(focusText);
  const candidates = buildCandidatePool({ chapter, lesson, okfTopics, qSet });
  const ranked = candidates
    .map((candidate) => ({ candidate, ...candidateScore({ candidate, qSet, focusLower, measures }) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.candidate.kind === 'formula') - Number(a.candidate.kind === 'formula'));

  const winner = ranked[0]?.candidate || candidates.find((candidate) => candidate.kind === 'chapter') || null;
  const formula = winner?.kind === 'formula' ? winner : null;
  const concepts = (Array.isArray(lesson?.concepts) ? lesson.concepts : []).map((concept) => ({
    concept,
    name: conceptName(concept),
    text: conceptText(concept),
  }));
  const concept = winner?.kind === 'concept'
    ? winner.concept
    : concepts
      .map((entry) => {
        const tokens = tokenSet(entry.text);
        const score = [...qSet].filter((token) => tokens.has(token)).length
          + (formula ? [...tokenSet(formula.name)].filter((token) => tokens.has(token)).length * 2 : 0);
        return { ...entry, score };
      })
      .sort((a, b) => b.score - a.score)[0]?.concept || null;

  const focusName = formula
    ? (formulaDisplayLabel(formula, measures) || formula.shortName || formula.name)
    : clean(winner?.name) || clean(chapter?.name) || 'this topic';
  const focusTokens = unique([
    ...tokenSet(focusName),
    ...(formula ? [...tokenSet(formula.name)] : []),
    ...(winner?.kind === 'concept' ? [...tokenSet(winner.name)] : []),
  ]);
  const focusSet = new Set(focusTokens);
  const examples = pickExamples({ lesson, focusTokens: focusSet, qSet, focusName });
  const worked = examples[0] || null;
  const misconception = pickMisconception({ lesson, focusTokens: focusSet, qSet, formula: formula?.row || null });
  const selectedFormulaParts = selectFormulaParts(formula?.row || null, measures);

  return {
    kind: winner?.kind || 'chapter',
    name: clean(winner?.name) || clean(chapter?.name) || '',
    formula: formula?.row || null,
    formulaName: formula?.name || '',
    formulaShortName: formula?.shortName || '',
    formulaParts: selectedFormulaParts,
    concept,
    focusName,
    measures,
    worked,
    examples: examples.slice(0, 4),
    misconception,
    ranking: ranked.slice(0, 4).map((entry) => ({ kind: entry.candidate.kind, name: entry.candidate.name, score: Math.round(entry.score * 10) / 10 })),
  };
}

function detectIntent({ question, persona, history }) {
  const q = clean(question).toLowerCase();
  if (/difference|different|compare|comparison|versus|\bvs\b|distinguish|between .+ and /.test(q)) return 'compare';
  if (/\bwhy\b|reason|proof|prove|derive|justify|how does .* work|how do .* work/.test(q)) return 'why';
  if (/\bhow (do|can|should|to)\b|\bhow to\b|steps|method|procedure|solve|find|calculate|compute|work out/.test(q)) return 'how';
  if (/board|cbse|exam|marks|marking|question paper|score full|write .*answer/.test(q)) return 'exam';
  if (/mistake|misconception|confus|trap|wrong|error/.test(q)) return 'mistake';
  if (/example|illustrate|sample|demonstrate/.test(q)) return 'example';
  if (/summary|overview|what is this chapter|about this chapter|revise/.test(q)) return 'overview';
  if (/^what is|^define|meaning of|state the|definition/.test(q)) return 'define';
  if (persona === 'parent' && /help|support|home|understand/.test(q)) return 'parent-help';
  if (persona === 'teacher' && /teach|lesson|class/.test(q)) return 'teach';
  return history.some((message) => message.role === 'user') ? 'follow-up' : 'explain';
}

function detectDepth(question, persona) {
  const q = clean(question).toLowerCase();
  if (/eli5|like i.?m 5|five[- ]year|class [1-5]\b/.test(q)) return 'eli5';
  if (/jee|neet|olympiad|competitive|shortcut|trick|advanced/.test(q)) return 'competitive';
  if (/board|cbse|exam|marks|marking|question paper/.test(q)) return 'board';
  if (/simple|easy|slow|beginner|basic/.test(q)) return 'simple';
  if (persona === 'parent') return 'simple';
  return 'standard';
}

function detectMarks(question) {
  const match = clean(question).match(/\b(\d+)\s*(?:-|\s)?marks?\b/i) || clean(question).match(/\b(\d+)-mark\b/i);
  const value = match ? Number(match[1]) : null;
  return Number.isFinite(value) && value > 0 && value <= 20 ? value : null;
}

export function analyzeTutorQuestion({
  question = '',
  persona = 'student',
  prior = [],
  chapter = {},
  lesson = null,
  okfTopics = [],
  aidSpec = null,
} = {}) {
  const history = normalizeHistory(prior);
  const followUp = history.some((message) => message.role === 'user');
  const activePersona = ['student', 'teacher', 'parent'].includes(persona) ? persona : 'student';
  const intent = detectIntent({ question, persona: activePersona, history });
  const focus = resolveFocus({ question, prior: history, chapter, lesson, okfTopics });
  const marks = detectMarks(question);
  const depth = detectDepth(question, activePersona);
  return {
    question: clean(question),
    persona: activePersona,
    aidId: clean(aidSpec?.id || 'tutormode'),
    aidGoal: clean(aidSpec?.goal || ''),
    intent,
    depth,
    marks,
    followUp,
    focus,
    focusLabel: focus.focusName,
    measures: focus.measures,
    wantsSteps: ['how', 'why', 'teach', 'exam', 'mistake'].includes(intent) || !followUp,
    wantsExample: ['example', 'how', 'teach'].includes(intent) || /example|illustrat|worked|solve/.test(clean(question).toLowerCase()),
    wantsComparison: intent === 'compare',
    history,
    priorUser: history.filter((message) => message.role === 'user').map((message) => message.content),
  };
}

export const __test = {
  STOP,
  INSTRUCTION_ONLY,
  rawTokens,
  normalizeToken,
  formulaParts,
  selectFormulaParts,
  detectMarks,
  detectIntent,
  detectDepth,
  normalizeHistory,
  conceptName,
  conceptCore,
  conceptText,
  narrowFormulaName,
  withArticle,
};
