// Per-subject grounding + context-engineering audit. For one subject, maps
// every learning-aid response to three authored anchors:
//   1. core syllabus  -> chapter.topics (official topic list)
//   2. lesson concepts-> lesson.concepts / outcomes / theorems
//   3. textbook       -> lesson.source_references.topics_covered (+ NCERT web refs)
// and reports where a response is ungrounded, unattended, or off-syllabus.
//
// Usage: node scripts/grounding-audit.mjs <subjectId> [--write]
// Exits 1 if any required discrepancy remains, so it can gate CI.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLearningAids } from '../server/lib/learning-aids.js';
import { evaluateAids, AID_IDS } from '../server/lib/agents/aid-eval.js';
import { subjects, getLesson, getChapter } from '../server/lib/data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const subjectId = process.argv[2];
const write = process.argv.includes('--write');
const subject = subjects.find((s) => s.id === subjectId);
if (!subject) { console.error(`unknown subject: ${subjectId}`); process.exit(2); }

const STOP = new Set('the a an and or of to in on for with by from is are was were be been being this that these those it its as at into than then so such not no can may will shall should would could do does did have has had here there their they them we you your our i he she his her what which who whom whose when where why how all any each both more most other some very just also only own same too s t don now about above after again against below between during before under over out off up down once why'.split(/\s+/));
// Instructional / structural vocabulary that is legitimately not chapter prose.
const SCAFFOLD = new Set('step steps read solve attempt review check write identify start follow logic logical reasoning method methods apply applies applied use uses used used-in builds build build-on builds-on computed computed-by supports support proof depends depends-on causes related goal foundation algorithm application technique textbook ncert level levels unit units taught carefully difficulty simple medium complex question questions answer answers concept concepts example examples chapter learn study practice purpose relevant break write find calculate explain describe state derive verify observe record measure conclusion activity experiment marks mark score revise memorise remember recall technique techniques strategy shortcut shortcuts traditional mnemonic hook basic scenario reverse mistake cloze fill blank weightage carries section social science english language literature rule sentence definition pattern diagram think cause mystery bottom letter longest angled something useful thing nature means mean term theorem recap mindmap scratch eli5 eli10 eli15 eli18 eli quizme flashcards tldr keyideas bigpicture whyitmatters cheatsheet examnotes flowchart visualsummary formulasheet solveliketeacher shortcutmethods mistakeguide problempatterns workedexamples causeeffect processbreakdown mechanism scientificstory breakitdown learnfromscratch tutormode storymethodwithmemoryhooks conceptconnections learningpath flash cards curriculum applie carrie'.split(/\s+/));
const norm = (w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const tokens = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).map(norm).filter((w) => w.length > 3 && !STOP.has(w));
const sigTokens = (s) => new Set(tokens(s));

const PROCEDURAL = new Set(['learningpath', 'tutormode', 'chapteroverview']);

function leafStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) leafStrings(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) leafStrings(v, out);
  return out;
}
function breadcrumb(data) {
  return leafStrings(data).join(' ');
}

function coverage(anchors, blob) {
  const blobTokens = sigTokens(blob);
  const covered = [];
  const missing = [];
  for (const anchor of anchors) {
    const at = [...sigTokens(anchor)];
    if (at.length && at.some((w) => blobTokens.has(w))) covered.push(anchor);
    else missing.push(anchor);
  }
  return { covered: covered.length, missing };
}

const report = { subjectId, chapters: [], discrepancies: { renderingDefects: [], skillFail: [], lowCorpus: [], unattendedSyllabus: [], unattendedConcepts: [], unattendedTextbook: [], unsourced: [], suspicious: [] } };
const LOW_CORPUS = 40;

