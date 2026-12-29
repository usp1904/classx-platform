const LAYER_KEYS = ['coreIntuition', 'boardAnswer', 'competitiveBridge', 'examinersTrap'];
const PLACEHOLDER = 'Insufficient grounded support for this section.';

const CITATION_RE = /\[(S(\d+)|chunk:([^\]]+)|source:([^\]]+))\]/gi;

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'by',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'it', 'its', 'this', 'that',
  'these', 'those', 'as', 'from', 'into', 'under', 'between', 'about', 'also',
  'can', 'could', 'should', 'would', 'may', 'might', 'must', 'will', 'shall',
  'not', 'no', 'if', 'then', 'than', 'there', 'their', 'them', 'they', 'you',
  'your', 'our', 'we', 'me', 'my', 'one', 'two', 'three', 'like', 'such',
  'using', 'used', 'use', 'make', 'makes', 'made', 'give', 'gives', 'given',
  'show', 'shows', 'shown', 'state', 'states', 'stated', 'write', 'writes',
  'explain', 'explains', 'describe', 'describes', 'think', 'imagine', 'picture',
  'everyday', 'simple', 'example', 'examples', 'clearly', 'qualifying',
  'condition', 'conditions', 'conclude', 'including', 'involving', 'related',
  'avoid', 'omitting', 'correct', 'answer', 'question', 'chapter', 'class',
  'board', 'exam', 'marks', 'mark', 'marking', 'scheme', 'foundation', 'bridge',
  'jee', 'neet', 'upsc', 'dsc', 'main', 'cbse', 'ncert', 'sqp', 'textbook',
  'exemplar', 'activity', 'exercise', 'section', 'support', 'grounded',
]);

function contentTerms(text) {
  const terms = String(text || '')
    .replace(CITATION_RE, ' ')
    .toLowerCase()
    .match(/[a-z0-9]+(?:[-'][a-z0-9]+)*/g) || [];
  return terms.filter((term) => {
    if (term.length < 3) return /^[0-9]+$/.test(term);
    return !STOP_WORDS.has(term);
  });
}

function chunkId(chunk) {
  return String(chunk?.id || chunk?.chunkId || '').trim();
}

function splitSentences(line) {
  const text = String(line || '').trim();
  if (!text) return [];
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9*"'(])/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function citationTargets(sentence) {
  const matches = String(sentence || '').matchAll(CITATION_RE);
  const ids = [];
  let hasCitation = false;
  for (const match of matches) {
    hasCitation = true;
    if (match[2]) ids.push({ kind: 'source-index', index: Number(match[2]) });
    else if (match[3]) ids.push({ kind: 'chunk', id: match[3].trim() });
    else if (match[4]) ids.push({ kind: 'chunk', id: match[4].trim() });
  }
  return { hasCitation, ids };
}

function isValidCitation(target, citationIds, citationChunks) {
  if (target.kind === 'chunk') return citationIds.has(target.id);
  const chunk = citationChunks[target.index - 1];
  return Boolean(chunk && citationIds.has(chunkId(chunk)));
}

function groundingContext({ groundingChunks = [], citationChunks = [], minMatchedTerms = 1 } = {}) {
  return {
    minMatchedTerms: Math.max(1, Number(minMatchedTerms) || 1),
    groundingTerms: new Set(
      (Array.isArray(groundingChunks) ? groundingChunks : [])
        .flatMap((chunk) => contentTerms(`${chunk?.title || ''} ${chunk?.text || chunk?.content || ''}`)),
    ),
    citationIds: new Set(
      (Array.isArray(citationChunks) ? citationChunks : []).map(chunkId).filter(Boolean),
    ),
    citationChunks: Array.isArray(citationChunks) ? citationChunks : [],
  };
}

function verifyText(value, { context, layer = null } = {}) {
  const original = String(value || '');
  const keptLines = [];
  const dropped = [];
  const invalidCitations = [];
  let checkedClaims = 0;
  let supportedClaims = 0;

  for (const line of original.split(/\r?\n/)) {
    const keptSentences = [];
    for (const sentence of splitSentences(line)) {
      checkedClaims += 1;
      const { hasCitation, ids } = citationTargets(sentence);
      const invalid = ids.filter((target) => !isValidCitation(target, context.citationIds, context.citationChunks));

      if (invalid.length > 0) {
        invalidCitations.push(...invalid.map((target) => target.id || `S${target.index}`));
        dropped.push({ layer, reason: 'invalid-citation' });
        continue;
      }

      if (hasCitation) {
        supportedClaims += 1;
        keptSentences.push(sentence);
        continue;
      }

      const terms = contentTerms(sentence);
      const matched = terms.filter((term) => context.groundingTerms.has(term));
      const required = Math.min(context.minMatchedTerms || 1, Math.max(1, terms.length));
      if (!context.groundingTerms.size || terms.length === 0 || matched.length >= required) {
        supportedClaims += 1;
        keptSentences.push(sentence);
      } else {
        dropped.push({ layer, reason: 'no-grounding-overlap' });
      }
    }
    if (keptSentences.length > 0) keptLines.push(keptSentences.join(' '));
  }

  return {
    text: keptLines.join('\n').trim(),
    dropped,
    invalidCitations,
    checkedClaims,
    supportedClaims,
  };
}

function aggregateValidation({ dropped = [], invalidCitations = [], checkedClaims = 0, supportedClaims = 0 } = {}) {
  return {
    ok: dropped.length === 0,
    checkedClaims,
    supportedClaims,
    droppedClaims: dropped.length,
    invalidCitations: [...new Set(invalidCitations)],
    droppedByReason: dropped.reduce((counts, item) => {
      counts[item.reason] = (counts[item.reason] || 0) + 1;
      return counts;
    }, {}),
  };
}

export function verifyGroundedText(value, { groundingChunks = [], citationChunks = [], minMatchedTerms = 1 } = {}) {
  const result = verifyText(value, { context: groundingContext({ groundingChunks, citationChunks, minMatchedTerms }) });
  return {
    text: result.text,
    validation: aggregateValidation(result),
  };
}

export function verifyGroundedLayers(layers, { groundingChunks = [], citationChunks = [] } = {}) {
  const output = {};
  const dropped = [];
  const invalidCitations = [];
  let checkedClaims = 0;
  let supportedClaims = 0;
  const context = groundingContext({ groundingChunks, citationChunks });

  for (const key of LAYER_KEYS) {
    const original = String(layers?.[key] || '');
    if (!original.trim()) {
      output[key] = original;
      continue;
    }

    const result = verifyText(original, { context, layer: key });
    output[key] = result.text || PLACEHOLDER;
    dropped.push(...result.dropped);
    invalidCitations.push(...result.invalidCitations);
    checkedClaims += result.checkedClaims;
    supportedClaims += result.supportedClaims;
  }

  return {
    layers: output,
    validation: aggregateValidation({ dropped, invalidCitations, checkedClaims, supportedClaims }),
  };
}
