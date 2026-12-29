import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();
const SUBJECTS = [
  { dir: 'mathematics', label: 'Mathematics' },
  { dir: 'science', label: 'Science' },
  { dir: 'social', label: 'Social Science' },
  { dir: 'english', label: 'English' },
];

const slugify = (value) => String(value || '')
  .toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

const text = (value) => (value == null ? '' : String(value).trim());
const words = (value) => text(value).split(/\s+/).filter(Boolean);

function normalizeSteps(raw) {
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list
    .flatMap((item) => String(item ?? '').split(/\r?\n/))
    .map((item) => item.trim())
    .filter(Boolean);
}

function extractAnswer(rawSteps, direct) {
  if (text(direct)) return text(direct);
  const answerLine = rawSteps.find((line) => /^(?:Final\s+)?Answer\s*[:=-]/i.test(line)
    || /^To Find\s*:/i.test(line)
    || /^Result\s*:/i.test(line));
  if (!answerLine) return '';
  return answerLine
    .replace(/^(?:Final\s+)?Answer\s*[:=-]\s*/i, '')
    .replace(/^To Find\s*:\s*/i, '')
    .replace(/^Result\s*:\s*/i, '')
    .trim();
}

function cleanSteps(rawSteps, answer) {
  const kept = rawSteps.filter((line) => !/^(?:Final\s+)?Answer\s*[:=-]/i.test(line));
  return kept.length ? kept : (answer ? [answer] : []);
}

function problemFromWorked(raw, index) {
  const rawSteps = normalizeSteps(raw.solution && raw.solution.length ? raw.solution : raw.board_mode);
  const answer = extractAnswer(rawSteps, raw.final_answer || raw.answer);
  const steps = cleanSteps(rawSteps, answer);
  return {
    id: text(raw.id) || `worked-${index + 1}`,
    kind: 'worked_example',
    question: text(raw.problem || raw.question),
    steps,
    final_answer: answer || steps[steps.length - 1] || '',
    ...(raw.topic ? { topic: text(raw.topic) } : {}),
    ...(raw.title ? { title: text(raw.title) } : {}),
    ...(raw.board_tip ? { board_tip: text(raw.board_tip) } : {}),
    ...(raw.exam_tip ? { exam_tip: text(raw.exam_tip) } : {}),
    ...(raw.speed_mode ? { speed_mode: text(raw.speed_mode) } : {}),
    ...(raw.competitive_shortcut ? { competitive_shortcut: text(raw.competitive_shortcut) } : {}),
  };
}

function problemFromExercise(raw, index, groupTitle) {
  const rawSteps = normalizeSteps(raw.solution || raw.steps);
  const answer = extractAnswer(rawSteps, raw.final_answer || raw.answer);
  const steps = cleanSteps(rawSteps, answer);
  const marks = Number(raw.marks);
  return {
    id: text(raw.id) || `exercise-${index + 1}`,
    kind: 'exercise',
    question: text(raw.question || raw.problem),
    steps,
    final_answer: answer || steps[steps.length - 1] || '',
    ...(Number.isFinite(marks) && marks > 0 ? { marks } : {}),
    ...(raw.difficulty ? { difficulty: text(raw.difficulty) } : {}),
    ...(raw.board_tip ? { board_tip: text(raw.board_tip) } : {}),
    ...(raw.exam_tip ? { exam_tip: text(raw.exam_tip) } : {}),
    ...(groupTitle ? { group: text(groupTitle) } : {}),
  };
}

function problemFromPractice(raw, index) {
  const rawSteps = normalizeSteps(raw.steps || raw.solution || raw.board_mode);
  const answer = extractAnswer(rawSteps, raw.final_answer || raw.answer);
  const steps = cleanSteps(rawSteps, answer);
  return {
    id: text(raw.id) || `practice-${index + 1}`,
    question: text(raw.question || raw.problem),
    steps,
    final_answer: answer || steps[steps.length - 1] || '',
    ...(Array.isArray(raw.hints) && raw.hints.length ? { hints: raw.hints.map(text).filter(Boolean) } : {}),
  };
}

