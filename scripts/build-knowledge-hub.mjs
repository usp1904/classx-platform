import fs from 'node:fs';
import path from 'node:path';
import { subjects } from '../server/lib/data.js';
import { buildKnowledgeHub } from '../server/lib/knowledge-hub.js';

// The hub payload is split into two lazy halves so no single build chunk
// crosses the 500 kB warning line, and a video page downloads only the half
// for its subject. Halves by data bytes: A (mathematics + social-science,
// ~62%) and B (science + english, ~38%). Hub chapter data is disjoint
// between halves; the shared overlap is the manifest both files carry
// (generatedAt, total count, and the full subjects -> chapterIds index),
// so either half alone enumerates the whole set and loss is detectable.
// Integrity is proven by tests/knowledge-hub-halves.test.js (union = 67
// chapters, zero duplicated hub keys), not by duplicating chapter data.
const HALVES = [
  { file: 'knowledge-hub-a.json', subjectIds: ['mathematics', 'social-science'] },
  { file: 'knowledge-hub-b.json', subjectIds: ['science', 'english'] },
];
const LEGACY = path.resolve('web', 'src', 'data', 'knowledge-hub.json');
const generatedAt = new Date().toISOString();

const allHubs = {};
const subjectIndex = {};
for (const subject of subjects) {
  subjectIndex[subject.id] = [];
  for (const chapter of subject.chapters) {
    subjectIndex[subject.id].push(chapter.id);
    const hub = buildKnowledgeHub(subject.id, chapter.id);
    if (!hub) continue;
    allHubs[`${subject.id}:${chapter.id}`] = hub;
  }
}
const count = Object.keys(allHubs).length;

for (const half of HALVES) {
  const hubs = {};
  for (const subjectId of half.subjectIds) {
    for (const chapterId of subjectIndex[subjectId] || []) {
      const key = `${subjectId}:${chapterId}`;
      if (allHubs[key]) hubs[key] = allHubs[key];
    }
  }
  const payload = { generatedAt, count, subjects: subjectIndex, hubs };
  const out = path.resolve('web', 'src', 'data', half.file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(payload, null, 2));
  console.log(`wrote ${Object.keys(hubs).length} knowledge hubs (${half.subjectIds.join(' + ')}) to ${out}`);
}

if (fs.existsSync(LEGACY)) {
  fs.rmSync(LEGACY);
  console.log(`removed legacy single-file hub ${LEGACY}`);
}
console.log(`total ${count} knowledge hubs across ${HALVES.length} halves`);
