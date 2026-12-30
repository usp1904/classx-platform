import { subjects, getLesson } from './data.js';
import { findClosestVocabularyTerm } from './fuzzy-match.js';

const STOP = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'by',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'what', 'why', 'how', 'when',
  'where', 'who', 'which', 'explain', 'describe', 'state', 'find', 'calculate', 'solve',
  'show', 'that', 'this', 'these', 'those', 'also', 'from', 'into', 'under', 'between',
  'does', 'did', 'discuss', 'significance', 'about', 'its', 'can', 'do', 'has', 'have',
  'had', 'not', 'no', 'if', 'then', 'than', 'their', 'them', 'they', 'you', 'your',
  'our', 'we', 'me', 'my', 'write', 'name', 'give', 'mention', 'differentiate',
  'compare', 'define', 'derive', 'distinguish', 'list', 'prove', 'justify', 'evaluate',
  'analyze', 'analyse', 'structure', 'step', 'steps', 'answer', 'question', 'chapter',
  'class', 'cbse', 'board', 'exam', 'please', 'help', 'tell', 'know', 'need', 'want',
  'complete', 'learning', 'module', 'concept', 'concepts', 'principle', 'process',
  'happens', 'happen', 'added', 'add', 'activity', 'used', 'use', 'form', 'formed',
  'made', 'make', 'called', 'occurs', 'occur', 'type', 'types', 'main', 'important',
  'clear', 'clearly', 'brief', 'briefly', 'short', 'detailed', 'detail', 'details',
  'simple', 'simply', 'easy', 'easily', 'concise', 'pointwise', 'stepwise',
  'statement', 'proof', 'outline', 'summary', 'overview', 'example', 'examples',
  'explanation', 'definition', 'meaning', 'meant', 'note', 'notes', 'point', 'points',
  'word', 'words', 'term', 'terms', 'language', 'format', 'formation', 'diagram',
  'determine', 'identify', 'choose', 'select', 'draw', 'label', 'mark',
  'summarize', 'summarise', 'illustrate', 'demonstrate', 'obtain', 'compute',
  'express', 'verify', 'elaborate', 'according', 'ncert', 'textbook', 'syllabus',
  'marks', 'exercise',
]);

const MIN_ROUTE_SCORE = 3.2;
const MAX_TOKEN_WEIGHT = 6.5;