function ensureDepth(body, extras = []) {
  let out = text(body);
  for (const extra of extras) {
    if (words(out).length >= 90) break;
    if (extra && !out.includes(extra)) out += ` ${extra}`;
  }
  return out;
}

function workedSection(chapterName, problems) {
  const topics = [...new Set(problems.map((item) => item.topic || item.title).filter(Boolean))];
  const base = `This worked-example section solves ${problems.length} authored examples from ${chapterName}. Each entry restates the original problem, then gives the complete worked method in source order: given data, relation or formula, substitution and result. The final answer is printed separately so students can check their own work before reading ahead. Teachers can switch to Teacher view for board tips, exam guidance and alternate methods attached to the example. Use these examples to learn the expected presentation before attempting the chapter exercises. Examples covered: ${topics.join('; ') || problems.map((item) => item.id).join(', ')}.`;
  return {
    id: 'worked_examples_solved',
    generatedBy: 'notes-solutions',
    title: `${chapterName} - Worked examples solved`,
    body: ensureDepth(base, ['Read the question, cover the solution, and write your own line-by-line method first.']),
    key_points: [
      `All ${problems.length} worked examples from ${chapterName} are included in source order.`,
      'Each example states the problem, full method and final answer separately.',
      'Teacher view shows board tips, speed methods and alternate shortcuts where authored.',
    ],
    memory_hook: `${chapterName}: identify the given data, write the relation, then show every step before the final answer.`,
    problems,
  };
}

function exerciseSection(chapterName, groupKey, group, problems) {
  const groupTitle = text(group.title) || groupKey;
  const ids = problems.map((item) => item.id).filter(Boolean);
  const base = `This exercise section solves all ${problems.length} problems from ${groupTitle} in ${chapterName}, in the original textbook order. Each entry includes the exact question, the authored step-by-step working and the final answer. Attempt each problem on paper first, then compare every line; if your answer differs, trace the first step where your working diverges. Teachers can switch to Teacher view for board tips, speed methods and exam guidance where the source lesson provides them. Every entry is derived from the chapter's authored lesson data. Problems covered: ${ids.join(', ')}.`;
  return {
    id: `exercise_${groupKey}_solved`,
    generatedBy: 'notes-solutions',
    title: `${groupTitle} - All problems solved`,
    body: ensureDepth(base, ['Write the given data before the working.']),
    key_points: [
      `All ${problems.length} problems from ${groupTitle} are included in source order.`,
      'Steps and final answers match the authored lesson data.',
      'Teacher view shows board tips and exam guidance where authored.',
    ],
    memory_hook: `${chapterName}: for ${groupTitle}, write the given data and relation first, then every step before the answer.`,
    problems,
  };
}

function practiceSection(chapterName, sets) {
  const levels = sets.map((set) => set.title).join('; ');
  const base = `This additional-practice section collects solved model-paper questions for ${chapterName}. Questions are grouped by level and retain the authored steps and final answers. Attempt each set under timed conditions, then check the complete working and revise any step that differs. Teachers can use the same sets for board-style practice and marking discussions. Every question is derived from the chapter's authored lesson data. Sets included: ${levels}.`;
  return {
    id: 'additional_practice',
    generatedBy: 'notes-solutions',
    title: `Additional Practice - ${chapterName} (solved)`,
    body: ensureDepth(base, [
      'Write the known values, choose the relation, and keep every intermediate equation visible for full marks.',
      'Verify the final answer before comparing it with the solution.',
    ]),
    key_points: [
      `Solved practice sets cover ${sets.reduce((sum, set) => sum + set.questions.length, 0)} model-paper questions.`,
      'Each question keeps its authored steps and final answer.',
      'Use the sets for timed board-style revision.',
    ],
    memory_hook: `${chapterName}: practise timed, show every step, and check the final answer against the worked solution.`,
    practiceSets: sets,
  };
}

function buildPracticeSets(lesson, chapterName) {
  const sets = [];
  for (const [level, items] of Object.entries(lesson.model_papers || {})) {
    if (!Array.isArray(items) || !items.length) continue;
    const questions = items.map(problemFromPractice).filter((item) => item.question && item.steps.length && item.final_answer);
    if (!questions.length) continue;
    sets.push({
      id: `additional_practice_${level}`,
      title: `${chapterName} - ${level.charAt(0).toUpperCase()}${level.slice(1)} level`,
      level,
      body: `Solved ${level}-level model-paper questions for ${chapterName}. Each question includes the authored steps and final answer for timed practice and board-style marking.`,
      questions,
    });
  }
  return sets;
}