// Authored vocabulary across the whole curriculum (all subjects). A token that
// appears nowhere here and is not structural vocabulary is treated as a
// possible fabrication, not just a chapter-local miss.
const globalVocab = new Set();
for (const s of subjects) {
  for (const ch of s.chapters) {
    const lesson = getLesson(s.id, ch.id);
    if (!lesson) continue;
    for (const w of tokens(leafStrings(lesson).join(' '))) globalVocab.add(w);
    for (const ref of Object.values(lesson.source_references || {})) {
      for (const topic of ref.topics_covered || []) for (const w of tokens(topic)) globalVocab.add(w);
    }
  }
}

for (const chapter of subject.chapters) {
  const lesson = getLesson(subject.id, chapter.id);
  const meta = getChapter(subject.id, chapter.id) || chapter;
  if (!lesson) { report.discrepancies.skillFail.push(`${chapter.id}#missing-lesson`); continue; }
  const aids = buildLearningAids(subject.id, chapter.id);

  const syllabus = (meta.topics || []).map((t) => (typeof t === 'string' ? t : t.name)).filter(Boolean);
  const concepts = (lesson.concepts || []).map((c) => c.name || c.title).filter(Boolean);
  const outcomes = (lesson.outcomes || []).slice();
  const textbookTopics = Object.values(lesson.source_references || {}).flatMap((r) => r.topics_covered || []);
  const textbookBooks = Object.values(lesson.source_references || {}).map((r) => `${r.book_title} ${r.chapter}`);

  const aidBlobs = {};
  let allText = '';
  for (const aid of aids.aids) {
    const blob = breadcrumb(aid.data);
    aidBlobs[aid.id] = blob;
    allText += ` ${blob}`;
  }

  // 1. per-skill eval + corpus grounding
  for (const aid of aids.aids) {
    for (const s of leafStrings(aid.data)) {
      if (/\[object Object\]|\bNaN\b/.test(s)) {
        report.discrepancies.renderingDefects.push(`${chapter.id}#${aid.id} :: ${String(s).slice(0, 80)}`);
      }
    }
  }
  const corpus = `${JSON.stringify(lesson)} ${JSON.stringify(meta)} ${JSON.stringify(lesson.source_references || {})}`;
  const corpusTokens = sigTokens(corpus);
  for (const result of evaluateAids(aids)) {
    if (!result.ok) report.discrepancies.skillFail.push(`${chapter.id}#${result.id}${result.reason ? ` (${result.reason})` : ''}`);
    const blob = aidBlobs[result.id] || '';
    if (PROCEDURAL.has(result.id)) continue;
    const bt = [...sigTokens(blob)];
    if (!bt.length) continue;
    const share = Math.round((bt.filter((w) => corpusTokens.has(w)).length / bt.length) * 100);
    if (share < LOW_CORPUS) report.discrepancies.lowCorpus.push(`${chapter.id}#${result.id} ${share}%`);
  }

  // 2. syllabus / concept / textbook attendance across the whole aid set
  const syllabusCov = coverage(syllabus, allText);
  const conceptCov = coverage(concepts, allText);
  const textbookCov = coverage(textbookTopics, allText);
  for (const topic of syllabusCov.missing) report.discrepancies.unattendedSyllabus.push(`${chapter.id} :: ${topic}`);
  for (const concept of conceptCov.missing) report.discrepancies.unattendedConcepts.push(`${chapter.id} :: ${concept}`);
  for (const topic of textbookCov.missing) report.discrepancies.unattendedTextbook.push(`${chapter.id} :: ${topic}`);

  // 3. unsourced tokens: response words not present in any authored anchor
  const anchorTokens = new Set([
    ...corpusTokens,
    ...syllabus.flatMap((t) => [...sigTokens(t)]),
    ...textbookTopics.flatMap((t) => [...sigTokens(t)]),
    ...concepts.flatMap((t) => [...sigTokens(t)]),
    ...outcomes.flatMap((t) => [...sigTokens(t)]),
    ...textbookBooks.flatMap((t) => [...sigTokens(t)]),
    ...SCAFFOLD,
  ]);
  const offenders = {};
  const suspicious = {};
  for (const aid of aids.aids) {
    if (PROCEDURAL.has(aid.id)) continue;
    for (const w of tokens(aidBlobs[aid.id])) {
      if (!anchorTokens.has(w)) {
        offenders[w] = (offenders[w] || 0) + 1;
        if (!globalVocab.has(w)) suspicious[w] = (suspicious[w] || 0) + 1;
      }
    }
  }
  const topOffenders = Object.entries(offenders).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (topOffenders.length) report.discrepancies.unsourced.push({ chapterId: chapter.id, tokens: topOffenders });
  const topSuspicious = Object.entries(suspicious).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (topSuspicious.length) report.discrepancies.suspicious.push({ chapterId: chapter.id, tokens: topSuspicious });

  report.chapters.push({
    chapterId: chapter.id,
    name: chapter.name,
    aidCount: aids.aids.length,
    syllabus: { total: syllabus.length, covered: syllabusCov.covered, missing: syllabusCov.missing },
    concepts: { total: concepts.length, covered: conceptCov.covered, missing: conceptCov.missing },
    textbook: { total: textbookTopics.length, covered: textbookCov.covered, missing: textbookCov.missing },
  });
}