const CHAPTER_ALIASES = {
  'real-numbers': ['hcf', 'lcm', 'euclid division', 'irrational', 'prime factorisation', 'decimal expansion'],
  'polynomials': ['zeroes of polynomial', 'quadratic polynomial', 'degree of polynomial'],
  'pair-of-linear-equations': ['linear equations', 'substitution method', 'elimination method', 'graphical method'],
  'quadratic-equations': ['quadratic formula', 'discriminant', 'roots of quadratic', 'factorisation'],
  'arithmetic-progressions': ['ap', 'nth term', 'sum of first n terms', 'common difference'],
  'triangles': ['similar triangles', 'basic proportionality', 'thales theorem', 'bpt', 'similarity'],
  'coordinate-geometry': ['distance formula', 'section formula', 'midpoint formula', 'coordinate plane'],
  'introduction-to-trigonometry': ['trigonometric ratios', 'sin cos tan', 'trigonometry ratios', 'trigonometric identities'],
  'some-applications-of-trigonometry': ['height and distance', 'angle of elevation', 'angle of depression'],
  'circles': ['tangent', 'secant', 'chord', 'circle theorems'],
  'areas-related-to-circles': ['area of sector', 'area of segment', 'sector', 'segment'],
  'surface-areas-and-volumes': ['surface area', 'volume', 'frustum', 'cylinder', 'cone', 'sphere', 'hemisphere'],
  'statistics': ['mean', 'median', 'mode', 'grouped data', 'frequency distribution'],
  'probability': ['probability', 'dice', 'cards', 'coin toss'],
  'life-processes': ['photosynthesis', 'nutrition', 'digestion', 'respiration', 'circulation', 'excretion', 'transpiration', 'digestive system', 'nephron'],
  'control-and-coordination': ['reflex arc', 'neuron', 'synapse', 'brain', 'hormones', 'nervous system'],
  'how-do-organisms-reproduce': ['reproduction', 'fertilisation', 'pollination', 'puberty', 'contraception', 'menstruation'],
  'heredity-and-evolution': ['heredity', 'evolution', 'mendel', 'dihybrid', 'monohybrid', 'punnett square', 'natural selection'],
  'light-reflection-and-refraction': ['reflection', 'refraction', 'mirror', 'lens', 'convex lens', 'concave mirror', 'focal length'],
  'human-eye-and-colourful-world': ['human eye', 'myopia', 'hypermetropia', 'presbyopia', 'scattering', 'rainbow'],
  'electricity': ['ohm law', 'resistance', 'electric current', 'potential difference', 'series circuit', 'parallel circuit', 'electric power'],
  'magnetic-effects-of-electric-current': ['magnetic field', 'solenoid', 'electric motor', 'electromagnetic induction', 'generator', 'fleming rule'],
  'chemical-reactions-and-equations': ['chemical reaction', 'balancing equation', 'oxidation', 'reduction', 'redox', 'corrosion', 'rancidity'],
  'acids-bases-and-salts': ['acid', 'base', 'salt', 'ph scale', 'neutralisation', 'indicator', 'bleaching powder', 'baking soda'],
  'metals-and-non-metals': ['metal', 'non metal', 'ionic bond', 'reactivity series', 'alloy', 'ores', 'metallurgy'],
  'carbon-and-its-compounds': ['carbon', 'covalent bond', 'hydrocarbon', 'alkane', 'alkene', 'alcohol', 'carboxylic acid', 'soap', 'detergent'],
  'formal-letter': ['letter to the editor', 'letter to editor', 'editor letter', 'formal letter', 'complaint letter', 'enquiry letter', 'letter writing'],
  'analytical-paragraph': ['paragraph writing', 'analytical paragraph'],
  'creative-writing': ['story writing', 'descriptive writing', 'creative writing'],
  'reading-comprehension-factual-literary-discursive': ['unseen passage', 'reading comprehension', 'comprehension passage'],
  'case-based-passages': ['case study passage', 'case based passage', 'case-based passage'],
  'first-flight-prose': ['first flight prose', 'letter to god', 'nelson mandela', 'glimpses of india'],
  'first-flight-poetry': ['first flight poetry', 'dust of snow', 'fire and ice', 'the ball poem'],
  'footprints-without-feet-supplementary': ['footprints without feet', 'supplementary reader', 'a triumph of surgery'],
  'nationalism-in-india': ['non cooperation', 'non-cooperation', 'satyagraha', 'civil disobedience', 'khilafat', 'dandi march', 'quit india'],
  'the-rise-of-nationalism-in-europe': ['rise of nationalism', 'french revolution', 'nationalism in europe', 'sorrieu'],
  'the-making-of-a-global-world': ['global world', 'silk route', 'columbus', 'conquest of america', 'smallpox'],
  'power-sharing': ['power sharing', 'belgium', 'sri lanka', 'majoritarianism'],
  'federalism': ['federalism', 'union list', 'state list', 'concurrent list', 'seventh schedule'],
  'gender-religion-and-caste': ['gender', 'religion', 'caste', 'secular state', 'communalism'],
  'outcomes-of-democracy': ['democracy', 'social diversity', 'accountable government', 'transparency'],
  'resources-and-development': ['resources', 'soil erosion', 'soil conservation', 'contour ploughing', 'terrace farming'],
  'agriculture': ['agriculture', 'kharif', 'rabi', 'rice', 'wheat', 'cropping pattern'],
  'minerals-and-energy-resources': ['minerals', 'energy resources', 'solar energy', 'conventional energy', 'non conventional energy', 'coal', 'petroleum'],
  'money-and-credit': ['money', 'credit', 'rbi', 'reserve bank', 'banking', 'loan', 'currency'],
  'globalisation-and-the-indian-economy': ['globalisation', 'globalization', 'mnc', 'multinational', 'liberalisation', 'trade'],
  'sectors-of-the-indian-economy': ['primary sector', 'secondary sector', 'tertiary sector', 'unemployment', 'mgnrega', 'underemployment'],
  'development': ['development', 'human development index', 'per capita income', 'sustainable development'],
  'consumer-rights': ['consumer rights', 'consumer protection', 'consumer court', 'copra', 'right to information'],
};

const FOLLOW_UP_RE = /^(why|how|explain|example|simpler|simple|more|give|what|show|continue|next|hint|quiz)\b/i;

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

function stem(word) {
  const w = String(word || '').toLowerCase();
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(?:sses|xes|zes|ches|shes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function tokenize(text, { keepStop = false } = {}) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1 && (keepStop || !STOP.has(word)))
    .map(stem);
}

function normalizeKey(text) {
  return tokenize(text).join(' ');
}

