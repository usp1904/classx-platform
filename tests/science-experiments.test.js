import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLearningAids } from '../server/lib/learning-aids.js';
import { getVideoEntry, sortVideos } from '../server/lib/video-catalog.js';
import { isValidVideoId } from '../server/lib/youtube.js';
import { subjects } from '../server/lib/data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const science = subjects.find((s) => s.id === 'science');
const chapters = science.chapters.map((c) => c.id);

const BRANCH = {
  chemistry: [
    'chemical-reactions-and-equations', 'acids-bases-and-salts', 'metals-and-non-metals',
    'carbon-and-its-compounds', 'periodic-classification-of-elements',
  ],
  physics: [
    'light-reflection-and-refraction', 'human-eye-and-colourful-world', 'electricity',
    'magnetic-effects-of-electric-current',
  ],
  biology: [
    'life-processes', 'control-and-coordination', 'how-do-organisms-reproduce',
    'heredity-and-evolution', 'our-environment', 'management-of-natural-resources',
  ],
};
const chapterBranch = Object.fromEntries(
  Object.entries(BRANCH).flatMap(([branch, ids]) => ids.map((id) => [id, branch])),
);

const payloads = new Map(chapters.map((id) => [id, buildLearningAids('science', id)]));
const allExperiments = [...payloads.entries()].flatMap(([chapterId, payload]) =>
  (payload.scienceExperiments || []).map((exp) => ({ chapterId, exp })),
);

const COPY_PASTE = [
  /Read the concept/i,
  /Perform the activity described in the textbook/i,
  /works exactly as explained in the textbook/i,
  /Refer to your school science lab manual/i,
  /Related lab equipment/i,
  /Record observations as per your school/i,
];

test('science experiments: every physics/chemistry/biology chapter carries author recipes', () => {
  assert.equal(chapters.length, 15, 'expected 15 science chapters');
  for (const chapterId of chapters) {
    const experiments = payloads.get(chapterId).scienceExperiments || [];
    assert.ok(experiments.length >= 2, `${chapterId} needs at least 2 experiments, got ${experiments.length}`);
    for (const exp of experiments) {
      assert.equal(exp.branch, chapterBranch[chapterId], `${chapterId}/${exp.id} branch must be ${chapterBranch[chapterId]}`);
    }
  }
});

test('science experiments: no copy-paste textbook or lab-manual filler', () => {
  const blob = JSON.stringify(allExperiments);
  for (const pattern of COPY_PASTE) {
    assert.doesNotMatch(blob, pattern);
  }
});

test('science experiments: each experiment is a complete, teachable investigation', () => {
  for (const { chapterId, exp } of allExperiments) {
    const label = `${chapterId}/${exp.id}`;
    assert.match(exp.id, /^exp-/, `${label} needs a stable id`);
    assert.ok(exp.title.length >= 10, `${label} needs a title`);
    assert.ok(exp.objective.length >= 30, `${label} needs a concrete aim, got "${exp.objective}"`);
    assert.ok(Array.isArray(exp.materialsRequired) && exp.materialsRequired.length >= 3, `${label} needs 3+ materials`);
    assert.ok(exp.materialsRequired.every((m) => typeof m === 'string' && m.trim().length >= 3), `${label} has a bad material`);
    assert.ok(Array.isArray(exp.steps) && exp.steps.length >= 6, `${label} needs 6+ steps`);
    for (const step of exp.steps) {
      assert.ok(step.action && step.action.length >= 10, `${label} step action too thin: "${step.action}"`);
      assert.ok(step.watch && step.watch.length >= 8, `${label} step needs an observation cue: "${step.watch}"`);
    }
    const table = exp.observationTable;
    assert.ok(table && Array.isArray(table.columns) && table.columns.length >= 2, `${label} needs a table with 2+ columns`);
    assert.ok(Array.isArray(table.rows) && table.rows.length >= 3, `${label} needs 3+ observation rows`);
    assert.ok(table.rows.every((row) => Array.isArray(row) && row.length === table.columns.length), `${label} table rows must match columns`);
    assert.ok(exp.expectedResult.length >= 20, `${label} needs a concrete expected result`);
    assert.ok(exp.explanationLikeIm10.length >= 40, `${label} ELI10 explanation too short`);
    assert.match(exp.explanationLikeIm10, /[.!?]$/, `${label} ELI10 must end a sentence`);
    const teacher = exp.teacherSolution;
    assert.ok(teacher && teacher.whyItWorks.length >= 25, `${label} needs teacher reasoning`);
    assert.ok(Array.isArray(teacher.modelAnswer) && teacher.modelAnswer.length >= 2, `${label} needs a model answer`);
    assert.ok(Array.isArray(teacher.markingScheme) && teacher.markingScheme.length >= 1, `${label} needs a marking scheme`);
    assert.ok(teacher.markingScheme.every((m) => Number(m.marks) >= 1 && m.point && m.point.length >= 8), `${label} marking scheme invalid`);
    assert.ok(exp.conclusion.length >= 30, `${label} conclusion too short`);
    assert.doesNotMatch(exp.conclusion, /works exactly|as explained in the textbook/i, `${label} conclusion is tautological`);
    assert.ok(exp.realLifeConnection.length >= 15, `${label} needs a real-life link`);
    assert.ok(exp.safetyNote.length >= 10, `${label} needs a safety note`);
    assert.ok(Array.isArray(exp.concepts) && exp.concepts.length >= 1, `${label} must name the concept it grounds`);
  }
});

