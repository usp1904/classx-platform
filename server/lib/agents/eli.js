// ELI agent: deterministic age-adapted explanations. Levels adjust sentence
// length, vocabulary (jargon replaced or glossed) and example concreteness.

// [base, singular gloss, plural gloss]. A single word-boundary pass keeps
// plurals grammatical and stops one gloss from being re-matched by the next.
const GLOSSARY = [
  ['photosynthesis', 'plants making food from sunlight', 'plants making food from sunlight'],
  ['respiration', 'breathing to get energy', 'breathing to get energy'],
  ['democracy', 'everyone voting and choosing together', 'everyone voting and choosing together'],
  ['constitution', 'the rules for how a country is run', 'the rules for how countries are run'],
  ['fraction', 'a piece of a whole', 'pieces of a whole'],
  ['theorem', 'a math rule that is always true', 'math rules that are always true'],
  ['equation', 'a math sentence with an equals sign', 'math sentences with equals signs'],
  ['variable', 'a mystery number we need to find', 'mystery numbers we need to find'],
  ['polynomial', 'a math expression with x', 'math expressions with x'],
  ['trigonometry', 'measuring triangles', 'measuring triangles'],
  ['circumference', 'distance around a circle', 'distances around circles'],
  ['hypotenuse', 'the longest side of a right triangle', 'the longest sides of right triangles'],
  ['coefficient', 'the number multiplying a letter', 'the numbers multiplying letters'],
  ['denominator', 'the bottom number of a fraction', 'the bottom numbers of fractions'],
  ['numerator', 'the top number of a fraction', 'the top numbers of fractions'],
  ['exponent', 'a small raised number meaning repeated multiplication', 'small raised numbers meaning repeated multiplication'],
  ['similar triangles', 'shapes with the same angles', 'shapes with the same angles'],
  ['probability', 'how likely something is', 'how likely outcomes are'],
  ['gravity', 'the pull that brings things down', 'the pull that brings things down'],
  ['evaporation', 'water turning into steam', 'water turning into steam'],
  ['condensation', 'steam turning back into water', 'steam turning back into water'],
  ['resource', 'a useful thing from nature', 'useful things from nature'],
  ['revolution', 'a big sudden change', 'big sudden changes'],
  ['alliance', 'a promise to help each other', 'promises to help each other'],
];

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GLOSS_BY_BASE = new Map(GLOSSARY.map(([base, one, many]) => [base.toLowerCase(), { one, many }]));
const GLOSS_RE = new RegExp(`\\b(${GLOSSARY.map(([base]) => escapeRegex(base)).join('|')})s?\\b`, 'gi');

export function replaceJargon(text, mode = 'replace', replaced) {
  if (!text) return '';
  if (mode === 'keep') return String(text);
  return String(text).replace(GLOSS_RE, (match, base) => {
    const entry = GLOSS_BY_BASE.get(String(base).toLowerCase());
    if (!entry) return match;
    const plural = match.length > base.length;
    const gloss = plural ? entry.many : entry.one;
    if (replaced) replaced.add(gloss);
    if (mode === 'gloss') return `${gloss} (${match})`;
    if (mode === 'keep-gloss') return `${match} (${gloss})`;
    return gloss;
  });
}

export function simplifyEli5(text) {
  return replaceJargon(text, 'replace');
}

const LEVELS = [
  { level: 5, id: 'eli5', label: 'ELI5', maxWords: 8, jargon: 'replace' },
  { level: 10, id: 'eli10', label: 'ELI10', maxWords: 12, jargon: 'gloss' },
  { level: 15, id: 'eli15', label: 'ELI15', maxWords: 18, jargon: 'keep-gloss' },
  { level: 18, id: 'eli18', label: 'ELI18', maxWords: 25, jargon: 'keep' },
];

function splitSentences(text) {
  return String(text || '').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}

const TRAILING_STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'for',
  'with', 'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been',
  'this', 'that', 'these', 'those', 'it', 'its', 'they', 'them', 'their',
  'we', 'you', 'your', 'when', 'where', 'which', 'who', 'how', 'why',
  'because', 'while', 'if', 'then', 'so', 'than', 'into', 'about', '—', '–', '-',
]);

function capSentence(sentence, maxWords) {
  const words = sentence.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return /[.!?]$/.test(sentence) ? sentence : `${sentence.replace(/[.,;:—–-]+$/, '')}.`;
  }
  const clause = sentence.split(/,?\s+(?:and|because|which|so)\s+/i)[0];
  const clauseWords = clause.split(/\s+/).filter(Boolean);
  const trimmed = clauseWords.length > 3 && clauseWords.length < words.length ? clauseWords : words.slice(0, maxWords);
  const picked = trimmed.slice(0, maxWords);
  // Drop trailing fragments (dangling em dashes, conjunctions, prepositions) so a
  // capped sentence ends on a real word instead of "... when you.".
  while (picked.length && TRAILING_STOPWORDS.has(picked[picked.length - 1].toLowerCase())) picked.pop();
  const body = (picked.length ? picked : trimmed.slice(0, maxWords)).join(' ').replace(/[.,;:—–-]+$/, '');
  // End with '.' (not an ellipsis) so downstream sentence splitting stays sane.
  return `${body || sentence.trim().replace(/[.…]+$/, '')}.`;
}

function adaptText(text, config, replaced) {
  const t = replaceJargon(text, config.jargon, replaced);
  const sentences = splitSentences(t).map((s) => capSentence(s, config.maxWords));
  return sentences.join(' ');
}

function sentenceStats(text) {
  const sentences = splitSentences(text);
  if (!sentences.length) return { avgSentenceWords: 0, maxSentenceWords: 0 };
  const counts = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  return {
    avgSentenceWords: Math.round((counts.reduce((a, b) => a + b, 0) / counts.length) * 10) / 10,
    maxSentenceWords: Math.max(...counts),
  };
}

export function buildEli({ concepts = [] } = {}, context) {
  const selected = concepts.slice(0, 4);
  const levels = LEVELS.map((config) => {
    const replaced = new Set();
    const conceptTexts = selected.map((c) => {
      const source = [c.explanation || c.summary || c.purpose || '', c.key_points?.[0] || ''].filter(Boolean).join(' ');
      const text = adaptText(source, config, replaced);
      const stats = sentenceStats(text);
      return {
        title: c.name || c.title || 'Concept',
        text,
        example: c.real_life_example || c.real_life_application || c.key_points?.[1] || '',
        avgSentenceWords: stats.avgSentenceWords,
        maxSentenceWords: stats.maxSentenceWords,
      };
    });
    const all = conceptTexts.map((c) => c.text).join(' ');
    const stats = sentenceStats(all);
    return {
      level: config.level,
      id: config.id,
      label: config.label,
      concepts: conceptTexts,
      avgSentenceWords: stats.avgSentenceWords,
      maxSentenceWords: stats.maxSentenceWords,
      jargonReplaced: [...replaced].slice(0, 8),
    };
  });
  return {
    title: 'ELI — Explain Like I\'m…',
    levels,
    defaultLevel: context?.proficiency?.eliDefaultLevel || 'eli10',
  };
}
