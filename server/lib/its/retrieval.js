// Deterministic keyword + synonym + fuzzy + BM25/TF-IDF retrieval over ITS seed units.
import { expandQueryTokens, foldText, fuzzyVocabularyMatch, termFrequency, tokenize } from './text.js';

export function buildRetrievalIndex(seed) {
  const documents = (seed.units || []).map((unit) => {
    const tokens = tokenize(`${unit.title || ''} ${unit.title || ''} ${unit.text || ''}`);
    const tf = termFrequency(tokens);
    return {
      unit,
      tokens,
      tf,
      length: tokens.length,
      idf: new Map(),
    };
  });
  const df = new Map();
  let totalLength = 0;
  for (const doc of documents) {
    totalLength += doc.length;
    for (const token of new Set(doc.tokens)) df.set(token, (df.get(token) || 0) + 1);
  }
  const total = documents.length || 1;
  const avgdl = totalLength / total || 1;
  const vocabulary = new Set(df.keys());
  const idf = (token) => Math.log(1 + (total - (df.get(token) || 0) + 0.5) / ((df.get(token) || 0) + 0.5));
  for (const doc of documents) {
    for (const token of new Set(doc.tokens)) doc.idf.set(token, idf(token));
  }
  return { seed, documents, df, avgdl, total, vocabulary, idf };
}

export function bm25Score(index, doc, queryTokens) {
  const k1 = 1.2;
  const b = 0.75;
  let score = 0;
  const matched = [];
  for (const token of queryTokens) {
    const freq = doc.tf.get(token) || 0;
    if (!freq) continue;
    const idf = index.idf(token);
    const denom = freq + k1 * (1 - b + b * (doc.length / (index.avgdl || 1)));
    score += idf * ((freq * (k1 + 1)) / (denom || 1));
    matched.push(token);
  }
  return { score, matched };
}

function tfidfSimilarity(index, doc, queryTokens) {
  const queryTf = termFrequency(queryTokens);
  let dot = 0;
  let docNorm = 0;
  let queryNorm = 0;
  for (const token of doc.idf.keys()) {
    const w = (doc.tf.get(token) || 0) * doc.idf.get(token);
    docNorm += w * w;
  }
  for (const [token, freq] of queryTf.entries()) {
    const qidf = index.idf(token);
    const qw = freq * qidf;
    queryNorm += qw * qw;
    const docW = (doc.tf.get(token) || 0) * (doc.idf.get(token) || qidf);
    dot += qw * docW;
  }
  if (!docNorm || !queryNorm) return 0;
  return dot / (Math.sqrt(docNorm) * Math.sqrt(queryNorm));
}

const KIND_BOOST = {
  concept: 1.15,
  theorem: 1.12,
  formula: 1.1,
  example: 1.08,
  question: 1.04,
  misconception: 1.06,
  exercise: 1,
};

export function searchIts(index, query, { limit = 6, conceptId = null } = {}) {
  const expansion = expandQueryTokens(query);
  const baseTokens = expansion.base;
  const fuzzyTokens = [];
  for (const token of baseTokens) {
    if (index.vocabulary.has(token)) continue;
    const match = fuzzyVocabularyMatch(token, index.vocabulary);
    if (match) fuzzyTokens.push(match);
  }
  const queryTokens = [...new Set([...expansion.base, ...expansion.phraseTerms, ...fuzzyTokens])];
  const synonyms = expansion.synonyms.filter((token) => index.vocabulary.has(token));
  const weightedTokens = [...queryTokens, ...synonyms, ...synonyms];
  const foldedQuery = foldText(query);

  const results = index.documents
    .filter((doc) => !conceptId || doc.unit.conceptId === conceptId)
    .map((doc) => {
      const bm = bm25Score(index, doc, weightedTokens);
      const tfidf = tfidfSimilarity(index, doc, weightedTokens);
      const titleFolded = foldText(doc.unit.title || '');
      const titleHit = titleFolded.length >= 4 && foldedQuery.includes(titleFolded) ? 2.5 : 0;
      const exactTitleTokens = tokenize(doc.unit.title || '').filter((token) => baseTokens.includes(token)).length;
      const kindBoost = KIND_BOOST[doc.unit.kind] || 1;
      const lexical = bm.score + tfidf * 2 + titleHit + exactTitleTokens * 0.8;
      return {
        unit: doc.unit,
        score: lexical * kindBoost,
        lexical,
        matchedTerms: [...new Set([...bm.matched, ...fuzzyTokens])],
        bm25: bm.score,
        tfidf,
      };
    })
    .filter((item) => item.lexical > 0)
    .sort((a, b) => b.score - a.score || String(a.unit.id).localeCompare(String(b.unit.id)))
    .slice(0, limit);

  const topScore = results[0]?.score || 0;
  return {
    results,
    diagnostics: {
      strategy: 'its-bm25-tfidf',
      candidates: results.length,
      topScore: Math.round(topScore * 1000) / 1000,
      queryTokens,
      synonymTokens: synonyms,
      fuzzyTokens,
      vocabularySize: index.vocabulary.size,
    },
  };
}

export function normalizedConfidence(score, { lexicalFloor = 0.15, saturate = 6 } = {}) {
  if (!Number.isFinite(score) || score <= 0) return 0;
  const raw = 1 - Math.exp(-score / saturate);
  const scaled = Math.max(0, Math.min(1, raw));
  return Math.round((scaled >= lexicalFloor ? scaled : scaled * 0.5) * 100) / 100;
}
