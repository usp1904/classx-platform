import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const SYLLABUS_DIR = path.resolve(ROOT, 'source', 'syllabus');
const TEXTBOOK_MANIFEST = path.resolve(ROOT, 'source', 'textbooks', 'manifest.json');

export const OKF_VERSION = 'OKF-v0.2';
const SYLLABUS_OKF_VERSION = 'OKF-v1';

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  };
};

const loadOkfSubject = (subjectId) => {
  const file = path.resolve(SYLLABUS_DIR, `${subjectId}_okf.json`);
  return readJson(file);
};

const loadCombinedOkf = () => readJson(path.resolve(SYLLABUS_DIR, 'combined_syllabus_okf.json'));
const loadTextbookManifest = () => readJson(TEXTBOOK_MANIFEST);

const textbookRecord = (entry = {}, manifest = {}) => ({
  okfVersion: `OKF-v${String(manifest?.okfVersion || '0.2')}`,
  rawVersion: String(manifest?.okfVersion || '0.2'),
  generatedAt: manifest?.generatedAt || null,
  subjectId: entry.subjectId || null,
  chapterId: entry.chapterId || null,
  chapterName: entry.chapterName || null,
  bookCode: entry.bookCode || null,
  pages: Number.isFinite(Number(entry.pages)) ? Number(entry.pages) : null,
  sha256: entry.sha256 || null,
});

