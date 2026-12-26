// Syllabus <-> textbook/content alignment.
// Pure module: maps OKF syllabus metadata topics, authored lesson concepts and
// retrieved textbook/lesson chunks onto one alignment record so learning aids,
// the ask/tutor pipeline and notes/content generation can share explicit
// provenance instead of re-deriving matches.

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const stem = (word) => {
  const w = word.replace(/['’]s$/, '');
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(?:sses|xes|zes|ches|shes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
};

const words = (value) => new Set(
  clean(value).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3).map(stem),
);

function sharedWords(a, b) {
  const left = words(a);
  const right = words(b);
  if (!left.size || !right.size) return [];
  const hits = [];
  for (const word of left) if (right.has(word)) hits.push(word);
  return hits;
}

function normalizeTopics(okfTopics = [], chapter = {}) {
  const out = [];
  const seen = new Set();
  const seenNames = new Set();
  const add = (topic) => {
    const id = clean(topic?.id || topic?.topicId);
    const name = clean(topic?.name || topic?.topicName);
    const nameKey = name.toLowerCase();
    if (!id || !name || seen.has(id) || seenNames.has(nameKey)) return;
    seen.add(id);
    seenNames.add(nameKey);
    out.push({
      id,
      name,
      subjectId: topic.subjectId || chapter.subjectId || null,
      parentUnit: topic.parentUnit || null,
      difficulty: topic.difficulty || null,
      tags: Array.isArray(topic.tags) ? topic.tags : [],
      concepts: [],
      textbookPages: [],
      chunkIds: [],
      textbook: topic.textbook || null,
    });
  };
  for (const topic of Array.isArray(okfTopics) ? okfTopics : []) add(topic);
  for (const topic of chapter.topics || []) {
    if (typeof topic === 'string') add({ id: `syllabus:${topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: topic });
    else add({ id: topic?.id || `syllabus:${clean(topic?.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: topic?.name || topic?.topic });
  }
  return out;
}

function topicScore(topic, text) {
  const hits = sharedWords(topic.name, text);
  if (!hits.length) return 0;
  return hits.length + hits.length / Math.max(words(topic.name).size, 1);
}

function matchTopic(topics, text) {
  let best = null;
  let bestScore = 0;
  for (const topic of topics) {
    const score = topicScore(topic, text);
    if (score > bestScore) {
      best = topic;
      bestScore = score;
    }
  }
  return best;
}

export function alignSyllabusContent({
  subjectId,
  chapter = {},
  lesson,
  okfTopics = [],
  chunks = [],
  textbook = null,
  okfVersion = null,
} = {}) {
  const topics = normalizeTopics(okfTopics, chapter);
  const singleTopic = topics.length === 1 ? topics[0] : null;
  const conceptRecords = (lesson?.concepts || [])
    .map((concept) => ({
      name: clean(concept?.name || concept?.title),
      text: [
        clean(concept?.explanation),
        clean(concept?.purpose),
        ...(Array.isArray(concept?.key_points) ? concept.key_points.map(clean) : []),
        clean(concept?.real_life_application),
        clean(concept?.real_life_example),
        ...(Array.isArray(concept?.day_to_day_usage) ? concept.day_to_day_usage.map(clean) : []),
      ].filter(Boolean).join(' '),
    }))
    .filter((concept) => concept.name);
  const concepts = conceptRecords.map(({ name, text }) => {
    const topic = matchTopic(topics, `${name} ${text}`) || singleTopic;
    if (topic) {
      topic.concepts.push(name);
      if (!topic.chunkIds.includes(`concept:${name}`)) topic.chunkIds.push(`concept:${name}`);
    }
    return { name, topicId: topic?.id || null, topicName: topic?.name || null };
  });
  for (const topic of topics) {
    if (topic.concepts.length) continue;
    let best = null;
    let bestScore = 0;
    for (const concept of conceptRecords) {
      const score = topicScore(topic, `${concept.name} ${concept.text}`);
      if (score > bestScore) {
        best = concept;
        bestScore = score;
      }
    }
    if (!best) continue;
    topic.concepts.push(best.name);
    if (!topic.chunkIds.includes(`concept:${best.name}`)) topic.chunkIds.push(`concept:${best.name}`);
    const entry = concepts.find((concept) => concept.name === best.name);
    if (entry && !entry.topicId) {
      entry.topicId = topic.id;
      entry.topicName = topic.name;
    }
  }

  const chunkTypes = {};
  const alignedChunks = [];
  for (const chunk of Array.isArray(chunks) ? chunks : []) {
    const type = clean(chunk.type || chunk.kind || 'chunk') || 'chunk';
    chunkTypes[type] = (chunkTypes[type] || 0) + 1;
    const already = chunk.okf?.topic?.id ? { id: chunk.okf.topic.id, name: chunk.okf.topic.name } : null;
    const topic = already || matchTopic(topics, `${chunk.title || ''} ${chunk.text || ''}`);
    const page = chunk.page ?? chunk.pdfPage ?? null;
    const id = chunk.id || chunk.chunkId || chunk.anchor || null;
    if (topic) {
      const target = topics.find((t) => t.id === topic.id);
      if (target) {
        if (page != null && !target.textbookPages.includes(page)) target.textbookPages.push(page);
        if (id && !target.chunkIds.includes(id)) target.chunkIds.push(id);
      }
    }
    alignedChunks.push({
      chunkId: id,
      title: clean(chunk.title) || null,
      type,
      page,
      book: chunk.book || null,
      topicId: topic?.id || null,
      topicName: topic?.name || null,
    });
  }

  for (const topic of topics) {
    topic.textbookPages.sort((a, b) => a - b);
    topic.chunkIds = topic.chunkIds.slice(0, 24);
  }
  const textbookPages = [...new Set(
    (Array.isArray(chunks) ? chunks : [])
      .filter((c) => c.type === 'textbook')
      .map((c) => c.page ?? c.pdfPage)
      .filter((p) => p != null),
  )].sort((a, b) => a - b);

  const alignedConcepts = concepts.filter((c) => c.topicId).length;
  const alignedTopics = topics.filter((t) => t.concepts.length || t.chunkIds.length || t.textbookPages.length).length;
  const uncovered = topics.filter((t) => !t.concepts.length && !t.chunkIds.length && !t.textbookPages.length);
  const rate = (part, total) => (total ? Math.round((part / total) * 10000) / 10000 : 1);
  const correlatedTextbook = textbook
    || topics.find((topic) => topic.textbook)?.textbook
    || null;
  const correlatedOkfVersion = okfVersion
    || (Array.isArray(okfTopics) ? okfTopics.find((topic) => topic?.okfVersion)?.okfVersion : null)
    || 'OKF-v0.2';
  return {
    subjectId: subjectId || chapter.subjectId || null,
    chapterId: chapter.id || null,
    chapterName: chapter.name || null,
    okfVersion: correlatedOkfVersion,
    textbook: correlatedTextbook ? { ...correlatedTextbook } : null,
    topics,
    concepts,
    uncoveredTopics: uncovered.map((topic) => topic.name),
    textbookPages,
    chunksByType: chunkTypes,
    alignedChunks: alignedChunks.slice(0, 24),
    coverage: {
      syllabusTopics: (chapter.topics || []).length,
      okfTopics: topics.length,
      alignedTopics,
      topicCoverage: rate(alignedTopics, topics.length),
      concepts: concepts.length,
      alignedConcepts,
      conceptCoverage: rate(alignedConcepts, concepts.length),
      uncoveredTopics: uncovered.length,
      textbookChunks: chunkTypes.textbook || 0,
      textbookPages: textbookPages.length,
      retrievalChunks: alignedChunks.length,
    },
  };
}

export const CONTENT_ALIGNMENT_MIN_TOPIC_COVERAGE = 1;

export function assessContentAlignment(alignment, { minTopicCoverage = CONTENT_ALIGNMENT_MIN_TOPIC_COVERAGE } = {}) {
  const coverage = alignment?.coverage || {};
  const topicCoverage = Number.isFinite(Number(coverage.topicCoverage)) ? Number(coverage.topicCoverage) : 0;
  const uncoveredTopics = Array.isArray(alignment?.uncoveredTopics) ? alignment.uncoveredTopics : [];
  return {
    ok: uncoveredTopics.length === 0 && topicCoverage >= minTopicCoverage,
    minTopicCoverage,
    topicCoverage,
    alignedTopics: Number(coverage.alignedTopics) || 0,
    okfTopics: Number(coverage.okfTopics) || 0,
    uncoveredTopics,
  };
}
