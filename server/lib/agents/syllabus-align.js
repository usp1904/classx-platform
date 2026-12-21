// Syllabus <-> textbook/content alignment.
// Pure module: maps OKF syllabus metadata topics, authored lesson concepts and
// retrieved textbook/lesson chunks onto one alignment record so learning aids,
// the ask/tutor pipeline and notes/content generation can share explicit
// provenance instead of re-deriving matches.

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const words = (value) => new Set(
  clean(value).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3),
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
  const add = (topic) => {
    const id = clean(topic?.id || topic?.topicId);
    const name = clean(topic?.name || topic?.topicName);
    if (!id || !name || seen.has(id)) return;
    seen.add(id);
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
    });
  };
  for (const topic of Array.isArray(okfTopics) ? okfTopics : []) add(topic);
  for (const topic of chapter.topics || []) {
    if (typeof topic === 'string') add({ id: `syllabus:${topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: topic });
    else add({ id: topic?.id || `syllabus:${clean(topic?.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: topic?.name || topic?.topic });
  }
  return out;
}

function matchTopic(topics, text) {
  let best = null;
  let bestScore = 0;
  for (const topic of topics) {
    const hits = sharedWords(topic.name, text);
    if (!hits.length) continue;
    const score = hits.length + hits.length / Math.max(words(topic.name).size, 1);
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
} = {}) {
  const topics = normalizeTopics(okfTopics, chapter);
  const concepts = (lesson?.concepts || [])
    .map((concept) => clean(concept?.name || concept?.title))
    .filter(Boolean)
    .map((name) => {
      const topic = matchTopic(topics, name);
      if (topic) {
        topic.concepts.push(name);
        if (!topic.chunkIds.includes(`concept:${name}`)) topic.chunkIds.push(`concept:${name}`);
      }
      return { name, topicId: topic?.id || null, topicName: topic?.name || null };
    });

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
  return {
    subjectId: subjectId || chapter.subjectId || null,
    chapterId: chapter.id || null,
    chapterName: chapter.name || null,
    topics,
    concepts,
    textbookPages,
    chunksByType: chunkTypes,
    alignedChunks: alignedChunks.slice(0, 24),
    coverage: {
      syllabusTopics: (chapter.topics || []).length,
      okfTopics: topics.length,
      alignedTopics,
      concepts: concepts.length,
      alignedConcepts,
      textbookChunks: chunkTypes.textbook || 0,
      textbookPages: textbookPages.length,
      retrievalChunks: alignedChunks.length,
    },
  };
}