// Normalize an OKF topic into a metadata record usable by retrieval + UI.
export const okfTopicRecord = (subjectId, topic) => ({
  subjectId,
  topicId: topic.id,
  topicName: topic.name,
  parentUnit: topic.parent_unit,
  difficulty: topic.difficulty || 'medium',
  estimatedPeriods: topic.estimated_periods || 0,
  tags: Array.isArray(topic.tags) ? topic.tags.filter(Boolean) : [],
  okfVersion: OKF_VERSION,
  board: 'CBSE',
  class: 'X',
  academicYear: '2026-27',
});

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const normKey = (value) => clean(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const slugKey = (value) => normKey(value).replace(/\s+/g, '_');
const words = (value) => new Set(normKey(value).split(' ').filter((w) => w.length > 3));

// Build a flat OKF topic index keyed by chapter id (derived from parent_unit -> chapter mapping).
export class OkfMetadataIndex {
  constructor() {
    this.topics = new Map();   // topicId -> record
    this.byChapter = new Map(); // chapterId -> topicId[]
    this.byUnit = new Map();   // unitId -> topicId[]
    this.byName = new Map();   // normalized topic name -> topicId
    this.byTag = new Map();    // normalized tag / slug -> topicId
    this.tags = new Map();     // tag -> topicId[]
    this.textbooks = new Map(); // subjectId:chapterId -> OKF v0.2 textbook record
    this.textbookManifest = null;
    this.loaded = false;
  }

  load() {
    const combined = loadCombinedOkf();
    if (!combined || !combined.okf) {
      this.loaded = false;
      return this;
    }
    const manifest = loadTextbookManifest();
    if (manifest && Array.isArray(manifest.chapters)) {
      this.textbookManifest = {
        rawVersion: String(manifest.okfVersion || '0.2'),
        okfVersion: `OKF-v${String(manifest.okfVersion || '0.2')}`,
        generatedAt: manifest.generatedAt || null,
        generator: manifest.generator || null,
        bundle: manifest.bundle || null,
        chapterCount: manifest.chapters.length,
      };
      for (const entry of manifest.chapters) {
        if (!entry?.subjectId || !entry?.chapterId) continue;
        this.textbooks.set(`${entry.subjectId}:${entry.chapterId}`, textbookRecord(entry, manifest));
      }
    }
    for (const [subjectId, okfSubject] of Object.entries(combined.okf)) {
      const units = okfSubject.knowledge_units || [];
      for (const unit of units) {
        this.byUnit.set(unit.id, (this.byUnit.get(unit.id) || []).concat(units.map((u) => u.id)));
        for (const topic of unit.topics || []) {
          const rec = okfTopicRecord(subjectId, topic);
          rec.subjectId = subjectId;
          this.topics.set(topic.id, rec);
          this.byName.set(normKey(topic.name), topic.id);
          this.byTag.set(slugKey(topic.name), topic.id);
          this.byUnit.set(unit.id, (this.byUnit.get(unit.id) || []).concat([topic.id]));
          for (const tag of rec.tags) {
            this.byTag.set(tag.toLowerCase(), topic.id);
            this.tags.set(tag, (this.tags.get(tag) || []).concat([topic.id]));
          }
          const chapterKey = rec.tags.map((t) => t.toLowerCase()).find((t) => t.length > 4 && !['mathematics', 'science', 'english', 'social', 'social-science', 'writing skills with grammar'].includes(t));
          if (chapterKey) {
            this.byChapter.set(chapterKey, (this.byChapter.get(chapterKey) || []).concat([topic.id]));
          }
        }
      }
    }
    this.loaded = true;
    return this;
  }

  topicsForTags(tags) {
    if (!tags || !tags.length) return [];
    const ids = new Set();
    for (const tag of tags) {
      for (const id of this.tags.get(tag) || []) ids.add(id);
    }
    return [...ids].map((id) => this.topics.get(id));
  }

  topic(topicId) {
    return this.topics.get(topicId) || null;
  }

  findByName(name) {
    const key = normKey(name);
    if (!key) return null;
    const exact = this.byName.get(key) || this.byTag.get(slugKey(name));
    if (exact) return this.topics.get(exact) || null;
    const wanted = words(name);
    if (!wanted.size) return null;
    let best = null;
    let bestScore = 0;
    for (const rec of this.topics.values()) {
      const have = words(rec.topicName);
      let hits = 0;
      for (const w of wanted) if (have.has(w)) hits += 1;
      if (!hits) continue;
      const score = hits / wanted.size + hits / Math.max(have.size, 1);
      if (hits === wanted.size && score > bestScore) {
        best = rec;
        bestScore = score;
      }
    }
    return best;
  }

  textbookForChapter(subjectId, chapterId) {
    const resolvedSubject = subjectId || '';
    const resolvedChapter = chapterId || '';
    if (!resolvedSubject || !resolvedChapter) return null;
    return this.textbooks.get(`${resolvedSubject}:${resolvedChapter}`) || null;
  }

  // Align an authored curriculum chapter (id, name, official topics) to OKF metadata topics.
  topicsForChapter(subjectId, chapter = {}) {
    if (!this.loaded) return [];
    const ids = new Set();
    const add = (rec) => { if (rec) ids.add(rec.topicId); };
    for (const raw of chapter.topics || []) {
      add(this.findByName(typeof raw === 'string' ? raw : raw?.name || raw?.topic || ''));
    }
    const chapterNames = [chapter.name, chapter.id, ...(chapter.topics || []).map((t) => (typeof t === 'string' ? t : t?.name || t?.topic || ''))]
      .map(clean)
      .filter(Boolean);
    for (const name of chapterNames) {
      const slug = slugKey(name);
      for (const id of this.byChapter.get(slug) || []) ids.add(id);
      add(this.findByName(name));
    }
    // Fallback: token overlap with subject-scoped OKF topic names.
    if (!ids.size) {
      for (const rec of this.topics.values()) {
        if (subjectId && rec.subjectId !== subjectId) continue;
        const wanted = new Set(chapterNames.flatMap((name) => [...words(name)]));
        const have = words(rec.topicName);
        let hits = 0;
        for (const w of wanted) if (have.has(w)) hits += 1;
        if (hits >= 2 && hits / Math.max(have.size, 1) >= 0.5) ids.add(rec.topicId);
      }
    }
    const textbook = this.textbookForChapter(subjectId, chapter.id);
    return [...ids]
      .map((id) => this.topics.get(id))
      .filter(Boolean)
      .map((rec) => ({
        id: rec.topicId,
        name: rec.topicName,
        subjectId: rec.subjectId,
        parentUnit: rec.parentUnit,
        difficulty: rec.difficulty,
        estimatedPeriods: rec.estimatedPeriods,
        tags: rec.tags,
        okfVersion: OKF_VERSION,
        textbook,
      }));
  }

  stats() {
    const manifest = this.textbookManifest;
    return {
      loaded: this.loaded,
      topicCount: this.topics.size,
      tagCount: this.tags.size,
      unitCount: this.byUnit.size,
      okfVersion: OKF_VERSION,
      syllabusFormat: SYLLABUS_OKF_VERSION,
      textbookOkfVersion: manifest?.okfVersion || null,
      textbookVersion: manifest?.rawVersion || null,
      textbookChapters: this.textbooks.size,
      textbookGeneratedAt: manifest?.generatedAt || null,
    };
  }
}

export const okfIndex = new OkfMetadataIndex().load();

export const okfAlignResult = (chunk, okfIdx = okfIndex) => {
  // Attach OKF metadata to a RAG chunk for metadata-aligned retrieval.
  const explicitTopicId = chunk.topicId || chunk.okfTopicId || null;
  const topicId = explicitTopicId
    || (Array.isArray(chunk.okfTopicIds) ? chunk.okfTopicIds[0] : null);
  const topicMatch = topicId
    ? okfIdx.topic(topicId)
    : (chunk.chapterName ? okfIdx.findByName(chunk.chapterName) : null);
  const chapterTopics = topicMatch
    ? [topicMatch]
    : (chunk.subjectId || chunk.chapterId ? okfIdx.topicsForChapter(chunk.subjectId, { id: chunk.chapterId, name: chunk.chapterName, topics: [] }) : []);
  const tags = topicMatch ? topicMatch.tags : [...new Set(chapterTopics.flatMap((t) => t.tags || []))];
  const textbook = chunk.subjectId && chunk.chapterId ? okfIdx.textbookForChapter(chunk.subjectId, chunk.chapterId) : null;
  return {
    ...chunk,
    okf: {
      version: OKF_VERSION,
      // Chapter-level metadata must not activate strict per-topic difficulty
      // filtering; only explicit topic-tagged chunks carry filterable difficulty.
      topic: topicMatch ? { id: topicMatch.topicId, name: topicMatch.topicName, difficulty: explicitTopicId ? topicMatch.difficulty : null } : null,
      tags,
      board: 'CBSE',
      class: 'X',
      academicYear: '2026-27',
      textbook: textbook ? { ...textbook } : null,
    },
  };
};

export const okfFilter = ({ difficulty, tags, board, class: cls, academicYear } = {}) => (chunk) => {
  const okf = chunk.okf || {};
  const topic = okf.topic;
  if (difficulty && topic && topic.difficulty && topic.difficulty !== difficulty) return false;
  if (tags && tags.length) {
    const chunkTags = okf.tags || [];
    if (!tags.some((t) => chunkTags.includes(t))) return false;
  }
  if (board && okf.board !== board) return false;
  if (cls && okf.class !== cls) return false;
  if (academicYear && okf.academicYear !== academicYear) return false;
  return true;
};
