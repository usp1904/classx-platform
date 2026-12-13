// Grounding proof: for representative chapters across all four subjects, show
// the authored lesson field each aid is derived from, the aid response, the
// eval verdict, and how much of the response vocabulary comes from the authored
// lesson corpus. Writes artifacts/learning-aids-proof.json and prints a report.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLearningAids } from '../server/lib/learning-aids.js';
import { evaluateAid } from '../server/lib/agents/aid-eval.js';
import { getLesson, getChapter } from '../server/lib/data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const cases = [
  ['mathematics', 'real-numbers'],
  ['science', 'light-reflection-and-refraction'],
  ['social-science', 'nationalism-in-india'],
  ['english', 'formal-letter'],
];

const firstText = (c = {}) => [c.explanation, c.purpose, c.key_points?.[0], c.real_life_application, c.real_life_example, c.day_to_day_usage?.[0]]
  .find((v) => typeof v === 'string' && v.trim().length > 10) || '';
const exercisesOf = (l) => Object.values(l?.exercises || {}).flatMap((g) => g.problems || []);
const stringify = (m) => (typeof m === 'string' ? m : JSON.stringify(m));
const firstQuiz = (l) => { const q = l?.quizzes ? Object.values(l.quizzes).flat()[0] : null; return q ? `${q.question} :: ${typeof q.explanation === 'string' ? q.explanation : q.explanation?.correct}` : ''; };

const SOURCE = {
  tldr: (l) => ({ field: 'lesson.outcomes[0]', value: (l.outcomes || [])[0] || '' }),
  recap: (l) => ({ field: 'lesson.concepts[].name', value: (l.concepts || []).slice(0, 3).map((c) => c.name || c.title).join(' | ') }),
  eli: (l) => ({ field: 'lesson.concepts[0].(explanation|purpose|key_points)', value: firstText(l.concepts?.[0]) }),
  solveliketeacher: (l) => {
    const ex = exercisesOf(l).find((e) => (e.solution_step_by_step || e.solution || []).length);
    return { field: 'lesson.exercises[].solution_step_by_step', value: (ex?.solution_step_by_step || ex?.solution || []).slice(0, 3).join(' | ') };
  },
  shortcutmethods: (l) => {
    const s = (l.vedic_math_shortcuts || [])[0];
    return { field: s ? 'lesson.vedic_math_shortcuts[].concept' : 'lesson.concepts[0]', value: s ? s.concept : firstText(l.concepts?.[0]) };
  },
  mistakeguide: (l) => ({ field: 'lesson.common_misconceptions[0]', value: stringify(l.common_misconceptions?.[0]) }),
  workedexamples: (l) => ({ field: 'lesson.worked_examples[0].board_mode(last)', value: (l.worked_examples?.[0]?.board_mode || []).slice(-1)[0] || '' }),
  scientificstory: (l) => {
    if (l.theorems?.length) return { field: 'lesson.theorems[0].(statement|historical_context)', value: [l.theorems[0].statement, l.theorems[0].historical_context].filter(Boolean).join(' | ') };
    return { field: 'lesson.concepts[].(explanation|purpose)', value: [firstText(l.concepts?.[0]), firstText(l.concepts?.[1])].filter(Boolean).join(' | ') };
  },
  quizme: (l) => ({ field: 'lesson.quizzes[0].(question|explanation)', value: firstQuiz(l) }),
  keyideas: (l) => ({ field: 'lesson.concepts[0].(explanation|real_life_*)', value: firstText(l.concepts?.[0]) }),
  cheatsheet: (l) => {
    if (l.theorems?.length) return { field: 'lesson.theorems[0].statement', value: l.theorems[0].statement };
    const s = (l.vedic_math_shortcuts || [])[0];
    return { field: s ? 'lesson.vedic_math_shortcuts[].concept' : 'lesson.concepts[0]', value: s ? s.concept : firstText(l.concepts?.[0]) };
  },
  formulasheet: (l) => {
    if (l.theorems?.length) return { field: 'lesson.theorems[0].statement', value: l.theorems[0].statement };
    const s = (l.vedic_math_shortcuts || [])[0];
    return { field: s ? 'lesson.vedic_math_shortcuts[].concept' : 'lesson.concepts[0]', value: s ? s.concept : firstText(l.concepts?.[0]) };
  },
  causeeffect: (l) => ({ field: 'lesson.concepts[0].(real_life_*|purpose)', value: firstText(l.concepts?.[0]) }),
  conceptconnections: (l) => ({ field: 'authored concept graph + shared cross-subject concept words', value: (l.concept_maps?.nodes || []).map((n) => n.label || n.name).join(' | ') || firstText(l.concepts?.[0]) }),
  learningpath: (l) => ({ field: 'lesson.prerequisite_nodes + outcomes', value: [...(l.prerequisite_nodes || []), ...(l.outcomes || [])].join(' | ') }),
};