const sum = (k, f) => report.discrepancies[k].reduce((a, x) => a + (typeof x === 'number' ? x : 1), 0);
console.log(`\n=== ${subjectId} grounding audit ===`);
console.log(`chapters: ${report.chapters.length} | skills: ${AID_IDS.length}`);
console.log(`rendering defects   : ${report.discrepancies.renderingDefects.length}`);
console.log(`skill eval failures : ${report.discrepancies.skillFail.length}`);
console.log(`low-corpus aids     : ${report.discrepancies.lowCorpus.length}`);
console.log(`unattended syllabus : ${report.discrepancies.unattendedSyllabus.length}`);
console.log(`unattended concepts : ${report.discrepancies.unattendedConcepts.length}`);
console.log(`unattended textbook : ${report.discrepancies.unattendedTextbook.length}`);
console.log(`chapters w/ unsourced tokens: ${report.discrepancies.unsourced.length}`);
console.log(`suspicious/fabricated tokens: ${report.discrepancies.suspicious.length}`);
for (const key of ['renderingDefects', 'skillFail', 'lowCorpus', 'unattendedSyllabus', 'unattendedConcepts', 'unattendedTextbook']) {
  const list = report.discrepancies[key];
  if (list.length) {
    console.log(`\n-- ${key} (${list.length}) --`);
    for (const item of list.slice(0, 25)) console.log('  ' + item);
    if (list.length > 25) console.log(`  ... ${list.length - 25} more`);
  }
}
const unsourcedTotal = report.discrepancies.unsourced.reduce((a, x) => a + x.tokens.length, 0);
if (unsourcedTotal) {
  console.log('\n-- unsourced tokens (top per chapter) --');
  for (const row of report.discrepancies.unsourced.slice(0, 15)) console.log(`  ${row.chapterId}: ${row.tokens.map(([w, n]) => `${w}(${n})`).join(', ')}`);
}
if (report.discrepancies.suspicious.length) {
  console.log('\n-- suspicious tokens not in any authored lesson --');
  for (const row of report.discrepancies.suspicious) console.log(`  ${row.chapterId}: ${row.tokens.map(([w, n]) => `${w}(${n})`).join(', ')}`);
}

if (write) {
  const dir = path.join(ROOT, 'artifacts', 'grounding');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${subjectId}.json`), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nwrote artifacts/grounding/${subjectId}.json`);
}

const hardFailures = report.discrepancies.renderingDefects.length
  + report.discrepancies.skillFail.length
  + report.discrepancies.lowCorpus.length
  + report.discrepancies.unattendedSyllabus.length
  + report.discrepancies.unattendedConcepts.length
  + report.discrepancies.unattendedTextbook.length
  + report.discrepancies.suspicious.length;
process.exit(hardFailures === 0 ? 0 : 1);
