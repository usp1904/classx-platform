import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLearningAids, getAllAidIds, getAgentSpec } from '../server/lib/learning-aids.js';
import { buildSharedContext, deriveProficiency } from '../server/lib/agents/context.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPECTED_32 = [
  'tldr', 'keyideas', 'bigpicture', 'chapteroverview', 'whyitmatters',
  'cheatsheet', 'recap', 'examnotes', 'mindmap', 'conceptmap',
  'flowchart', 'diagram', 'visualsummary', 'formulasheet',
  'solveliketeacher', 'shortcutmethods', 'mistakeguide', 'problempatterns',
  'workedexamples', 'causeeffect', 'processbreakdown', 'mechanism',
  'scientificstory', 'breakitdown', 'learnfromscratch', 'tutormode',
  'storymethodwithmemoryhooks', 'conceptconnections', 'learningpath', 'quizme',
  'eli', 'flashcards',
];

const aids = buildLearningAids('mathematics', 'real-numbers');
const byId = (payload, id) => payload.aids.find((aid) => aid.id === id);

test('agents: catalog is exactly the 32 specified skills', () => {
  assert.deepEqual(getAllAidIds(), EXPECTED_32);
  assert.equal(aids.aids.length, 32);
});

test('agents: every skill declares goal, reasoning, schema and handoff', () => {
  for (const id of EXPECTED_32) {
    const spec = getAgentSpec(id);
    assert.ok(spec, `missing spec for ${id}`);
    assert.ok(spec.goal && spec.goal.length >= 10, `${id} needs a pedagogical goal`);
    assert.ok(spec.reasoning && spec.reasoning.length >= 10, `${id} needs a reasoning strategy`);
    assert.ok(Array.isArray(spec.inputs) && spec.inputs.length > 0, `${id} needs declared inputs`);
    assert.ok(Array.isArray(spec.output) && spec.output.length > 0, `${id} needs an output schema`);
    assert.ok(Array.isArray(spec.handoff), `${id} needs a handoff list`);
  }
});

test('agents: ELI adapts complexity across levels 5/10/15/18', () => {
  const eli = byId(aids, 'eli').data;
  assert.deepEqual(eli.levels.map((l) => l.level), [5, 10, 15, 18]);
  assert.ok(eli.levels.every((l) => l.concepts.length > 0 && l.concepts.every((c) => c.text.length > 10)));
  const [l5, , , l18] = eli.levels;
  assert.ok(l5.maxSentenceWords <= 12, `ELI5 sentences must stay tiny, got ${l5.maxSentenceWords}`);
  assert.ok(l18.maxSentenceWords >= l5.maxSentenceWords, 'ELI18 must not be simpler than ELI5');
  assert.equal(eli.defaultLevel, 'eli10', 'guest/Class-X default level');
});

test('agents: flashcards cover basic, cloze and reverse modes', () => {
  const cards = byId(aids, 'flashcards').data.cards;
  assert.ok(Array.isArray(cards) && cards.length >= 6);
  assert.deepEqual([...new Set(cards.map((c) => c.mode))].sort(), ['basic', 'cloze', 'reverse']);
  assert.ok(cards.every((c) => c.front && c.back));
  assert.ok(cards.filter((c) => c.mode === 'cloze').every((c) => c.front.includes('___')));
});

test('agents: visual aids emit Mermaid sources and labelled relations', () => {
  assert.match(byId(aids, 'mindmap').data.mermaid, /^mindmap/);
  assert.match(byId(aids, 'flowchart').data.mermaid, /^flowchart/);
  const relations = byId(aids, 'conceptmap').data.relations;
  assert.ok(Array.isArray(relations) && relations.length > 0);
  assert.ok(relations.every((r) => r.from && r.to && r.label));
});

test('agents: QuizMe covers MCQ, true/false, fill-blank and scenario with adaptive target', () => {
  const quiz = byId(aids, 'quizme').data;
  const types = new Set(quiz.questions.map((q) => q.type));
  assert.ok(types.has('mcq') && types.has('true-false') && types.has('fill-blank'), `types present: ${[...types]}`);
  assert.ok(quiz.questions.every((q) => q.explanation));
  assert.ok(Array.isArray(quiz.scenario) && quiz.scenario.length > 0, 'scenario mode from exam questions');
  assert.ok(['simple', 'medium', 'complex'].includes(quiz.adaptive.targetDifficulty));
});

test('agents: shared context derives proficiency from learning history', () => {
  const guest = deriveProficiency(null);
  assert.equal(guest.level, 'beginner');
  const strong = deriveProficiency({ xp: 1500, practice: { attempts: 60, correct: 54, answered: 60 }, completedChapters: {} });
  assert.equal(strong.level, 'advanced');
  assert.equal(strong.targetDifficulty, 'complex');
  assert.equal(strong.eliDefaultLevel, 'eli18');

  const ctx = buildSharedContext({
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
    progress: { xp: 1500, practice: { attempts: 60, correct: 54, answered: 60 }, completedChapters: { 'mathematics:real-numbers': { at: '2026-12-01' } } },
  });
  assert.equal(ctx.topic, 'Real Numbers');
  assert.equal(ctx.proficiency.level, 'advanced');
  assert.ok(ctx.completedChapterIds.includes('mathematics:real-numbers'));
  assert.ok(ctx.curriculumStructure.subjectChapters.includes('polynomials'));
});

test('agents: strong history personalizes ELI default, QuizMe target and LearningPath completion', () => {
  const personalized = buildLearningAids('mathematics', 'real-numbers', {
    progress: { xp: 1500, practice: { attempts: 60, correct: 54, answered: 60 }, completedChapters: { 'mathematics:real-numbers': { at: '2026-12-01' } } },
  });
  assert.equal(byId(personalized, 'eli').data.defaultLevel, 'eli18');
  assert.equal(byId(personalized, 'quizme').data.adaptive.targetDifficulty, 'complex');
  const path = byId(personalized, 'learningpath').data;
  assert.deepEqual(path.levels.map((l) => l.level), [1, 2, 3, 4]);
  assert.ok(path.levels[0].completed === true, 'level 1 completed for a completed chapter');
  assert.ok(personalized.sharedContext.proficiency.level === 'advanced');
});

test('agents: existing LearningAids screen hosts the new renderers (no new page)', () => {
  const screen = fs.readFileSync(path.join(ROOT, 'web/src/screens/LearningAids.tsx'), 'utf8');
  for (const name of ['MermaidBlock', 'FlashcardDeck', 'QuizMeRunner', 'EliViewer']) {
    assert.ok(screen.includes(name), `LearningAids screen must use ${name}`);
  }
  assert.ok(!screen.includes('/ 30 Ready'), 'counts must be dynamic, not hardcoded 30');
  assert.ok(!screen.includes('>30 Learning Aids<'), 'heading count must be dynamic');
  const dashboard = fs.readFileSync(path.join(ROOT, 'web/src/screens/Dashboard.tsx'), 'utf8');
  assert.ok(!dashboard.includes('30 quick views'), 'dashboard copy must not hardcode the aid count');
});
