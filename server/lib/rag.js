import { getLesson, getChapter, subjects, sources, supplements } from './data.js';
import { textbookChunks, splitLong } from './textbook-okf.js';
import { okfIndex } from './okf-metadata.js';
import { findClosestVocabularyTerm } from './fuzzy-match.js';
import { getQdrantStore } from './qdrant-store.js';
import crypto from 'node:crypto';

const STOP = new Set('a an and are as at be but by for from has have how in into is it its of on or that the their then there these this to was were what when where which who why will with you your'.split(' '));
export const SYNONYMS = new Map(Object.entries({
  hcf: ['gcd', 'highest common factor', 'greatest common divisor'],
  gcd: ['hcf', 'highest common factor'],
  lcm: ['lowest common multiple', 'least common multiple'],
  quadratic: ['degree two', 'parabola', 'discriminant'],
  discriminant: ['nature of roots', 'b2-4ac'],
  trigonometry: ['sin', 'cos', 'tan', 'sine', 'cosine', 'tangent'],
  trig: ['trigonometry', 'sin', 'cos', 'tan'],
  ap: ['arithmetic progression', 'common difference'],
  probability: ['chance', 'likely', 'outcome'],
  mensuration: ['area', 'volume', 'surface area'],
  electricity: ['current', 'voltage', 'resistance', 'ohm'],
  light: ['reflection', 'refraction', 'mirror', 'lens'],
  life: ['nutrition', 'respiration', 'transportation', 'excretion'],
  nationalism: ['nation', 'freedom', 'movement'],
  power: ['sharing', 'federalism', 'government'],
  board: ['cbse', 'ncert', 'examination', 'marks'],
  jee: ['competitive', 'shortcut', 'foundation'],
  neet: ['biology', 'foundation', 'competitive'],
  formula: ['expression', 'equation', 'identity'],
  practice: ['exercise', 'question', 'quiz', 'test'],
  solve: ['solution', 'steps', 'worked example'],
  slope: ['gradient', 'steepness', 'rate of change'],
  gradient: ['slope', 'steepness'],
  steepness: ['slope', 'gradient'],
}));

const TYPE_HINTS = [
  { re: /\b(prove|proof|theorem|derive|derivation)\b/, types: ['theorem', 'concept'] },
  { re: /\b(example|solve|solution|step|how do i|how to)\b/, types: ['example', 'exercise', 'model', 'concept'] },
  { re: /\b(practice|quiz|mcq|question|test)\b/, types: ['quiz', 'exercise', 'model'] },
  { re: /\b(why|meaning|understand|concept|explain)\b/, types: ['concept', 'theorem', 'overview'] },
  { re: /\b(mistake|misconception|confus)\b/, types: ['misconception'] },
  { re: /\b(revis|summary|map|flow)\b/, types: ['mindmap', 'flowchart', 'overview'] },
  { re: /\b(teacher|lesson plan|classroom|differentiat|rubric)\b/, types: ['supplement'] },
  { re: /\b(dsc|upsc|pyq|state service|civil service|exam tier)\b/, types: ['supplement'] },
];

// Phase 4: bounded one-hop chapter expansion for multi-hop queries.
// Neighbours are chapters that share a unit; total additions are capped by maxNeighbors.
export function expandGraphChapters(subjectId, chapterIds = [], maxNeighbors = 2) {
  const list = Array.isArray(chapterIds) ? chapterIds : [];
  const input = [...new Set(list.filter(Boolean))];
  const subject = subjects.find((s) => s.id === subjectId);
  if (!subject) return input;
  const byId = new Map(subject.chapters.map((c) => [c.id, c]));
  const out = new Set(input);
  let added = 0;
  for (const id of input) {
    const chapter = byId.get(id);
    if (!chapter) continue;
    for (const neighbor of subject.chapters) {
      if (added >= maxNeighbors) break;
      if (neighbor.id === id || neighbor.unitId !== chapter.unitId || out.has(neighbor.id)) continue;
      out.add(neighbor.id);
      added += 1;
    }
    if (added >= maxNeighbors) break;
  }
  return [...out];
}

const hash = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const hash3 = (str, i) => {
  let h = 2166136261;
  h ^= str.charCodeAt(i);
  h = Math.imul(h, 16777619);
  h ^= str.charCodeAt(i + 1);
  h = Math.imul(h, 16777619);
  h ^= str.charCodeAt(i + 2);
  return Math.imul(h, 16777619) >>> 0;
};

// Token -> embedding contribution is identical for every chunk that contains it.
// Cache it once so indexing 4k chunks does not re-hash the same vocabulary.
// Prototype-less objects beat Maps on this hot path (profiled).
const TOKEN_VEC_CACHE = Object.create(null);
function tokenVec(token) {
  const cached = TOKEN_VEC_CACHE[token];
  if (cached !== undefined) return cached;
  const single = hash(token) % 512;
  const trigrams = [];
  for (let i = 0; i < token.length - 2; i += 1) trigrams.push(hash3(token, i) % 512);
  const entry = { single, trigrams };
  TOKEN_VEC_CACHE[token] = entry;
  return entry;
}

