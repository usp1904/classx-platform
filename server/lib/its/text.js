// Deterministic, dependency-free text helpers for the ITS retrieval layer.

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am',
  'do', 'does', 'did', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'by',
  'from', 'about', 'as', 'into', 'like', 'through', 'after', 'before',
  'between', 'and', 'or', 'but', 'if', 'then', 'than', 'that', 'this',
  'these', 'those', 'it', 'its', 'they', 'them', 'their', 'you', 'your',
  'i', 'we', 'our', 'me', 'my', 'can', 'could', 'should', 'would', 'will',
  'shall', 'may', 'might', 'please', 'explain', 'tell', 'give', 'show',
  'what', 'which', 'who', 'whom', 'when', 'where', 'why', 'how', 'define',
  'meaning', 'mean', 'question', 'answer', 'topic', 'concept',
]);

const PHRASES = [
  ['highest common factor', 'hcf'],
  ['greatest common divisor', 'hcf'],
  ['least common multiple', 'lcm'],
  ['lowest common multiple', 'lcm'],
  ['square root', 'sqrt'],
  ['real life', 'reallife'],
  ['real-life', 'reallife'],
  ['real world', 'reallife'],
  ['day to day', 'reallife'],
];

const SYNONYMS = [
  ['hcf', 'gcd'],
  ['gcd', 'hcf'],
  ['lcm', 'multiple'],
  ['sqrt', 'root'],
  ['root', 'sqrt'],
  ['prove', 'proof'],
  ['proof', 'prove'],
  ['example', 'instance'],
  ['instance', 'example'],
  ['analogy', 'reallife'],
  ['reallife', 'analogy'],
  ['revise', 'revision'],
  ['revision', 'revise'],
  ['maths', 'mathematics'],
  ['math', 'mathematics'],
];

const SYNONYM_MAP = new Map(SYNONYMS);

export function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function foldText(value) {
  return cleanText(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[×✕]/g, 'x');
}

export function stem(token) {
  let t = String(token || '');
  if (t.length <= 3) return t;
  if (t.endsWith('ies') && t.length > 4) return `${t.slice(0, -3)}y`;
  if (t.endsWith('sses')) return t.slice(0, -2);
  if (t.endsWith('ing') && t.length > 5) return t.slice(0, -3);
  if (t.endsWith('ed') && t.length > 4) return t.slice(0, -2);
  if (t.endsWith('es') && t.length > 4) return t.slice(0, -2);
  if (t.endsWith('s') && !t.endsWith('ss') && t.length > 3) return t.slice(0, -1);
  return t;
}

function rawTokens(value) {
  const folded = foldText(value);
  const matches = folded.match(/[a-z0-9\u221a\u03c0]+/g) || [];
  return matches.flatMap((token) => {
    // Keep a pure number/symbol token; split a leading square-root symbol from its radicand.
    if (token.startsWith('√') && token.length > 1) return ['sqrt', token.slice(1)];
    if (token === '√') return ['sqrt'];
    return [token];
  });
}

export function tokenize(value, { keepStop = false } = {}) {
  const tokens = rawTokens(value)
    .map(stem)
    .filter((token) => token && (keepStop || !STOP_WORDS.has(token)));
  return tokens;
}

export function queryPhraseTerms(value) {
  const folded = foldText(value);
  const terms = [];
  for (const [phrase, canonical] of PHRASES) {
    if (folded.includes(phrase)) terms.push(canonical);
  }
  return terms;
}

export function expandQueryTokens(value) {
  const base = tokenize(value);
  const phraseTerms = queryPhraseTerms(value);
  const expanded = [...new Set([...base, ...phraseTerms])];
  const synonyms = [];
  for (const term of expanded) {
    const syn = SYNONYM_MAP.get(term);
    if (syn) synonyms.push(syn);
  }
  return {
    base,
    phraseTerms,
    expanded: [...new Set([...expanded, ...synonyms])],
    synonyms: [...new Set(synonyms)],
  };
}

export function termFrequency(tokens) {
  const tf = new Map();
  for (const token of tokens) tf.set(token, (tf.get(token) || 0) + 1);
  return tf;
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[b.length];
}

export function fuzzyVocabularyMatch(token, vocabulary) {
  if (!token || token.length < 4 || vocabulary.has(token)) return null;
  const maxDistance = token.length >= 7 ? 2 : 1;
  let best = null;
  let bestDistance = Infinity;
  for (const candidate of vocabulary) {
    if (Math.abs(candidate.length - token.length) > maxDistance) continue;
    const distance = levenshtein(token, candidate);
    if (distance <= maxDistance && distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

export function slugify(value) {
  return foldText(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

export function tokenSet(value) {
  return new Set(tokenize(value));
}

export function overlapCount(a, b) {
  let count = 0;
  for (const token of a) if (b.has(token)) count += 1;
  return count;
}
