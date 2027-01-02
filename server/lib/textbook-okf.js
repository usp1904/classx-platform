import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const BUNDLE_BOOKS = path.join(DATA_DIR, 'okf-textbooks', 'books');

const SUBJECT_NAMES = {
  mathematics: 'Mathematics',
  science: 'Science',
  'social-science': 'Social Science',
};

const BOOK_NAMES = {
  mathematics: 'NCERT Mathematics - Textbook for Class X',
  science: 'NCERT Science - Textbook for Class X',
  'social-science': 'NCERT Social Science - Class X',
};

const unquote = (value) => {
  const trimmed = String(value || '').trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
};

function parseFrontmatter(raw) {
  const text = String(raw || '');
  if (!text.startsWith('---')) return { meta: {}, body: text };
  const end = text.indexOf('\n---', 3);
  if (end === -1) return { meta: {}, body: text };
  const block = text.slice(3, end);
  const body = text.slice(text.indexOf('\n', end + 1) + 1);
  const meta = {};
  for (const line of block.split('\n')) {
    if (!line || line.startsWith(' ') || line.startsWith('\t') || line.startsWith('#')) continue;
    const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!match) continue;
    meta[match[1]] = unquote(match[2]);
  }
  return { meta, body };
}

export function splitLong(text, max = 1200, overlap = 140) {
  const source = String(text || '');
  if (!source) return [''];
  const maxSize = Math.max(1, Number(max) || 1);
  const overlapBudget = Math.max(0, Math.min(Number(overlap) || 0, Math.floor(maxSize / 2)));
  if (source.length <= maxSize) return [source];

  const unitMax = Math.max(1, maxSize - overlapBudget);
  const splitOversized = (unit) => {
    if (unit.length <= unitMax) return [unit];
    const pieces = [];
    let current = '';
    for (const word of unit.split(/\s+/).filter(Boolean)) {
      if (word.length > unitMax) {
        if (current) {
          pieces.push(current);
          current = '';
        }
        for (let i = 0; i < word.length; i += unitMax) pieces.push(word.slice(i, i + unitMax));
        continue;
      }
      if (current && current.length + word.length + 1 > unitMax) {
        pieces.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current) pieces.push(current);
    return pieces.length ? pieces : [unit.slice(0, unitMax)];
  };

  const pickOverlap = (chunk, budget) => {
    if (budget <= 0) return '';
    const sentences = chunk.split(/(?<=[.!?])\s+/).filter(Boolean);
    let picked = '';
    for (let i = sentences.length - 1; i >= 0; i -= 1) {
      const candidate = picked ? `${sentences[i]} ${picked}` : sentences[i];
      if (candidate.length > budget) break;
      picked = candidate;
    }
    if (picked) return picked;
    const words = chunk.split(/\s+/).filter(Boolean);
    const tail = [];
    let length = 0;
    for (let i = words.length - 1; i >= 0; i -= 1) {
      const nextLength = length ? length + 1 + words[i].length : words[i].length;
      if (nextLength > budget) break;
      tail.unshift(words[i]);
      length = nextLength;
    }
    return tail.join(' ');
  };

  const units = [];
  for (const sentence of source.split(/(?<=[.!?])\s+/).filter(Boolean)) {
    units.push(...splitOversized(sentence));
  }

  const parts = [];
  let current = '';
  for (const unit of units) {
    if (!current) {
      current = unit;
      continue;
    }
    if (current.length + unit.length + 1 <= maxSize) {
      current = `${current} ${unit}`;
      continue;
    }
    parts.push(current.trim());
    const budget = Math.min(overlapBudget, Math.max(0, maxSize - unit.length - 1));
    const overlapText = pickOverlap(current, budget);
    current = overlapText ? `${overlapText} ${unit}` : unit;
  }
  if (current.trim()) parts.push(current.trim());
  return parts.length ? parts : [source.slice(0, maxSize)];
}

function pageChunks(meta, body) {
  const subjectId = meta['x-classx-subject'];
  const chapterId = meta['x-classx-chapter'];
  if (!subjectId || !chapterId || !SUBJECT_NAMES[subjectId]) return [];
  const chapterName = meta.title || chapterId;
  const chunks = [];
  const pattern = /^## Page (\d+)(?: \(book p\. (\d+)\))?$/;
  let current = null;

  const flush = () => {
    if (!current) return;
    const text = current.lines
      .join('\n')
      .replace(/^###\s*/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (text.length < 80) return;
    const page = current.bookPage ?? current.pdfPage;
    for (const [index, piece] of splitLong(text).entries()) {
      chunks.push({
        subjectId,
        subjectName: SUBJECT_NAMES[subjectId],
        chapterId,
        chapterName,
        unitId: null,
        anchor: `textbook-p${page}${index ? `-${index + 1}` : ''}`,
        id: `${subjectId}:${chapterId}:textbook:${page}:${index}`,
        type: 'textbook',
        title: `${chapterName} - page ${page}`,
        text: piece,
        page,
        pdfPage: current.pdfPage,
        source: BOOK_NAMES[subjectId],
        book: meta['x-classx-book-code'] || null,
      });
    }
  };

  for (const line of body.split('\n')) {
    const marker = line.match(pattern);
    if (marker) {
      flush();
      current = { pdfPage: Number(marker[1]), bookPage: marker[2] ? Number(marker[2]) : null, lines: [] };
      continue;
    }
    if (current && !line.startsWith('# ')) current.lines.push(line);
  }
  flush();
  return chunks;
}

let cache = null;

export function textbookChunks() {
  if (cache) return cache;
  const chunks = [];
  if (!fs.existsSync(BUNDLE_BOOKS)) {
    cache = chunks;
    return cache;
  }
  for (const subjectId of fs.readdirSync(BUNDLE_BOOKS)) {
    const folder = path.join(BUNDLE_BOOKS, subjectId);
    if (!fs.statSync(folder).isDirectory()) continue;
    for (const file of fs.readdirSync(folder)) {
      if (!file.endsWith('.md') || file === 'index.md') continue;
      const raw = fs.readFileSync(path.join(folder, file), 'utf8').replace(/\r\n?/g, '\n');
      const { meta, body } = parseFrontmatter(raw);
      chunks.push(...pageChunks(meta, body));
    }
  }
  cache = chunks;
  return cache;
}

export const textbookStats = () => ({
  chapters: new Set(textbookChunks().map((chunk) => `${chunk.subjectId}:${chunk.chapterId}`)).size,
  chunks: textbookChunks().length,
});