const STEM_CACHE = Object.create(null);
const stem = (word) => {
  const cached = STEM_CACHE[word];
  if (cached !== undefined) return cached;
  let out = word;
  if (word.length > 4 && word.endsWith('ies')) out = `${word.slice(0, -3)}y`;
  else if (word.length > 4 && word.endsWith('ing')) out = word.slice(0, -3);
  else if (word.length > 3 && word.endsWith('es')) out = word.slice(0, -2);
  else if (word.length > 3 && word.endsWith('s')) out = word.slice(0, -1);
  STEM_CACHE[word] = out;
  return out;
};

export function tokenize(text) {
  const raw = String(text || '')
    .toLowerCase()
    .replace(/[²]/g, ' 2 ')
    .replace(/[³]/g, ' 3 ')
    .replace(/[√]/g, ' sqrt ')
    .replace(/[×]/g, ' x ')
    .replace(/[÷]/g, ' / ')
    .replace(/[^a-z0-9+\-/.]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t && t.length > 1 && !STOP.has(t));
  const out = [];
  for (const term of raw) {
    out.push(stem(term));
    if (/^[0-9]+$/.test(term)) out.push(`n${term}`);
  }
  for (let i = 0; i < raw.length - 1; i += 1) out.push(`${stem(raw[i])}_${stem(raw[i + 1])}`);
  return out;
}

const flatten = (value) => {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(flatten).join(' ');
  if (typeof value === 'object') return Object.values(value).map(flatten).join(' ');
  return '';
};

// Semantic chunking: split large text on sentence/word boundaries with whole-token overlap.
function splitIntoChunks(text, maxChunkSize = 500 * 1024, overlap = 100) {
  if (!text) return [''];
  return splitLong(text, maxChunkSize, overlap);
}

export class HybridIndex {
  constructor() {
    this.chunks = [];
    this.df = new Map();
    this.postings = new Map();
    this.vectors = [];
    this.nodeVectors = [];
    this.avgdl = 0;
    this.graph = new Map();
    this.conceptNodes = new Map();
    this.docChunkCounters = new Map();
    this.docChunks = new Map();
    this.byId = new Map();
    this.byKey = new Map();
    this.activeCount = 0;
    this.graphVersion = null;
    this.built = false;
    this.vocabPrefix = null;
  }

  // Building the index over ~4k chunks costs seconds. Defer it until the first
  // retrieval request so server boot and /api/health stay fast.
  ensureBuilt() {
    if (this.built) return this;
    this.built = true;
    this.build();
    return this;
  }