function respond(id, d) {
  if (id === 'tldr') return d?.summary || '';
  if (id === 'recap') return `learned: ${(d?.learned || []).join('; ')} || remember: ${(d?.remember || [])[0] || ''}`;
  if (id === 'eli') return (d?.levels?.find((l) => l.level === 5)?.concepts || []).map((c) => c.text).join(' ');
  if (id === 'solveliketeacher') return `${d?.[0]?.question} -> ${(d?.[0]?.steps || []).map((s) => s.text).join(' ; ')} = ${d?.[0]?.finalAnswer}`;
  if (id === 'shortcutmethods') return `${d?.[0]?.name}: ${d?.[0]?.method}`;
  if (id === 'mistakeguide') return `${d?.[0]?.misconception} :: ${d?.[0]?.correction}`;
  if (id === 'workedexamples') return `${d?.[0]?.problem} => ${d?.[0]?.answer}`;
  if (id === 'scientificstory') return `${d?.discovery} :: ${d?.result}`;
  if (id === 'quizme') return `${d?.questions?.[0]?.question} :: ${d?.questions?.[0]?.explanation}`;
  if (id === 'keyideas') return `${d?.[0]?.title} :: ${d?.[0]?.realLife}`;
  if (id === 'cheatsheet') return `${d?.[0]?.name} :: ${d?.[0]?.statement}`;
  if (id === 'formulasheet') return `${d?.[0]?.name} :: ${d?.[0]?.statement}`;
  if (id === 'causeeffect') return `${d?.[0]?.cause} -> ${d?.[0]?.effect}`;
  if (id === 'conceptconnections') return `internal:${d?.internal?.nodes?.length || 0}, external:${(d?.external || []).map((x) => `${x.subjectName}/${x.concept}`).join(', ')}`;
  if (id === 'learningpath') return (d?.steps || []).map((s) => s.action).join(' -> ');
  return JSON.stringify(d).slice(0, 200);
}

const words = (s) => new Set(String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
function corpusShare(corpus, response) {
  const c = words(corpus); const r = words(response);
  if (!r.size) return 0;
  let hit = 0; for (const w of r) if (c.has(w)) hit += 1;
  return Math.round((hit / r.size) * 100);
}
const trim = (v, n) => { const s = String(v || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };

const proof = [];
for (const [subjectId, chapterId] of cases) {
  const aids = buildLearningAids(subjectId, chapterId);
  const lesson = getLesson(subjectId, chapterId);
  const chapter = getChapter(subjectId, chapterId);
  const corpus = JSON.stringify(lesson) + JSON.stringify(chapter);
  for (const [id, reader] of Object.entries(SOURCE)) {
    const data = aids.aids.find((a) => a.id === id)?.data;
    const src = reader(lesson);
    const response = respond(id, data);
    const verdict = evaluateAid(id, data);
    proof.push({
      subjectId, chapterId, skill: id,
      sourceField: src.field, source: trim(src.value, 240),
      response: trim(response, 240),
      evalOk: verdict.ok,
      corpusSharePct: corpusShare(corpus, response),
    });
  }
}

fs.mkdirSync(path.join(ROOT, 'artifacts'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'artifacts', 'learning-aids-proof.json'), `${JSON.stringify(proof, null, 2)}\n`);

for (const row of proof) {
  console.log(`\n[${row.subjectId}/${row.chapterId}] ${row.skill}  eval=${row.evalOk ? 'PASS' : 'FAIL'}  corpus=${row.corpusSharePct}%`);
  console.log(`  source (${row.sourceField}): ${row.source}`);
  console.log(`  response: ${row.response}`);
}
const minShare = Math.min(...proof.map((r) => r.corpusSharePct));
const avgShare = Math.round(proof.reduce((a, r) => a + r.corpusSharePct, 0) / proof.length);
console.log(`\nproof rows: ${proof.length} | eval pass ${proof.filter((r) => r.evalOk).length}/${proof.length} | corpus share avg ${avgShare}% min ${minShare}% -> artifacts/learning-aids-proof.json`);