test('science experiments: experiment ids are unique within a chapter', () => {
  for (const chapterId of chapters) {
    const ids = (payloads.get(chapterId).scienceExperiments || []).map((exp) => exp.id);
    assert.equal(new Set(ids).size, ids.length, `${chapterId} has duplicate experiment ids`);
  }
});

test('science experiments: video is always a verified catalog pick (no hallucinated ids)', () => {
  for (const { chapterId, exp } of allExperiments) {
    const entry = getVideoEntry('science', chapterId);
    assert.ok(entry, `catalog entry missing for ${chapterId}`);
    const picks = sortVideos(entry.picks);
    assert.ok(exp.video, `${chapterId}/${exp.id} must attach a verified video`);
    assert.equal(exp.video.source, 'youtube-catalog');
    assert.equal(isValidVideoId(exp.video.videoId), true, `${chapterId}/${exp.id} invalid video id`);
    const match = picks.find((pick) => pick.id === exp.video.videoId);
    assert.ok(match, `${chapterId}/${exp.id} video ${exp.video.videoId} is not a catalog pick`);
    assert.ok(match.validatedTitle || match.title, 'catalog pick must carry a validated title');
    assert.ok(exp.video.title && exp.video.title.length >= 8, `${chapterId}/${exp.id} needs video title`);
    assert.ok(exp.video.channel && exp.video.channel.length >= 3, `${chapterId}/${exp.id} needs channel`);
    assert.ok(['concept-match', 'chapter-walkthrough'].includes(exp.video.match), `${chapterId}/${exp.id} unknown match label`);
    assert.match(exp.video.note, /browser|no app|privacy/i, `${chapterId}/${exp.id} note must explain in-browser playback`);
    if (exp.video.clip) {
      const { startSec, endSec } = exp.video.clip;
      assert.ok(Number.isInteger(startSec) && startSec >= 0, `${chapterId}/${exp.id} clip start invalid`);
      assert.ok(Number.isInteger(endSec) && endSec > startSec, `${chapterId}/${exp.id} clip end invalid`);
      assert.ok(endSec - startSec >= 10 && endSec - startSec <= 300, `${chapterId}/${exp.id} clip must be 10-300s`);
      const duration = Number(match.durationSec) || 0;
      if (duration > 0) assert.ok(endSec <= duration, `${chapterId}/${exp.id} clip ends past video`);
    }
  }
});

test('science experiments: chapter-specific practicals are present and correct', () => {
  const text = (chapterId) => JSON.stringify(payloads.get(chapterId).scienceExperiments);
  assert.match(text('chemical-reactions-and-equations'), /copper sulphate|CuSO4/i);
  assert.match(text('chemical-reactions-and-equations'), /rust|corrosion/i);
  assert.match(text('chemical-reactions-and-equations'), /2Mg|2 Mg|MgO/i);
  assert.match(text('acids-bases-and-salts'), /litmus/i);
  assert.match(text('acids-bases-and-salts'), /neutralis|NaOH.*HCl|salt and water/i);
  assert.match(text('metals-and-non-metals'), /conduct|circuit|bulb/i);
  assert.match(text('carbon-and-its-compounds'), /micelle|soap|hard water/i);
  assert.match(text('periodic-classification-of-elements'), /Mendeleev|triad|periodic/i);
  assert.match(text('life-processes'), /starch|iodine|photosynthesis/i);
  assert.match(text('life-processes'), /lime water|respiration|CO2/i);
  assert.match(text('control-and-coordination'), /reflex|reaction time|ruler/i);
  assert.match(text('how-do-organisms-reproduce'), /budding|yeast|vegetative/i);
  assert.match(text('heredity-and-evolution'), /Mendel|dominant|3:1|9:3:3:1/i);
  assert.match(text('light-reflection-and-refraction'), /angle of incidence|reflection|refraction/i);
  assert.match(text('human-eye-and-colourful-world'), /prism|dispersion|spectrum|scatter/i);
  assert.match(text('electricity'), /Ohm|V.?=.?IR|series|parallel/i);
  assert.match(text('magnetic-effects-of-electric-current'), /compass|magnetic field|solenoid|induction/i);
  assert.match(text('our-environment'), /food chain|biodegradable|10 percent|10%/i);
  assert.match(text('management-of-natural-resources'), /rainwater|harvest|erosion|percolat/i);
});

test('science experiments: renderer shows aim, materials, watch cues, table, ELI10, teacher answer and safe video', () => {
  const screen = fs.readFileSync(path.join(ROOT, 'web/src/screens/LearningAids.tsx'), 'utf8');
  for (const token of [
    'YouTubePlayer', 'observationTable', 'explanationLikeIm10', 'teacherSolution',
    'markingScheme', 'safetyNote', 'materialsRequired', 'expectedResult', 'realLifeConnection',
  ]) {
    assert.ok(screen.includes(token), `LearningAids.tsx must render ${token}`);
  }
  assert.match(screen, /no app|browser|privacy-enhanced|youtube-nocookie/i, 'renderer must explain in-browser privacy playback');
});
