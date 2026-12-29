// Pure metadata-correlation composer shared by the server ask endpoint and the
// static/mock client. No fs/network imports: callers pass the resolved chapter,
// lesson, OKF metadata topics and retrieved RAG chunks.

import * as voice from './student-voice.js';
import { alignSyllabusContent } from './syllabus-align.js';
import { synthesizeOutcome } from './outcome-synthesizer.js';

const STOP = new Set([
  'about', 'after', 'again', 'also', 'and', 'any', 'are', 'because', 'been', 'before', 'being', 'between',
  'both', 'but', 'can', 'could', 'did', 'does', 'doing', 'done', 'for', 'from', 'had', 'has', 'have', 'here',
  'how', 'into', 'its', 'just', 'like', 'more', 'most', 'not', 'now', 'off', 'once', 'only', 'other', 'our',
  'out', 'over', 'own', 'same', 'should', 'some', 'such', 'than', 'that', 'the', 'their', 'them', 'then',
  'there', 'these', 'they', 'this', 'those', 'through', 'too', 'under', 'until', 'very', 'was', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your',
  'chapter', 'question', 'answer', 'explain', 'tell', 'give', 'find', 'help', 'please', 'really', 'much',
]);

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

export function normalizeHistory(history = []) {
  const list = [];
  for (const item of Array.isArray(history) ? history : []) {
    if (typeof item === 'string') {
      const content = clean(item);
      if (content) list.push({ role: 'user', content });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const role = item.role === 'assistant' || item.role === 'tutor' ? 'assistant' : 'user';
    const content = clean(item.content ?? item.text ?? item.answer ?? item.question ?? '');
    if (content) list.push({ role, content });
  }
  return list;
}

export function historyText(history = []) {
  return normalizeHistory(history).map((m) => m.content).join(' ');
}

function asSentence(text) {
  const t = clean(text);
  if (!t) return '';
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

function uniqueTexts(values = []) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const text = asSentence(value);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

// Convert any authored value to text without ever emitting "[object Object]".
export function toText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return clean(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(toText).filter(Boolean).join(' ');
  if (typeof value === 'object') {
    const preferred = ['text', 'content', 'statement', 'body', 'explanation', 'description', 'problem', 'question', 'name', 'title', 'label', 'formula', 'note', 'value'];
    const parts = [];
    for (const key of preferred) {
      if (value[key] != null) {
        const text = toText(value[key]);
        if (text) parts.push(text);
      }
    }
    if (parts.length) return clean(parts.join(' '));
    return clean(Object.values(value).map(toText).filter(Boolean).join(' '));
  }
  return '';
}

// No artificial response cap: return the complete cleaned text.
export function clip(text) {
  return clean(text);
}

export function slugId(value) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
}

export function tokens(text) {
  return clean(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOP.has(w));
}

function tokenSet(text) {
  return new Set(tokens(text));
}

function overlapScore(querySet, text) {
  if (!querySet.size) return 0;
  const have = tokenSet(text);
  if (!have.size) return 0;
  let hits = 0;
  for (const w of querySet) if (have.has(w)) hits += 1;
  return hits / querySet.size;
}

function conceptTextOf(concept = {}) {
  const candidates = [
    concept.explanation,
    concept.purpose,
    conceptTextArray(concept.key_points),
    concept.real_life_application,
    concept.real_life_example,
    conceptTextArray(concept.day_to_day_usage),
  ];
  for (const candidate of candidates) {
    const text = toText(candidate);
    if (text.length >= 12) return text;
  }
  return '';
}

function conceptTextArray(value) {
  return Array.isArray(value) ? value.map(toText).filter(Boolean).join(' ') : value;
}

function sentences(text) {
  return clean(text).split(/(?<=[.!?])\s+/).map(clean).filter((s) => s.length >= 12);
}

function normalizeOkfTopics(okfTopics = [], chapter = {}) {
  const list = [];
  const seen = new Set();
  const add = (topic) => {
    const id = clean(topic?.id || topic?.topicId || '');
    const name = clean(topic?.name || topic?.topicName || '');
    if (!id || !name || seen.has(id)) return;
    seen.add(id);
    list.push({
      id,
      name,
      ...(topic.subjectId ? { subjectId: topic.subjectId } : {}),
      ...(topic.difficulty ? { difficulty: topic.difficulty } : {}),
      ...(Array.isArray(topic.tags) && topic.tags.length ? { tags: topic.tags } : {}),
    });
  };
  for (const topic of Array.isArray(okfTopics) ? okfTopics : []) add(topic);
  for (const topic of chapter.topics || []) {
    if (typeof topic === 'string') add({ id: `syllabus:${slugId(topic)}`, name: topic });
    else add({ id: topic?.id || `syllabus:${slugId(topic?.name || '')}`, name: topic?.name || topic?.topic });
  }
  if (!list.length && chapter.name) add({ id: `syllabus:${slugId(chapter.name)}`, name: chapter.name });
  return list;
}

export function makeHydePassage({ question, subjectId, chapter = {}, lesson, okfTopics = [], aidSpec, history = [] } = {}) {
  const subjectName = chapter.subjectName || subjectId || 'Class X';
  const topicNames = normalizeOkfTopics(okfTopics, chapter).map((t) => t.name);
  const conceptNames = (lesson?.concepts || []).map((c) => clean(c?.name || c?.title)).filter(Boolean);
  const formulas = (lesson?.notes?.formula_sheet || [])
    .map((row) => clean(`${row?.name || ''}: ${row?.formula || ''}`))
    .filter(Boolean);
  const outcomes = (lesson?.outcomes || []).map(toText).filter(Boolean);
  const prior = normalizeHistory(history);
  const priorText = prior.map((m) => `${m.role === 'assistant' ? 'Tutor' : 'Student'}: ${m.content}`).join(' ');
  const goal = aidSpec?.goal || 'explain the idea in clear student language with a worked example';
  return [
    `NCERT CBSE Class X ${subjectName} chapter ${chapter.name || ''}.`,
    topicNames.length ? `Syllabus metadata topics: ${topicNames.join('; ')}.` : '',
    conceptNames.length ? `Authored concepts: ${conceptNames.join('; ')}.` : '',
    outcomes.length ? `Learning outcomes: ${outcomes.join(' ')}` : '',
    formulas.length ? `Relevant formulas and rules: ${formulas.join(' ; ')}.` : '',
    priorText ? `Previous conversation: ${priorText}` : '',
    `The student asks: ${clean(question)}`,
    `Answer goal: ${goal} Give a thorough, student-friendly explanation with precise definitions, the reason each step works, a full worked example, common mistakes and a real-life link. If this is a follow-up, expand the earlier explanation and connect it to the new question.`,
  ].filter(Boolean).join(' ');
}

function scoreCandidates({ question, lesson, chaptersChunks = [] }) {
  const qSet = tokenSet(question);
  const candidates = [];
  const add = (item) => {
    const text = clip(item.text || '', 600);
    if (!text || text.length < 20) return;
    const blob = `${item.title || ''} ${text}`;
    const overlap = overlapScore(qSet, blob);
    const typeBoost = ['concept', 'notes', 'formula', 'example', 'textbook', 'overview', 'theorem'].includes(item.type) ? 0.12 : 0.04;
    const lengthBoost = text.length >= 120 ? 0.05 : 0;
    candidates.push({ ...item, text, score: overlap + typeBoost + lengthBoost });
  };

  for (const chunk of chaptersChunks) {
    add({
      kind: 'chunk',
      title: chunk.title || chunk.chapterName || 'Retrieved passage',
      type: chunk.type || 'chunk',
      text: chunk.text || '',
      page: chunk.page ?? null,
      book: chunk.book ?? null,
      chunkId: chunk.id || chunk.chunkId || '',
      anchor: chunk.anchor || '',
      okf: chunk.okf || null,
    });
  }

  for (const concept of lesson?.concepts || []) {
    const name = clean(concept?.name || concept?.title);
    const text = conceptTextOf(concept);
    add({ kind: 'concept', title: name || 'Concept', type: 'concept', text: text || name, chunkId: `concept:${slugId(name)}` });
  }

  for (const section of lesson?.notes?.sections || []) {
    const text = [section?.title, toText(section?.body), toText(section?.key_points), toText(section?.memory_hook)].filter(Boolean).join(' ');
    add({ kind: 'notes', title: clean(section?.title) || 'Chapter notes', type: 'notes', text, chunkId: `notes:${slugId(section?.title || '')}` });
  }

  for (const row of lesson?.notes?.formula_sheet || []) {
    const text = [row?.name, row?.formula, row?.note, row?.when_to_use].map(toText).filter(Boolean).join(': ');
    add({ kind: 'formula', title: clean(row?.name) || 'Formula', type: 'formula', text, chunkId: `formula:${slugId(row?.name || '')}` });
  }

  for (const example of lesson?.worked_examples || []) {
    const text = [example?.problem, example?.title, toText(example?.solution), toText(example?.board_mode), example?.final_answer].map(toText).filter(Boolean).join(' ');
    add({ kind: 'example', title: clean(example?.topic || example?.title) || 'Worked example', type: 'example', text, chunkId: `example:${slugId(example?.topic || example?.title || '')}` });
  }

  for (const theorem of lesson?.theorems || []) {
    const text = [theorem?.name, theorem?.statement, theorem?.real_world_utility, theorem?.why_proposed].map(toText).filter(Boolean).join(' ');
    add({ kind: 'theorem', title: clean(theorem?.name) || 'Theorem', type: 'theorem', text, chunkId: `theorem:${slugId(theorem?.name || '')}` });
  }

  const seen = new Set();
  return candidates
    .sort((a, b) => b.score - a.score || b.text.length - a.text.length)
    .filter((c) => {
      const key = `${c.title}|${c.text.slice(0, 80)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function fallbackChapter({ subjectId, chapterId } = {}) {
  const id = clean(chapterId) || 'chapter';
  return {
    id,
    name: id.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
    subjectId: subjectId || 'mathematics',
    subjectName: subjectId ? subjectId.replace(/-/g, ' ').toUpperCase() : 'Mathematics',
    summary: `Study the core concepts and questions for ${id}.`,
    topics: [],
  };
}

function matchingConceptFor(lesson, question, focusName) {
  const qSet = tokenSet(question);
  const concepts = lesson?.concepts || [];
  let best = null;
  let bestScore = 0;
  for (const concept of concepts) {
    const name = clean(concept?.name || concept?.title);
    const score = overlapScore(qSet, `${name} ${conceptTextOf(concept)}`) + (name === focusName ? 2 : 0);
    if (score > bestScore) {
      best = concept;
      bestScore = score;
    }
  }
  return best;
}

function buildSteps({ question, focusName, chapter, primary, lesson, sourceText }) {
  const steps = [];
  const push = (value) => {
    const text = asSentence(toText(value));
    if (text.length >= 8 && !steps.includes(text)) steps.push(text);
  };

  const qSet = tokenSet(question);
  const matchingExam = (lesson?.exam_questions || []).find((q) => overlapScore(qSet, `${q?.question || ''} ${q?.final_answer || ''}`) >= 0.25);
  if (matchingExam) {
    const rawSteps = Array.isArray(matchingExam.answer_steps) ? matchingExam.answer_steps : [];
    for (const step of rawSteps) push(step);
    if (matchingExam.final_answer) push(matchingExam.final_answer);
  }

  const matchingConcept = matchingConceptFor(lesson, question, focusName);
  if (matchingConcept) {
    const points = Array.isArray(matchingConcept.key_points) ? matchingConcept.key_points : [];
    for (const point of points) push(point);
  }

  for (const sentence of sentences(sourceText)) {
    if (overlapScore(qSet, sentence) > 0 || steps.length < 2) push(sentence);
  }

  if (steps.length < 3) {
    const topic = focusName || chapter.name;
    push(`Identify what the question gives and what it asks about ${topic}.`);
    push(`Recall the rule or formula for ${topic}: ${primary.title}.`);
    push(`Write each step clearly, substitute the values, and check the final answer against the question.`);
  }
  return steps;
}

function buildKeyPoints({ question, focusName, lesson, primary }) {
  const points = [];
  const add = (value) => {
    const text = asSentence(toText(value));
    if (text.length >= 8 && !points.includes(text)) points.push(text);
  };
  const matchingExam = (lesson?.exam_questions || []).find((q) => overlapScore(tokenSet(question), `${q?.question || ''} ${q?.final_answer || ''}`) >= 0.25);
  if (matchingExam) {
    for (const step of (Array.isArray(matchingExam.answer_steps) ? matchingExam.answer_steps : [])) add(step);
    if (matchingExam.final_answer) add(matchingExam.final_answer);
  }
  const matchingConcept = matchingConceptFor(lesson, question, focusName);
  if (matchingConcept) {
    for (const point of (Array.isArray(matchingConcept.key_points) ? matchingConcept.key_points : [])) add(point);
    add(matchingConcept.explanation);
    add(matchingConcept.purpose);
    add(matchingConcept.real_life_example);
    add(matchingConcept.real_life_application);
  }
  for (const outcome of (lesson?.outcomes || [])) add(outcome);
  for (const sentence of sentences(primary.text)) add(sentence);
  if (!points.length && primary.text) add(primary.text);
  return points;
}

function buildExample({ question, focusName, subjectId, chapter, lesson, primary }) {
  const qSet = tokenSet(question);
  const focusWords = focusName ? [...tokenSet(focusName)] : [];
  const pool = [
    ...(lesson?.worked_examples || []).map((e) => ({
      title: e?.topic || e?.title || '',
      text: [e?.problem, toText(e?.solution), toText(e?.board_mode), e?.final_answer].map(toText).filter(Boolean).join(' '),
    })),
    ...Object.values(lesson?.exercises || {}).flatMap((group) => (group?.problems || []).map((p) => ({
      title: p?.id || '',
      text: [p?.question, toText(p?.solution), p?.final_answer].map(toText).filter(Boolean).join(' '),
    }))),
  ];
  let best = null;
  let bestScore = 0;
  for (const item of pool) {
    const text = clean(item.text);
    if (text.length < 20) continue;
    const overlap = overlapScore(qSet, `${item.title} ${text}`);
    const focusHit = focusWords.some((w) => `${item.title} ${text}`.toLowerCase().includes(w)) ? 0.15 : 0;
    const score = overlap + focusHit;
    if (score > bestScore) {
      best = text;
      bestScore = score;
    }
  }
  if (best) return best;

  const focusSentence = sentences(primary.text).find((s) => qSet.size && [...qSet].some((w) => s.toLowerCase().includes(w)));
  if (focusSentence && focusSentence.length >= 20) return focusSentence;

  const applied = voice.realWorldApply(focusName || chapter.name, subjectId, chapter.name);
  if (clean(applied).length >= 20) return applied;

  return primary.text.length >= 20 ? primary.text : `Example: explain ${focusName || chapter.name} using one everyday situation and one board-style problem.`;
}

function buildWhyItMatters({ focusName, chapter, lesson, primary }) {
  const qSet = tokenSet(focusName || chapter.name);
  const concept = (lesson?.concepts || []).find((c) => overlapScore(qSet, c?.name || '') > 0) || null;
  const candidates = [
    toText(concept?.real_life_application),
    toText(concept?.real_life_example),
    toText(concept?.purpose),
    toText(lesson?.notes?.overview),
    toText(chapter.summary),
  ];
  for (const candidate of candidates) {
    if (candidate.length >= 20) return candidate;
  }
  return `Understanding ${focusName || chapter.name} in ${chapter.name} helps you solve board questions and explain everyday situations with confidence.`;
}

function buildExpandedExplanation({ history, candidates, lesson, focusName, chapter, primary }) {
  const prior = normalizeHistory(history);
  if (!prior.length) return '';
  const parts = [];
  const seen = new Set();
  const add = (value) => {
    const text = clean(toText(value));
    if (!text || seen.has(text)) return;
    seen.add(text);
    parts.push(asSentence(text));
  };

  for (const candidate of candidates.slice(1)) add(candidate.text);
  const matchingConcept = matchingConceptFor(lesson, prior.map((m) => m.content).join(' '), focusName);
  if (matchingConcept) {
    add(matchingConcept.name || matchingConcept.title);
    add(matchingConcept.explanation);
    add(matchingConcept.purpose);
    for (const point of (Array.isArray(matchingConcept.key_points) ? matchingConcept.key_points : [])) add(point);
    add(matchingConcept.real_life_example);
    add(matchingConcept.real_life_application);
  }
  for (const section of (lesson?.notes?.sections || [])) {
    add(section?.body);
    for (const point of (Array.isArray(section?.key_points) ? section.key_points : [])) add(point);
  }
  for (const theorem of (lesson?.theorems || [])) {
    add(theorem?.statement);
    add(theorem?.real_world_utility);
    add(theorem?.why_proposed);
  }
  for (const example of (lesson?.worked_examples || [])) {
    add([example?.problem, toText(example?.solution), toText(example?.board_mode), example?.final_answer].filter(Boolean).join(' '));
  }
  for (const row of (lesson?.notes?.formula_sheet || [])) {
    add([row?.name, row?.formula, row?.when_to_use, row?.note].filter(Boolean).join(': '));
  }
  for (const misconception of (lesson?.misconceptions || [])) {
    add(typeof misconception === 'string' ? misconception : [misconception?.misconception, misconception?.correction, misconception?.why].filter(Boolean).join(' '));
  }
  if (!parts.length) add(primary.text);
  return parts.join(' ');
}

function normalizeSourceReferences(lesson = {}) {
  const raw = lesson?.source_references;
  const entries = Array.isArray(raw)
    ? raw.map((item, index) => [item?.id || `reference-${index + 1}`, item])
    : Object.entries(raw && typeof raw === 'object' ? raw : {});
  return entries
    .map(([key, item]) => {
      if (!item || typeof item !== 'object') return null;
      const title = clean(item.book_title || item.title || item.book || item.name || key);
      if (!title) return null;
      return {
        id: clean(item.id || key),
        title,
        chapter: clean(item.chapter || item.chapter_title || ''),
        pages: clean(item.page_reference || item.pages || item.page || ''),
        topics: (Array.isArray(item.topics_covered) ? item.topics_covered : [])
          .map(clean).filter(Boolean),
        referenceType: clean(item.reference_type || item.type || 'reference'),
      };
    })
    .filter(Boolean);
}

function normalizeWebReferences(lesson = {}) {
  return (Array.isArray(lesson?.web_references) ? lesson.web_references : [])
    .map((item) => {
      const url = clean(item?.url || item?.href || '');
      if (!/^https?:\/\//i.test(url)) return null;
      return {
        title: clean(item?.title || item?.name || url),
        url,
        type: clean(item?.type || 'web_reference'),
        description: clean(item?.description || ''),
      };
    })
    .filter(Boolean);
}

function enrichSourcesWithAlignment(sources = [], alignment = null) {
  const aligned = new Map(
    (alignment?.alignedChunks || [])
      .filter((item) => item?.chunkId)
      .map((item) => [item.chunkId, item]),
  );
  return sources.map((source) => {
    const match = aligned.get(source.chunkId);
    if (!match) return source;
    return {
      ...source,
      ...(source.topicId || !match.topicId ? {} : { topicId: match.topicId }),
      ...(source.topicName || !match.topicName ? {} : { topicName: match.topicName }),
      ...(source.page != null || match.page == null ? {} : { page: match.page }),
      ...(source.book || !match.book ? {} : { book: match.book }),
    };
  });
}

function buildTraceability({ subjectId, chapter, lesson, alignment, sources }) {
  const syllabusTopics = (alignment?.topics || []).map((topic) => ({
    id: clean(topic?.id),
    name: clean(topic?.name),
    ...(topic?.difficulty ? { difficulty: topic.difficulty } : {}),
    ...(Array.isArray(topic?.tags) && topic.tags.length ? { tags: topic.tags } : {}),
    ...(Array.isArray(topic?.textbookPages) && topic.textbookPages.length ? { textbookPages: topic.textbookPages } : {}),
    ...(Array.isArray(topic?.chunkIds) && topic.chunkIds.length ? { chunkIds: topic.chunkIds } : {}),
  })).filter((topic) => topic.id && topic.name);
  const alignedSources = sources.map((source) => ({
    chunkId: source.chunkId,
    title: source.title,
    type: source.type,
    ...(source.topicId ? { topicId: source.topicId } : {}),
    ...(source.topicName ? { topicName: source.topicName } : {}),
    ...(source.page != null ? { page: source.page } : {}),
    ...(source.book ? { book: source.book } : {}),
  }));
  return {
    board: 'CBSE',
    classLevel: 'X',
    academicYear: '2026-27',
    subjectId: subjectId || chapter?.subjectId || null,
    chapterId: chapter?.id || null,
    chapterName: chapter?.name || null,
    syllabus: { topics: syllabusTopics },
    textbook: {
      okfVersion: alignment?.okfVersion || 'OKF-v0.2',
      correlated: alignment?.textbook || null,
      pages: Array.isArray(alignment?.textbookPages) ? alignment.textbookPages : [],
      chunks: alignedSources.filter((source) => source.type === 'textbook'),
    },
    alignedSources,
    sourceReferences: normalizeSourceReferences(lesson),
    webReferences: normalizeWebReferences(lesson),
  };
}

export function summarizeTraceability(traceability = {}) {
  return {
    syllabusTopics: traceability?.syllabus?.topics?.length || 0,
    textbookPages: traceability?.textbook?.pages?.length || 0,
    textbookChunks: traceability?.textbook?.chunks?.length || 0,
    alignedSources: traceability?.alignedSources?.length || 0,
    sourceReferences: traceability?.sourceReferences?.length || 0,
    webReferences: traceability?.webReferences?.length || 0,
  };
}

export function composeAidAnswer({
  question,
  subjectId,
  chapterId,
  chapter,
  lesson,
  aidId,
  aidLabel,
  aidSpec,
  okfTopics,
  chunks = [],
  hydePassage = '',
  persona = 'student',
  history = [],
  analysis = null,
} = {}) {
  const q = clean(question);
  const prior = normalizeHistory(history);
  const priorUserTurns = prior.filter((m) => m.role === 'user').length;
  const followUp = priorUserTurns > 0;
  const contextQuestion = [...prior.filter((m) => m.role === 'user').map((m) => m.content), q].filter(Boolean).join(' ');
  const safeChapter = chapter && chapter.name ? chapter : fallbackChapter({ subjectId, chapterId });
  const resolvedSubject = safeChapter.subjectId || subjectId || 'mathematics';
  const topics = normalizeOkfTopics(okfTopics, safeChapter);
  const candidates = scoreCandidates({ question: contextQuestion || q, lesson, chaptersChunks: chunks });
  const primary = candidates[0] || {
    kind: 'chapter',
    title: safeChapter.name,
    type: 'overview',
    text: toText(safeChapter.summary) || `${safeChapter.name} is a Class X ${safeChapter.subjectName || resolvedSubject} chapter.`,
    chunkId: `chapter:${slugId(safeChapter.name)}`,
  };
  const secondary = candidates.find((c) => c !== primary && c.text !== primary.text) || null;
  const focusName = clean(
    (lesson?.concepts || [])
      .map((c) => ({ name: clean(c?.name || c?.title), score: overlapScore(tokenSet(contextQuestion || q), `${c?.name || ''} ${conceptTextOf(c)}`) }))
      .filter((c) => c.name && c.score > 0)
      .sort((a, b) => b.score - a.score)[0]?.name
      || primary.title
      || safeChapter.name,
  );

  const synthesized = synthesizeOutcome({
    question: q,
    persona,
    chapter: safeChapter,
    lesson,
    focusName,
    chunks,
    followUp,
    prior,
    primary,
    analysis,
  });
  const resolvedFocus = synthesized.focusConcept || focusName;
  const simpleExplanation = synthesized.simpleExplanation;
  const whyItMatters = synthesized.whyItMatters;
  const additionalNotes = synthesized.additionalNotes;
  const stepByStep = synthesized.stepByStep;
  const keyPoints = synthesized.keyPoints;
  const example = synthesized.example;
  const expandedExplanation = synthesized.expandedExplanation;
  const followUpStepByStep = followUp ? synthesized.stepByStep : [];
  const followUps = [
    `Show me a worked example on ${resolvedFocus}.`,
    `What formula or rule should I use for ${resolvedFocus}?`,
    `What common mistake should I avoid in ${safeChapter.name}?`,
  ];
  const answer = synthesized.answer;

  const alignment = alignSyllabusContent({
    subjectId: resolvedSubject,
    chapter: safeChapter,
    lesson,
    okfTopics: topics,
    chunks,
  });
  const rawSources = (chunks.length ? chunks : candidates.filter((c) => c.kind !== 'concept')).map((chunk) => ({
    chunkId: chunk.id || chunk.chunkId || `${resolvedSubject}:${safeChapter.id}:${chunk.type || 'chunk'}`,
    title: clean(chunk.title) || safeChapter.name,
    type: chunk.type || chunk.kind || 'lesson',
    chapter: chunk.chapterName || safeChapter.name,
    subject: chunk.subjectName || safeChapter.subjectName || resolvedSubject,
    ...(chunk.page != null ? { page: chunk.page } : {}),
    ...(chunk.book ? { book: chunk.book } : {}),
    ...(chunk.anchor ? { anchor: chunk.anchor } : {}),
  }));
  if (!rawSources.length) {
    rawSources.push({
      chunkId: `${resolvedSubject}:${safeChapter.id}:overview`,
      title: primary.title || safeChapter.name,
      type: primary.type || 'overview',
      chapter: safeChapter.name,
      subject: safeChapter.subjectName || resolvedSubject,
    });
  }
  const sources = enrichSourcesWithAlignment(rawSources, alignment);
  const traceability = buildTraceability({
    subjectId: resolvedSubject,
    chapter: safeChapter,
    lesson,
    alignment,
    sources,
  });

  return {
    ok: true,
    aidId: clean(aidId) || 'tutormode',
    aidLabel: clean(aidLabel) || clean(aidSpec?.label) || 'Tutor Mode',
    persona: clean(persona) || 'student',
    question: q,
    mode: 'grounded-metadata',
    answer,
    simpleExplanation,
    stepByStep,
    keyPoints,
    example,
    whyItMatters,
    additionalNotes,
    followUps,
    followUp,
    followUpDepth: priorUserTurns,
    expandedExplanation,
    followUpStepByStep,
    sources,
    okfTopics: topics,
    alignment,
    traceability,
    focusConcept: resolvedFocus,
    intent: synthesized.intent || 'explain',
    depth: synthesized.depth || 'standard',
    marks: synthesized.marks ?? null,
    matchedTerms: [...new Set([...tokens(contextQuestion || q), ...tokens(resolvedFocus)])],
    hydePassage: clean(hydePassage),
    evidence: synthesized.evidence,
    agentTrace: synthesized.agentTrace,
  };
}

export const __test = { scoreCandidates, normalizeOkfTopics, normalizeHistory, historyText };