  add(chunk) {
    if (!chunk.docId) {
      chunk.docId = chunk.type === 'textbook'
        ? `textbook:${chunk.book || chunk.subjectId}:${chunk.chapterId}`
        : `${chunk.subjectId}:${chunk.chapterId}`;
    }
    if (chunk.chunkIndex === undefined) {
      const idx = this.docChunkCounters.get(chunk.docId) || 0;
      chunk.chunkIndex = idx;
      this.docChunkCounters.set(chunk.docId, idx + 1);
    }
    if (!chunk.sectionPath) {
      chunk.sectionPath = [chunk.subjectName, chunk.chapterName, chunk.type, chunk.title].filter(Boolean);
    }
    if (!chunk.checksum) {
      chunk.checksum = crypto.createHash('sha256').update(chunk.text || '').digest('hex');
    }

    const tokens = tokenize(`${chunk.title} ${chunk.text} ${chunk.chapterName} ${chunk.subjectName}`);
    const tf = Object.create(null);
    for (let k = 0; k < tokens.length; k += 1) {
      const token = tokens[k];
      tf[token] = (tf[token] || 0) + 1;
    }
    const id = this.chunks.length;
    const vector = new Float32Array(512);
    const unique = Object.keys(tf);
    for (let k = 0; k < unique.length; k += 1) {
      const token = unique[k];
      const weight = 1 + Math.log(tf[token]);
      const tv = tokenVec(token);
      vector[tv.single] += weight;
      const tri = tv.trigrams;
      for (let i = 0; i < tri.length; i += 1) vector[tri[i]] += weight * 0.35;
    }
    let norm = 0;
    for (let i = 0; i < vector.length; i += 1) norm += vector[i] * vector[i];
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < vector.length; i += 1) vector[i] /= norm;
    chunk.tokens = tokens;
    chunk.tf = tf;
    chunk.len = tokens.length;
    chunk.vector = vector;
    chunk.deleted = false;
    // Lowercased search fields are reused on every query; recomputing
    // text.toLowerCase() across ~8k chunks was the dominant search cost.
    Object.defineProperty(chunk, '_lower', {
      value: {
        title: String(chunk.title || '').toLowerCase(),
        chapterName: String(chunk.chapterName || '').toLowerCase(),
        text: String(chunk.text || '').toLowerCase(),
      },
      enumerable: false,
      configurable: true,
    });
    this.chunks.push(chunk);
    if (chunk.id) this.byId.set(chunk.id, id);
    this.byKey.set(`${chunk.docId}:${chunk.chunkIndex}`, id);
    // tf keys are already unique per chunk, so one pass builds df + postings.
    for (let k = 0; k < unique.length; k += 1) {
      const token = unique[k];
      this.df.set(token, (this.df.get(token) || 0) + 1);
      let list = this.postings.get(token);
      if (list === undefined) {
        list = [];
        this.postings.set(token, list);
        this.vocabPrefix = null;
      }
      list.push(id);
    }
    let docIds = this.docChunks.get(chunk.docId);
    if (!docIds) {
      docIds = new Set();
      this.docChunks.set(chunk.docId, docIds);
    }
    docIds.add(id);
    this.activeCount += 1;
  }

  recomputeAvgdl() {
    let total = 0;
    for (const chunk of this.chunks) {
      if (chunk && !chunk.deleted) total += chunk.len;
    }
    this.avgdl = total / Math.max(this.activeCount, 1);
  }

  deleteDocument(docId, { propagate = true } = {}) {
    this.ensureBuilt();
    const ids = this.docChunks.get(docId);
    if (!ids || !ids.size) return { docId, deleted: 0 };
    let deleted = 0;
    for (const id of ids) {
      const chunk = this.chunks[id];
      if (!chunk || chunk.deleted) continue;
      if (chunk.id) this.byId.delete(chunk.id);
      this.byKey.delete(`${chunk.docId}:${chunk.chunkIndex}`);
      for (const token of Object.keys(chunk.tf || {})) {
        const list = this.postings.get(token);
        if (list) {
          const next = list.filter((item) => item !== id);
          if (next.length) this.postings.set(token, next);
          else this.postings.delete(token);
        }
        const df = this.df.get(token) || 0;
        if (df <= 1) {
          this.df.delete(token);
          this.vocabPrefix = null;
        } else this.df.set(token, df - 1);
      }
      chunk.deleted = true;
      deleted += 1;
      this.activeCount = Math.max(0, this.activeCount - 1);
    }
    this.docChunks.delete(docId);
    this.recomputeAvgdl();
    if (propagate) {
      const qdrant = getQdrantStore();
      if (qdrant.enabled && qdrant.ready) qdrant.queue(qdrant.deleteDocument(docId));
    }
    return { docId, deleted };
  }

  upsertDocument(docId, chunks) {
    this.ensureBuilt();
    const { deleted } = this.deleteDocument(docId, { propagate: false });
    const list = Array.isArray(chunks) ? chunks : [chunks];
    const addedChunks = [];
    let added = 0;
    for (const raw of list) {
      if (!raw) continue;
      const chunk = { ...raw, docId };
      this.add(chunk);
      addedChunks.push(chunk);
      added += 1;
    }
    this.recomputeAvgdl();
    const qdrant = getQdrantStore();
    if (qdrant.enabled && qdrant.ready) qdrant.queue(qdrant.upsertDocument(docId, addedChunks));
    return { docId, deleted, added };
  }

  addChunkedItems(base, chapterId, items, type, titleFn, textFn) {
    items.forEach((item, index) => {
      const text = textFn(item);
      const chunks = splitIntoChunks(text, 500 * 1024, 100);
      chunks.forEach((chunkText, idx) => {
        this.add({
          ...base,
          anchor: `${type}-${index}${idx > 0 ? `_part${idx}` : ''}`,
          id: `${base.subjectId}:${chapterId}:${type}:${index}${idx > 0 ? `_${idx}` : ''}`,
          type,
          title: titleFn(item, index, idx > 0 ? idx + 1 : undefined),
          text: chunkText,
        });
      });
    });
  }

  build() {
    this.chunks = [];
    this.df = new Map();
    this.postings = new Map();
    this.vectors = [];
    this.nodeVectors = [];
    this.graph = new Map();
    this.conceptNodes = new Map();
    this.docChunkCounters = new Map();
    this.docChunks = new Map();
    this.byId = new Map();
    this.byKey = new Map();
    this.activeCount = 0;
    this.graphVersion = null;
    this.vocabPrefix = null;
    for (const subject of subjects) {
      for (const chapter of subject.chapters) {
        const chapterOkfTopics = okfIndex.topicsForChapter(subject.id, chapter);
        const base = {
          subjectId: subject.id,
          subjectName: subject.name,
          chapterId: chapter.id,
          chapterName: chapter.name,
          unitId: chapter.unitId,
          anchor: 'overview',
          source: `${subject.name} · ${chapter.name}`,
          okfTopicIds: chapterOkfTopics.map((t) => t.id),
        };
        const lesson = getLesson(subject.id, chapter.id);
        if (!lesson) {
          const text = `${chapter.summary} Topics: ${(chapter.topics || []).map((t) => t.name).join(', ')}. This chapter is mapped to the official CBSE 2026-27 syllabus. Authored lesson pack is being prepared.`;
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              id: `${subject.id}:${chapter.id}:syllabus${idx > 0 ? `_part${idx}` : ''}`,
              type: 'syllabus',
              title: `${chapter.name} — syllabus map${idx > 0 ? ` (part ${idx + 1})` : ''}`,
              text: chunkText,
            });
          });
          continue;
        }
        // Overview chunk
        this.addChunkedItems(base, chapter.id, [lesson], 'overview',
          (lesson) => lesson.title,
          (lesson) => [
            lesson.title,
            (lesson.outcomes || []).join(' '),
            (lesson.concepts || []).map((c) => c.name || c.title).join(' '),
            lesson.prerequisite_nodes ? `Prerequisites: ${lesson.prerequisite_nodes.join(', ')}` : '',
          ].join(' '));
        // Concepts
        this.addChunkedItems(base, chapter.id, lesson.concepts || [], 'concept',
          (c) => c.name || c.title,
          (c) => [c.real_life_application, c.purpose || c.explanation, flatten(c.day_to_day_usage || c.key_points)].join(' '));
        const concepts = lesson.concepts || [];
        concepts.forEach((concept) => {
          const key = String(concept.name || concept.title).toLowerCase();
          this.conceptNodes.set(key, { subjectId: subject.id, chapterId: chapter.id, chapterName: chapter.name, label: concept.name || concept.title });
        });
        // Theorems
        (lesson.theorems || []).forEach((theorem, index) => {
          const text = [
            theorem.statement,
            theorem.historical_context,
            theorem.why_proposed,
            theorem.real_world_utility,
            theorem.why_students_learn,
            flatten(theorem.examples),
          ].join(' ');
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `theorem-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:theorem:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'theorem',
              title: theorem.name,
              text: chunkText,
            });
          });
        });
        // Worked examples
        (lesson.worked_examples || []).forEach((example, index) => {
          const text = [
            example.problem,
            flatten(example.board_mode || example.solution),
            example.answer,
            example.speed_mode || example.board_tip || example.exam_tip,
            example.competitive_shortcut,
          ].join(' ');
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `example-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:example:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'example',
              title: example.topic || example.title || `Worked example ${index + 1}${idx > 0 ? ` (part ${idx + 1})` : ''}`,
              text: chunkText,
            });
          });
        });
        // Exercises
        Object.entries(lesson.exercises || {}).forEach(([groupKey, group]) => {
          (group.problems || []).forEach((problem, index) => {
            const text = [problem.question, flatten(problem.solution), problem.final_answer, problem.book_source].join(' ');
            const chunks = splitIntoChunks(text, 500 * 1024, 100);
            chunks.forEach((chunkText, idx) => {
              this.add({
                ...base,
                anchor: `exercise-${groupKey}`,
                id: `${subject.id}:${chapter.id}:exercise:${problem.id || index}${idx > 0 ? `_${idx}` : ''}`,
                type: 'exercise',
                title: `${group.title || groupKey} · ${problem.id || index + 1}${idx > 0 ? ` (part ${idx + 1})` : ''}`,
                text: chunkText,
              });
            });
          });
        });
        // Quizzes
        Object.entries(lesson.quizzes || {}).forEach(([difficulty, list]) => {
          if (!Array.isArray(list)) return;
          list.forEach((quiz, index) => {
            const text = [quiz.question, flatten(quiz.options), flatten(quiz.explanation)].join(' ');
            const chunks = splitIntoChunks(text, 500 * 1024, 100);
            chunks.forEach((chunkText, idx) => {
              this.add({
                ...base,
                anchor: `practice-${difficulty}${idx > 0 ? `_part${idx}` : ''}`,
                id: `${subject.id}:${chapter.id}:quiz:${difficulty}:${quiz.id || index}${idx > 0 ? `_${idx}` : ''}`,
                type: 'quiz',
                title: `${difficulty} practice · ${chapter.name}${idx > 0 ? ` (part ${idx + 1})` : ''}`,
                text: chunkText,
              });
            });
          });
        });
        // Misconceptions
        (lesson.common_misconceptions || []).forEach((item, index) => {
          const text = flatten(item);
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `misconception-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:misconception:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'misconception',
              title: 'Common misconception',
              text: chunkText,
            });
          });
        });
        // Authored notes sections (Chapter Notes tab content)
        (lesson.notes?.sections || []).forEach((section, index) => {
          const text = [section.title, section.body, flatten(section.key_points), section.memory_hook].join(' ');
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `notes-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:notes:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'notes',
              title: section.title || `Chapter notes ${index + 1}`,
              text: chunkText,
            });
          });
        });
        // Formula sheet rows
        (lesson.notes?.formula_sheet || []).forEach((row, index) => {
          if (!row?.name && !row?.formula) return;
          const text = [row.name, row.formula, row.note].filter(Boolean).join(': ');
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `formula-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:formula:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'formula',
              title: row.name || `Formula ${index + 1}`,
              text: chunkText,
            });
          });
        });
        // Authored exam questions (mark-weighted model answers)
        (lesson.exam_questions || []).forEach((item, index) => {
          const steps = (item.answer_steps || []).map((s) => (typeof s === 'string' ? s : s?.text || '')).filter(Boolean);
          const text = [item.question, steps.join(' '), item.final_answer].filter(Boolean).join(' ');
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `examq-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:examq:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'examq',
              title: `${item.marks || ''}-mark exam question`.trim(),
              text: chunkText,
            });
          });
        });
        // Mind maps
        const branches = lesson.mind_maps?.branches || [];
        branches.forEach((branch, index) => {
          const text = [branch.concept, flatten(branch.sub_nodes), branch.connections].join(' ');
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `mindmap-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:mindmap:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'mindmap',
              title: lesson.mind_maps.title || 'Mind map',
              text: chunkText,
            });
          });
        });
        // Flowcharts
        (lesson.flowcharts || []).forEach((flow, index) => {
          const text = flatten(flow.steps);
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `flow-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:flow:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'flowchart',
              title: flow.title,
              text: chunkText,
            });
          });
        });
        // Visualizations
        (lesson.visualizations || []).forEach((visual, index) => {
          const props = visual.visualizationProperties || {};
          const text = [props.title, props.type, flatten(props.markers), flatten(props.bars), flatten(props.labels), visual.syllabusSource].join(' ');
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `visual-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:visual:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'visual',
              title: props.title || `Visual ${index + 1}`,
              text: chunkText,
            });
          });
        });
        // Shortcuts
        (lesson.vedic_math_shortcuts || []).forEach((shortcut, index) => {
          const text = flatten(shortcut);
          const chunks = splitIntoChunks(text, 500 * 1024, 100);
          chunks.forEach((chunkText, idx) => {
            this.add({
              ...base,
              anchor: `shortcut-${index}${idx > 0 ? `_part${idx}` : ''}`,
              id: `${subject.id}:${chapter.id}:shortcut:${index}${idx > 0 ? `_${idx}` : ''}`,
              type: 'shortcut',
              title: shortcut.name || shortcut.title || 'Speed shortcut',
              text: chunkText,
            });
          });
        });
        // Concept maps
        if (lesson.concept_maps?.nodes) {
          for (const node of lesson.concept_maps.nodes) {
            const edges = (lesson.concept_maps.edges || []).filter(([a, b]) => a === node.id || b === node.id);
            const text = `${node.label} ${node.group || ''} ${edges.map((e) => e.join(' ')).join(' ')}`;
            const chunks = splitIntoChunks(text, 500 * 1024, 100);
            chunks.forEach((chunkText, idx) => {
              this.add({
                ...base,
                anchor: `concept-map${idx > 0 ? `_part${idx}` : ''}`,
                id: `${subject.id}:${chapter.id}:conceptmap:${node.id}${idx > 0 ? `_${idx}` : ''}`,
                type: 'conceptmap',
                title: `${node.label} — concept map`,
                text: chunkText,
              });
            });
          }
        }
      }
    }
    for (const chunk of textbookChunks()) {
      const chapterOkfTopics = okfIndex.topicsForChapter(chunk.subjectId, {
        id: chunk.chapterId, name: chunk.chapterName, topics: [],
      });
      this.add({ ...chunk, okfTopicIds: chapterOkfTopics.map((t) => t.id) });
    }
    for (const pack of supplements.packs || []) {
      const packOkfTopics = okfIndex.topicsForChapter(pack.subjectId, {
        id: pack.chapterId, name: pack.chapterName, topics: [],
      });
      this.add({
        okfTopicIds: packOkfTopics.map((t) => t.id),
        subjectId: pack.subjectId,
        subjectName: pack.subjectName,
        chapterId: pack.chapterId,
        chapterName: pack.chapterName,
        unitId: pack.unitId,
        anchor: `supplement-${pack.id}`,
        id: `${pack.subjectId}:${pack.chapterId}:supplement:${pack.id}`,
        docId: `supplement:${pack.id}`,
        type: 'supplement',
        title: pack.title,
        text: pack.text,
        source: pack.source,
        audience: pack.audience,
        exam: pack.exam,
        tags: pack.tags,
      });
    }
    for (const subject of subjects) {
      const chapterIds = subject.chapters.map((c) => c.id);
      for (const chapter of subject.chapters) {
        const neighbors = new Set(chapterIds.filter((id) => id !== chapter.id && subject.chapters.find((c) => c.id === id)?.unitId === chapter.unitId));
        this.graph.set(`${subject.id}:${chapter.id}`, neighbors);
      }
    }
    this.avgdl = this.chunks.reduce((sum, c) => sum + c.len, 0) / Math.max(this.chunks.length, 1);
    this.chunks.forEach((c, i) => {
      this.vectors[i] = c.vector;
    });
    this.nodeVectors = [];
    const graphEntries = [...this.graph.entries()]
      .sort(([a], [b]) => String(a).localeCompare(String(b)))
      .map(([key, neighbors]) => [key, [...neighbors].sort()]);
    const conceptEntries = [...this.conceptNodes.entries()]
      .sort(([a], [b]) => String(a).localeCompare(String(b)))
      .map(([key, node]) => [key, node.subjectId, node.chapterId, node.label]);
    this.graphVersion = crypto.createHash('sha256')
      .update(JSON.stringify({ graphEntries, conceptEntries }))
      .digest('hex')
      .slice(0, 16);
  }

  prefixBucket(term) {
    if (!this.vocabPrefix) {
      const buckets = new Map();
      for (const key of this.postings.keys()) {
        const prefix = key.slice(0, 2);
        let bucket = buckets.get(prefix);
        if (!bucket) {
          bucket = [];
          buckets.set(prefix, bucket);
        }
        bucket.push(key);
      }
      this.vocabPrefix = buckets;
    }
    return this.vocabPrefix.get(term.slice(0, 2));
  }

  expandQuery(query) {
    const base = tokenize(query);
    const expanded = new Set(base);
    for (const term of base) {
      // Fuzzy correction only applies to real words; compound bigrams and
      // tokens already in the vocabulary cannot resolve to a closer term.
      if (term.length < 4 || term.includes('_') || this.postings.has(term)) continue;
      const bucket = this.prefixBucket(term);
      if (!bucket) continue;
      const match = findClosestVocabularyTerm(term, bucket);
      if (match) expanded.add(match);
    }
    for (const term of [...expanded]) {
      for (const [key, values] of SYNONYMS) {
        if (term === key || term.startsWith(key) || (term.length >= 4 && key.startsWith(term))) {
          for (const value of values) tokenize(value).forEach((t) => expanded.add(t));
        }
      }
    }
    return [...expanded];
  }

  bm25(tokens, filter) {
    const scores = new Float32Array(this.chunks.length);
    const k1 = 1.35;
    const b = 0.72;
    const total = Math.max(this.activeCount, 1);
    for (const token of tokens) {
      const ids = this.postings.get(token);
      if (!ids) continue;
      const idf = Math.log(1 + (total - ids.length + 0.5) / (ids.length + 0.5));
      for (const id of ids) {
        const chunk = this.chunks[id];
        if (!chunk || chunk.deleted) continue;
        if (filter && !filter(chunk)) continue;
        const tf = chunk.tf[token] || 0;
        scores[id] += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * chunk.len) / this.avgdl)));
      }
    }
    return scores;
  }

  queryVector(tokens = []) {
    const query = new Float32Array(512);
    for (const token of tokens) {
      const tv = tokenVec(token);
      query[tv.single] += 1;
      for (const idx of tv.trigrams) query[idx] += 0.35;
    }
    let norm = 0;
    for (let i = 0; i < query.length; i += 1) norm += query[i] * query[i];
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < query.length; i += 1) query[i] /= norm;
    return query;
  }

  chunkById(id) {
    if (!id) return null;
    const index = this.byId.get(id);
    if (index !== undefined) {
      const chunk = this.chunks[index];
      if (chunk && !chunk.deleted) return chunk;
    }
    const chunk = this.chunks.find((item) => item && !item.deleted && item.id === id);
    return chunk || null;
  }

  chunkByKey(key) {
    if (!key) return null;
    const index = this.byKey.get(key);
    if (index === undefined) return null;
    const chunk = this.chunks[index];
    return chunk && !chunk.deleted ? chunk : null;
  }

  vectorSearch(tokens) {
    const query = new Float32Array(512);
    for (const token of tokens) {
      const tv = tokenVec(token);
      query[tv.single] += 1;
      for (const idx of tv.trigrams) query[idx] += 0.35;
    }
    let norm = 0;
    for (let i = 0; i < query.length; i += 1) norm += query[i] * query[i];
    norm = Math.sqrt(norm) || 1;
    const activeDims = [];
    const activeWeights = [];
    for (let i = 0; i < query.length; i += 1) {
      if (query[i] !== 0) {
        activeDims.push(i);
        activeWeights.push(query[i] / norm);
      }
    }
    const scores = new Float32Array(this.chunks.length);
    for (let i = 0; i < this.vectors.length; i += 1) {
      const chunk = this.chunks[i];
      if (!chunk || chunk.deleted) continue;
      const vec = this.vectors[i];
      let dot = 0;
      for (let k = 0; k < activeDims.length; k += 1) dot += activeWeights[k] * vec[activeDims[k]];
      scores[i] = dot;
    }
    return scores;
  }

  candidates(scores, limit, filter) {
    const out = [];
    for (let i = 0; i < scores.length; i += 1) {
      const chunk = this.chunks[i];
      if (!chunk || chunk.deleted) continue;
      if (filter && !filter(chunk)) continue;
      if (scores[i] > 0) out.push({ id: i, score: scores[i] });
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, limit);
  }

  search(query, options = {}) {
    this.ensureBuilt();
    const started = performance.now();
    const normalized = String(query || '').trim();
    if (!normalized) return { results: [], diagnostics: { query: '', strategy: 'none', latencyMs: 0 } };
    const tokens = this.expandQuery(normalized);
    const subjectId = options.subjectId || null;
    const chapterId = options.chapterId || null;
    const chapters = Array.isArray(options.chapters) && options.chapters.length ? new Set(options.chapters) : null;
    const limit = Math.min(Math.max(Number(options.limit) || 8, 1), 30);
    const filter = (chunk) => (!subjectId || chunk.subjectId === subjectId) && (!chapterId || chunk.chapterId === chapterId) && (!chapters || chapters.has(chunk.chapterId));
    const softFilter = (chunk) => !subjectId || chunk.subjectId === subjectId;

    let bm25 = this.bm25(tokens, filter);
    let vector = this.vectorSearch(tokens);
    if (chapterId) {
      const hasSignal = this.candidates(bm25, 1, filter).length > 0;
      if (!hasSignal) bm25 = this.bm25(tokens, softFilter);
    }
    const bm25Top = this.candidates(bm25, 40, filter);
    const vecTop = this.candidates(vector, 40, filter);
    const scores = new Map();
    const add = (id, value) => scores.set(id, (scores.get(id) || 0) + value);
    bm25Top.forEach(({ id }, rank) => add(id, 1.0 / (12 + rank)));
    vecTop.forEach(({ id }, rank) => add(id, 0.78 / (12 + rank)));

    const phrase = normalized.toLowerCase();
    const qTokens = new Set(tokens);
    const hintedTypes = TYPE_HINTS.filter((hint) => hint.re.test(phrase)).flatMap((hint) => hint.types);
    const queryNorm = phrase.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    for (let id = 0; id < this.chunks.length; id += 1) {
      const chunk = this.chunks[id];
      if (!chunk || chunk.deleted) continue;
      let bonus = 0;
      const titleLower = chunk._lower ? chunk._lower.title : chunk.title.toLowerCase();
      const chapterLower = chunk._lower ? chunk._lower.chapterName : chunk.chapterName.toLowerCase();
      if (queryNorm && titleLower.includes(queryNorm)) bonus += 0.14;
      if (queryNorm && chapterLower.includes(queryNorm)) bonus += 0.12;
      if (queryNorm && queryNorm.includes(chapterLower)) bonus += 0.1;
      if (hintedTypes.includes(chunk.type)) bonus += 0.05;
      if (options.chapterId && chunk.chapterId === options.chapterId) bonus += 0.06;
      const textLower = chunk._lower ? chunk._lower.text : chunk.text.toLowerCase();
      let coverage = 0;
      for (const token of qTokens) if (textLower.includes(token)) coverage += 1;
      bonus += Math.min(0.08, (coverage / Math.max(qTokens.size, 1)) * 0.08);
      if (bonus) add(id, bonus);
    }

    const structural = new Set();
    for (const subject of subjects) {
      for (const chapter of subject.chapters) {
        const name = chapter.name.toLowerCase();
        const nameTokens = tokenize(name).filter((t) => !/^[0-9]/.test(t));
        const hits = nameTokens.filter((t) => qTokens.has(t)).length;
        if ((queryNorm && queryNorm.includes(name)) || (nameTokens.length && hits / nameTokens.length >= 0.6)) {
          structural.add(`${subject.id}:${chapter.id}`);
          for (const neighbor of this.graph.get(`${subject.id}:${chapter.id}`) || []) structural.add(`${subject.id}:${neighbor}`);
        }
      }
    }
    if (structural.size) {
      for (let id = 0; id < this.chunks.length; id += 1) {
        const chunk = this.chunks[id];
        if (!chunk || chunk.deleted) continue;
        if (structural.has(`${chunk.subjectId}:${chunk.chapterId}`)) add(id, 0.028);
      }
    }

    const qLexical = new Set(tokens);
    const qLexicalList = [...qLexical];
    const vectorOnlyThreshold = 0.27;
    const maxPerChapter = Math.max(1, Number(options.maxPerChapter) || 3);
    const maxTextbookPerChapter = Math.max(1, Number(options.maxTextbookPerChapter) || 1);
    const ranked = [...scores.entries()]
      .map(([id, score]) => ({ id, item: this.chunks[id], score }))
      .filter(({ id, item }) => item && !item.deleted && (qLexicalList.some((token) => item.tf && item.tf[token] !== undefined) || vector[id] >= vectorOnlyThreshold))
      .sort((a, b) => b.score - a.score);
    const perChapter = new Map();
    const perChapterTextbook = new Map();
    const results = [];
    for (const { item, score } of ranked) {
      if (item.type === 'textbook') {
        const textbookCount = perChapterTextbook.get(item.chapterId) || 0;
        if (textbookCount >= maxTextbookPerChapter) continue;
        perChapterTextbook.set(item.chapterId, textbookCount + 1);
      } else {
        const count = perChapter.get(item.chapterId) || 0;
        if (count >= maxPerChapter) continue;
        perChapter.set(item.chapterId, count + 1);
      }
      results.push({ ...item, score });
      if (results.length >= limit) break;
    }
    return {
      results,
      diagnostics: {
        query: normalized,
        expandedTerms: tokens.slice(0, 24),
        strategy: chapterId ? 'tree-filter + bm25 + hashed-vector + rrf' : 'bm25 + hashed-vector + graph-boost + rrf',
        candidates: this.activeCount,
        candidateCount: results.length,
        topScore: Math.round((Number(results[0]?.score) || 0) * 10000) / 10000,
        latencyMs: Math.round((performance.now() - started) * 10) / 10,
        intent: hintedTypes,
      },
    };
  }

  similar(chapterId, limit = 5) {
    this.ensureBuilt();
    const anchor = this.chunks.find((c) => c && !c.deleted && c.chapterId === chapterId && c.type === 'concept')
      || this.chunks.find((c) => c && !c.deleted && c.chapterId === chapterId);
    if (!anchor) return [];
    const scores = new Float32Array(this.chunks.length);
    for (let i = 0; i < this.vectors.length; i += 1) {
      const chunk = this.chunks[i];
      if (!chunk || chunk.deleted) continue;
      if (chunk.chapterId === chapterId) continue;
      let dot = 0;
      for (let j = 0; j < 512; j += 1) dot += anchor.vector[j] * this.vectors[i][j];
      scores[i] = dot;
    }
    return this.candidates(scores, limit * 4)
      .filter(({ id }) => this.chunks[id].type === 'concept' || this.chunks[id].type === 'overview')
      .slice(0, limit)
      .map(({ id }) => this.chunks[id]);
  }
}

let index;
export function getIndex() {
  if (!index) index = new HybridIndex();
  return index;
}

export function getConceptGraph(subjectId, chapterId) {
  const lesson = getLesson(subjectId, chapterId);
  if (lesson?.concept_maps?.nodes?.length) {
    return {
      title: lesson.concept_maps.title,
      nodes: lesson.concept_maps.nodes,
      edges: lesson.concept_maps.edges || [],
      source: 'Authored concept map',
    };
  }
  const chapter = getChapter(subjectId, chapterId);
  const fallbackTopics = (chapter?.topics || []).map((t) => typeof t === 'string' ? t : t.name || t.topic || '');
  const rawConcepts = lesson?.concepts?.length
    ? lesson.concepts.map((c) => c.name || c.title)
    : (fallbackTopics.length ? fallbackTopics : [chapter?.name || 'Core Concept', 'Fundamental Principles', 'Standard Methodology', 'Exam Problem Patterns', 'Real-World Applications']);
  const nodes = rawConcepts.map((name, i) => ({
    id: `n${i}`,
    label: name,
    group: i === 0 ? 'foundation' : i % 3 === 0 ? 'method' : i % 3 === 1 ? 'analysis' : 'concept',
  }));
  const edges = nodes.slice(1).map((node, i) => [nodes[Math.floor(i / 2)].id, node.id]);
  return { title: chapter?.name || lesson?.chapter || 'Chapter map', nodes, edges, source: lesson ? 'Derived from lesson concepts' : 'Derived from syllabus topics' };
}

export function projectChunk(r) {
  return {
    id: r.id,
    title: r.title,
    type: r.type,
    subjectId: r.subjectId,
    subjectName: r.subjectName,
    chapterId: r.chapterId,
    chapterName: r.chapterName,
    anchor: r.anchor,
    source: r.source,
    page: r.page ?? null,
    pdfPage: r.pdfPage ?? null,
    book: r.book ?? null,
    docId: r.docId,
    sectionPath: r.sectionPath,
    chunkIndex: r.chunkIndex,
    checksum: r.checksum,
  };
}

export function getCitations(results) {
  return results.map((r) => {
    const p = projectChunk(r);
    return {
      chunkId: p.id,
      title: p.title,
      chapterId: p.chapterId,
      subjectId: p.subjectId,
      chapter: p.chapterName,
      subject: p.subjectName,
      type: p.type,
      anchor: p.anchor,
      source: p.source,
      page: p.page,
      pdfPage: p.pdfPage,
      book: p.book,
      docId: p.docId,
      sectionPath: p.sectionPath,
      chunkIndex: p.chunkIndex,
      checksum: p.checksum,
    };
  });
}

export function getSourcePdfs() {
  return sources;
}

export const ragStats = () => {
  const index = getIndex();
  const active = index.built ? index.chunks.filter((c) => c && !c.deleted) : [];
  let graphEdges = 0;
  if (index.built) {
    for (const neighbors of index.graph.values()) graphEdges += neighbors.size;
  }
  return {
    indexed: index.built,
    chunks: active.length,
    documents: index.built ? index.docChunks.size : 0,
    graphNodes: index.built ? index.conceptNodes.size : 0,
    graphEdges,
    graphVersion: index.built ? index.graphVersion : null,
    textbookChunks: active.filter((c) => c.type === 'textbook').length,
    supplementChunks: active.filter((c) => c.type === 'supplement').length,
  };
};