function isGeneratedSection(section) {
  const id = text(section?.id);
  return section?.generatedBy === 'notes-solutions'
    || id === 'additional_practice'
    || id === 'worked_examples_solved'
    || /^exercise_/.test(id)
    || /_solved$/.test(id);
}

function readSourceLessons(dir) {
  const lessonsDir = path.join(ROOT, 'source', 'lessons', dir);
  return fs.readdirSync(lessonsDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      const slug = path.basename(file, '.json');
      const data = JSON.parse(fs.readFileSync(path.join(lessonsDir, file), 'utf8'));
      return { slug, data };
    });
}

function findLesson(lessons, noteSlug) {
  return lessons.find((lesson) => slugify(lesson.data.chapter) === noteSlug)
    || lessons.find((lesson) => text(lesson.data.id) === noteSlug)
    || lessons.find((lesson) => lesson.slug === noteSlug)
    || null;
}

export function updateSubjectNotes(dir) {
  const subject = SUBJECTS.find((item) => item.dir === dir);
  if (!subject) throw new Error(`Unknown notes subject: ${dir}`);
  const notesDir = path.join(ROOT, 'source', 'notes', dir);
  const lessons = readSourceLessons(dir);
  const files = fs.readdirSync(notesDir).filter((file) => file.endsWith('.json')).sort();
  let updated = 0;
  for (const file of files) {
    const filePath = path.join(notesDir, file);
    const noteSlug = path.basename(file, '.json');
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const lesson = findLesson(lessons, noteSlug);
    if (!lesson) throw new Error(`${subject.label}: no source lesson for notes pack ${file}`);
    const chapterName = text(lesson.data.chapter || raw.notes?.overview || noteSlug);
    const worked = (lesson.data.worked_examples || [])
      .map(problemFromWorked)
      .filter((item) => item.question && item.steps.length && item.final_answer);
    const exerciseSections = [];
    for (const [groupKey, group] of Object.entries(lesson.data.exercises || {})) {
      const problems = (group.problems || [])
        .map((item, index) => problemFromExercise(item, index, group.title))
        .filter((item) => item.question && item.steps.length && item.final_answer);
      if (!problems.length) continue;
      exerciseSections.push(exerciseSection(chapterName, groupKey, group, problems));
    }
    const practiceSets = buildPracticeSets(lesson.data, chapterName);
    const generated = [
      ...(worked.length ? [workedSection(chapterName, worked)] : []),
      ...exerciseSections,
      ...(practiceSets.length ? [practiceSection(chapterName, practiceSets)] : []),
    ];
    const kept = (raw.notes?.sections || []).filter((section) => !isGeneratedSection(section));
    const formulaGuideIndex = kept.findIndex((section) => section.id === 'formula-guide');
    const insertAt = formulaGuideIndex >= 0 ? formulaGuideIndex : kept.length;
    kept.splice(insertAt, 0, ...generated);
    raw.notes = { ...(raw.notes || {}), sections: kept };
    fs.writeFileSync(filePath, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
    updated += 1;
    const problemCount = worked.length + exerciseSections.reduce((sum, section) => sum + section.problems.length, 0);
    console.log(`UPDATED ${dir}/${file}: ${problemCount} solved problems + ${practiceSets.reduce((sum, set) => sum + set.questions.length, 0)} practice questions`);
  }
  console.log(`Done ${subject.label}: ${updated}/${files.length} notes packs.`);
  return updated;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const requested = process.argv.slice(2);
  const dirs = requested.length ? requested.map((arg) => {
    const match = SUBJECTS.find((subject) => subject.dir === arg || subject.label.toLowerCase() === arg.toLowerCase());
    if (!match) throw new Error(`Unknown subject argument: ${arg}`);
    return match.dir;
  }) : SUBJECTS.map((subject) => subject.dir);
  for (const dir of dirs) updateSubjectNotes(dir);
}
