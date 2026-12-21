// Topic layer: a chapter can be studied whole, by an official syllabus topic,
// by an authored lesson concept, or by an automatic "my weak topics" focus.
// Selection is a filter over authored content only; it never invents topics.

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

export function slugTopic(value) {
  return clean(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function topicName(topic) {
  if (typeof topic === 'string') return clean(topic);
  return clean(topic?.name || topic?.topic || topic?.title || '');
}

function conceptName(concept) {
  return clean(concept?.name || concept?.title || '');
}

function conceptSummary(concept) {
  const candidates = [
    concept?.purpose,
    concept?.explanation,
    Array.isArray(concept?.key_points) ? concept.key_points[0] : '',
    concept?.real_life_application,
    concept?.real_life_example,
  ];
  for (const value of candidates) {
    const text = clean(value);
    if (text.length >= 20) return text;
  }
  return '';
}

function significantWords(text) {
  return new Set(
    clean(text)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3),
  );
}

function shareWords(a, b) {
  const left = significantWords(a);
  const right = significantWords(b);
  if (!left.size || !right.size) return 0;
  let hits = 0;
  for (const w of left) if (right.has(w)) hits += 1;
  return hits;
}

function conceptId(concept, index) {
  return concept?.id || `concept-${slugTopic(conceptName(concept)) || index + 1}`;
}

export function buildChapterTopics(chapter, lesson) {
  const concepts = Array.isArray(lesson?.concepts) ? lesson.concepts : [];
  const official = (chapter?.topics || [])
    .map((topic) => ({
      id: topic?.id || slugTopic(topicName(topic)),
      name: topicName(topic),
      type: 'syllabus',
      difficulty: clean(topic?.difficulty),
      periods: Number(topic?.periods) || 0,
      conceptIds: [],
    }))
    .filter((topic) => topic.name);

  const conceptTopics = concepts
    .map((concept, index) => ({
      id: conceptId(concept, index),
      name: conceptName(concept),
      type: 'concept',
      summary: conceptSummary(concept),
      conceptIds: [conceptId(concept, index)],
    }))
    .filter((topic) => topic.name);

  for (const topic of official) {
    topic.conceptIds = concepts
      .map((concept, index) => ({ id: conceptId(concept, index), score: shareWords(topic.name, conceptName(concept)) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.id)
      .slice(0, 4);
  }

  return {
    whole: { id: 'all', name: 'Whole chapter', type: 'all' },
    official,
    concepts: conceptTopics,
  };
}

function conceptIdSet(lesson) {
  const concepts = Array.isArray(lesson?.concepts) ? lesson.concepts : [];
  return new Map(concepts.map((concept, index) => [conceptId(concept, index), concept]));
}

function pickByIds(lesson, ids) {
  const map = conceptIdSet(lesson);
  return ids.map((id) => map.get(id)).filter(Boolean);
}

export function resolveTopic({ chapter, lesson, topic, mode, progress } = {}) {
  const concepts = Array.isArray(lesson?.concepts) ? lesson.concepts : [];
  const index = buildChapterTopics(chapter, lesson);
  const wanted = clean(topic);
  const select = (match, basedOn) => {
    if (match.type === 'concept') {
      const scoped = pickByIds(lesson, match.conceptIds);
      return { id: match.id, name: match.name, concepts: scoped, all: false, auto: false, basedOn: 'selected topic', index };
    }
    let scoped = pickByIds(lesson, match.conceptIds);
    if (!scoped.length) {
      const topicWords = significantWords(match.name);
      scoped = concepts
        .map((concept) => ({ concept, score: [...significantWords(conceptName(concept))].filter((w) => topicWords.has(w)).length }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.concept);
    }
    return {
      id: match.id,
      name: match.name,
      concepts: scoped.length ? scoped : concepts,
      all: false,
      auto: false,
      basedOn,
      index,
    };
  };

  if (wanted && wanted !== 'all' && wanted !== 'whole' && wanted !== 'weak') {
    const wantedLower = wanted.toLowerCase();
    const match = [...index.official, ...index.concepts].find(
      (entry) => entry.id === wanted || slugTopic(entry.name) === slugTopic(wanted) || entry.name.toLowerCase() === wantedLower,
    );
    if (match) return select(match, match.type === 'concept' ? 'selected topic' : 'selected syllabus topic');

    // Metadata/keyword alignment: a partial syllabus or concept phrase focuses the best matching authored topic.
    const wantedWords = [...significantWords(wanted)];
    if (wantedWords.length) {
      const scored = [...index.official, ...index.concepts]
        .map((entry) => {
          const nameLower = entry.name.toLowerCase();
          const nameWords = significantWords(entry.name);
          const hits = wantedWords.filter((w) => nameWords.has(w) || nameLower.includes(w)).length;
          const phrase = wantedLower.length >= 4 && nameLower.includes(wantedLower);
          return { entry, hits, phrase };
        })
        .filter(({ entry, hits, phrase }) => phrase || (hits >= Math.min(2, wantedWords.length) && hits / wantedWords.length >= 0.5))
        .sort((a, b) => Number(b.phrase) - Number(a.phrase) || b.hits - a.hits);
      if (scored.length) {
        const best = scored[0].entry;
        return select(best, best.type === 'concept' ? 'matched concept metadata' : 'matched syllabus metadata');
      }
    }
  }

  const wantsWeak = mode === 'weak' || wanted === 'weak';
  if (wantsWeak) {
    const practice = progress?.practice || {};
    const answered = Number(practice.answered) || 0;
    const correct = Number(practice.correct) || 0;
    const accuracy = answered >= 5 ? correct / answered : null;
    const completed = Object.keys(progress?.completedChapters || {}).length > 0;
    let scoped;
    let basedOn;
    if (accuracy != null) {
      basedOn = `practice accuracy ${Math.round(accuracy * 100)}%`;
      scoped = accuracy < 0.7 ? concepts.slice(0, 2) : concepts.slice(-2);
    } else {
      basedOn = completed ? 'chapters completed, no practice yet' : 'chapter not completed';
      scoped = concepts.slice(0, 2);
    }
    const label = scoped.length
      ? `My weak topics: ${scoped.map(conceptName).filter(Boolean).join(', ')}`
      : 'My weak topics';
    return { id: 'weak', name: label, concepts: scoped, all: false, auto: true, basedOn, index };
  }

  return {
    id: 'all',
    name: 'Whole chapter',
    concepts,
    all: true,
    auto: false,
    basedOn: 'whole chapter',
    index,
  };
}

export { conceptName, conceptSummary, topicName };