function buildIndex() {
  const docs = [];
  const surfaceTokens = new Set();
  const surfaceByStem = new Map();
  for (const subject of subjects || []) {
    for (const chapter of subject.chapters || []) {
      const lesson = getLesson(subject.id, chapter.id);
      const fields = [
        [chapter.name, 6],
        [String(chapter.id || '').replace(/-/g, ' '), 4],
        ...(chapter.topics || []).map((topic) => [typeof topic === 'string' ? topic : topic?.name || topic?.topic || '', 4]),
        ...(CHAPTER_ALIASES[chapter.id] || []).map((alias) => [alias, 5]),
      ];
      if (lesson) {
        fields.push([lesson.title, 3], [lesson.summary, 1.2]);
        for (const concept of lesson.concepts || []) {
          fields.push([concept?.name || concept?.title || '', 4]);
          if (Array.isArray(concept?.key_points)) fields.push([concept.key_points.join(' '), 1.5]);
          if (concept?.real_life_example) fields.push([concept.real_life_example, 3]);
          if (concept?.explanation) fields.push([String(concept.explanation).slice(0, 700), 0.7]);
        }
        for (const misconception of lesson.common_misconceptions || []) {
          fields.push([typeof misconception === 'string' ? misconception : misconception?.misconception || misconception?.text || '', 1.5]);
        }
        for (const worked of lesson.worked_examples || []) fields.push([worked?.topic || '', 2.5]);
        for (const section of lesson.notes?.sections || []) fields.push([section?.title || '', 2]);
        for (const formula of lesson.formula_sheet || []) fields.push([formula?.name || formula?.title || '', 2.5]);
      }
      const weights = new Map();
      const phrases = [];
      for (const [raw, weight] of fields) {
        const text = clean(raw);
        if (!text) continue;
        for (const word of text.match(/[A-Za-z0-9]+/g) || []) {
          const lowerWord = word.toLowerCase();
          surfaceTokens.add(lowerWord);
          const wordStem = stem(lowerWord);
          const prior = surfaceByStem.get(wordStem);
          if (!prior || weight > prior.weight) surfaceByStem.set(wordStem, { form: lowerWord, weight });
        }
        const phrase = normalizeKey(text);
        if (phrase && phrase.includes(' ')) phrases.push({ phrase, weight });
        for (const token of tokenize(text)) {
          const prior = weights.get(token) || 0;
          const updated = prior ? Math.max(prior, weight) + Math.min(prior, weight) * 0.1 : weight;
          weights.set(token, Math.min(MAX_TOKEN_WEIGHT, updated));
        }
      }
      const titleKeys = new Set(
        [chapter.name, String(chapter.id || '').replace(/-/g, ' ')]
          .map((value) => normalizeKey(value))
          .filter(Boolean),
      );
      docs.push({
        subjectId: subject.id,
        chapterId: chapter.id,
        chapterName: chapter.name,
        titleKeys,
        weights,
        phrases: [...new Map(phrases.map((entry) => [entry.phrase, entry])).values()],
      });
    }
  }
  const df = new Map();
  for (const doc of docs) {
    for (const token of doc.weights.keys()) df.set(token, (df.get(token) || 0) + 1);
  }
  const total = Math.max(1, docs.length);
  const idf = new Map();
  for (const [token, count] of df) idf.set(token, Math.log((total + 1) / (count + 1)) + 1);
  for (const doc of docs) {
    doc.weights = new Map([...doc.weights].map(([token, weight]) => [token, weight * (idf.get(token) || 1)]));
  }
  const vocabulary = new Set();
  for (const doc of docs) {
    for (const token of doc.weights.keys()) vocabulary.add(token);
  }
  return {
    docs,
    byKey: new Map(docs.map((doc) => [`${doc.subjectId}:${doc.chapterId}`, doc])),
    vocabulary,
    surfaceTokens,
    surfaceByStem,
  };
}

function getRoutingIndex() {
  if (!cachedIndex) cachedIndex = buildIndex();
  return cachedIndex;
}

let cachedIndex = null;

const TYPO_PROTECTED_TERMS = new Set([
  'jee', 'neet', 'upsc', 'dsc', 'cbse', 'icse', 'olympiad', 'competitive',
]);

function commonPrefixLength(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  let i = 0;
  while (i < left.length && i < right.length && left[i] === right[i]) i += 1;
  return i;
}

export function normalizeQueryTypos(text) {
  const value = clean(text);
  if (!value) return '';
  const index = getRoutingIndex();
  return value.replace(/[A-Za-z]+/g, (word) => {
    const lowerWord = word.toLowerCase();
    // Never rewrite exam names/acronyms: they are legitimate out-of-corpus
    // terms (NEET/JEE/UPSC/DSC) and intent patterns match on them verbatim.
    if (TYPO_PROTECTED_TERMS.has(lowerWord)) return word;
    if (word.length >= 2 && word === word.toUpperCase()) return word;
    if (index.surfaceTokens.has(lowerWord)) return word;
    const wordStem = stem(lowerWord);
    if (index.vocabulary.has(wordStem)) return word;
    const match = findClosestVocabularyTerm(wordStem, index.vocabulary);
    if (!match) return word;
    // A distance-1 neighbour sharing only the first letter is usually a
    // different legitimate word (beaker -> breaker), not a typo. Require a
    // shared prefix of at least 2 so real misspellings (traingles,
    // pythagorus) still canonicalise while distinct words survive intact.
    if (commonPrefixLength(wordStem, match) < 2) return word;
    return index.surfaceByStem.get(match)?.form || match;
  });
}

function scoreDoc(doc, query, tokens = tokenize(query)) {
  if (!tokens.length) return { score: 0, matched: 0 };
  const querySet = new Set(tokens);
  let score = 0;
  let matched = 0;
  for (const token of querySet) {
    const weight = doc.weights.get(token) || 0;
    if (weight > 0) {
      matched += 1;
      score += Math.min(4.5, weight);
    }
  }
  if (matched) score += (matched / querySet.size) * 2;
  const queryKey = tokens.join(' ');
  if (doc.titleKeys?.has(queryKey)) score += 12;
  const normalizedQuery = ` ${queryKey} `;
  let phraseBonus = 0;
  for (const { phrase, weight } of doc.phrases) {
    if (phrase.length >= 4 && normalizedQuery.includes(` ${phrase} `)) {
      phraseBonus = Math.max(phraseBonus, weight * 1.5);
    }
  }
  return { score: Math.round((score + phraseBonus) * 100) / 100, matched };
}

export function resetQuestionRoutingCache() {
  cachedIndex = null;
}

export function routeQuestionToChapter(question, { subjectId, chapterId, history = [] } = {}) {
  const index = getRoutingIndex();
  const rawQuestion = clean(question);
  if (!rawQuestion) return null;
  const priorUser = [...(Array.isArray(history) ? history : [])]
    .reverse()
    .find((message) => {
      if (typeof message === 'string') return Boolean(clean(message));
      return message && (message.role === 'user' || !message.role) && clean(message.content || message.text);
    });
  const priorText = priorUser ? clean(typeof priorUser === 'string' ? priorUser : priorUser.content || priorUser.text) : '';
  const isShortFollowUp = tokenize(rawQuestion).length <= 4 && FOLLOW_UP_RE.test(rawQuestion);
  const effectiveQuestion = isShortFollowUp && priorText ? `${priorText} ${rawQuestion}` : rawQuestion;
  const queryTokens = tokenize(effectiveQuestion);
  if (!queryTokens.length) return null;
  const canonicalTokens = queryTokens.map((token) => (
    findClosestVocabularyTerm(token, index.vocabulary) || token
  ));

  let best = null;
  for (const doc of index.docs) {
    const scored = scoreDoc(doc, effectiveQuestion, canonicalTokens);
    if (!best || scored.score > best.score) best = { ...doc, ...scored };
  }
  if (!best || best.score < MIN_ROUTE_SCORE) return null;

  const explicit = subjectId && chapterId
    ? index.byKey.get(`${subjectId}:${chapterId}`)
    : null;
  if (subjectId && chapterId && !explicit) return null;
  if (explicit) {
    const explicitScore = scoreDoc(explicit, effectiveQuestion, canonicalTokens).score;
    if (explicitScore >= MIN_ROUTE_SCORE && best.score < explicitScore * 1.15) {
      return {
        subjectId: explicit.subjectId,
        chapterId: explicit.chapterId,
        chapterName: explicit.chapterName,
        score: explicitScore,
        switched: false,
        source: 'selected-context',
      };
    }
  }
  return {
    subjectId: best.subjectId,
    chapterId: best.chapterId,
    chapterName: best.chapterName,
    score: best.score,
    switched: Boolean(explicit && (explicit.subjectId !== best.subjectId || explicit.chapterId !== best.chapterId)),
    source: 'curriculum-router',
  };
}
