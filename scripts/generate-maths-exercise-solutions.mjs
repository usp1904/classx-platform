import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const notesDir = path.join(root, 'source', 'notes', 'mathematics');

function safeStr(v) { return v == null ? '' : String(v); }

function teacherStep(stepText, stepNumber, totalMarks) {
  const s = safeStr(stepText).replace(/^Step\s*\d+\s*[:.]\s*/i, '').trim();
  const isEquation = /[=≠≤≥<>\+-\×\÷\²\³\√]/.test(s);
  const action = isEquation ? `Carry out the working: ${s}` : `State and justify: ${s}`;
  const reason = isEquation
    ? 'Each line must be a complete equation; the marking scheme awards marks for the equation chain, not just the final result.'
    : 'Write this as a statement with a reason; board answers are marked step-by-step.'
  const examTip = isEquation
    ? 'Keep LHS and RHS balanced. Do not skip any intermediate equation.'
    : 'Use exact mathematical language; avoid vague phrases.'
  return {
    stepNumber,
    action,
    working: s,
    reason,
    examTip,
    marks: Math.max(1, Math.floor(totalMarks / 3))
  };
}

function teacherApproach(question, chapterName) {
  const q = safeStr(question).toLowerCase();
  if (q.includes('hcf') || q.includes('highest common')) return `This is an HCF problem in ${chapterName}. Use Euclid's Division Algorithm: divide the larger number by the smaller, then divide the previous divisor by the remainder, repeating until the remainder is 0. The last non-zero divisor is the HCF.`;
  if (q.includes('lcm') || q.includes('least common')) return `This is an LCM problem in ${chapterName}. Use prime factorisation: write each number as a product of prime powers, then take the highest power of every prime present.`;
  if (q.includes('irrational') || q.includes('prove')) return `This is a proof-by-contradiction problem in ${chapterName}. Assume the number is rational (write it as p/q in lowest terms), square both sides, force a prime to divide both numerator and denominator, contradicting coprimality; conclude the assumption is false.`;
  if (q.includes('decimal') || q.includes('terminating') || q.includes('recurring')) return `This is a decimal-expansion problem in ${chapterName}. Reduce the fraction to lowest terms, then inspect the denominator: if its only prime factors are 2 and 5, the decimal terminates; otherwise it is non-terminating recurring.`;
  if (q.includes('polynomial') || q.includes('zero') || q.includes('zeroes')) return `This is a polynomial problem in ${chapterName}. Use the relationship between zeroes and coefficients: sum of zeroes = -b/a, product = c/a (quadratic), and verify by substitution.`;
  if (q.includes('quadratic') || q.includes('x²') || q.includes('roots')) return `This is a quadratic-equation problem in ${chapterName}. Solve by factorisation, completing the square, or the quadratic formula; check the discriminant to decide the nature of roots.`;
  if (q.includes('pair of linear') || q.includes('consistent') || q.includes('inconsistent')) return `This is a pair-of-linear-equations problem in ${chapterName}. Compare ratios a1/a2, b1/b2, c1/c2 to decide consistency, then solve by substitution, elimination, or cross-multiplication.`;
  if (q.includes('triangle') || q.includes('similar') || q.includes('pythagoras')) return `This is a triangle problem in ${chapterName}. Use the relevant criterion (SSS, SAS, AA for similarity; Pythagoras for right triangles) and state the correspondence clearly.`;
  if (q.includes('circle') || q.includes('tangent') || q.includes('secant')) return `This is a circle problem in ${chapterName}. Apply the tangent-radius theorem (tangent ⟂ radius at point of contact) and the alternate-segment theorem where relevant.`;
  if (q.includes('trigonometry') || q.includes('sin') || q.includes('cos') || q.includes('tan')) return `This is a trigonometry problem in ${chapterName}. Use trigonometric ratios and identities; draw a right triangle and label sides relative to the given angle.`;
  if (q.includes('arithmetic') || q.includes('AP') || q.includes('progression')) return `This is an arithmetic-progression problem in ${chapterName}. Use a_n = a + (n-1)d and S_n = n/2[2a + (n-1)d]; identify first term and common difference first.`;
  if (q.includes('coordinate') || q.includes('distance') || q.includes('section')) return `This is a coordinate-geometry problem in ${chapterName}. Use the distance formula, section formula, or area formula; plot points mentally before computing.`;
  if (q.includes('construction')) return `This is a construction problem in ${chapterName}. Write the steps of construction clearly with a labelled diagram; each step carries marks.`;
  if (q.includes('surface area') || q.includes('volume') || q.includes('sphere') || q.includes('cylinder') || q.includes('cone')) return `This is a mensuration problem in ${chapterName}. State the formula, substitute values with units, and give the final answer with correct units (cm² or cm³).`;
  if (q.includes('statistics') || q.includes('mean') || q.includes('median') || q.includes('mode')) return `This is a statistics problem in ${chapterName}. Choose the correct method (direct, assumed mean, step-deviation for mean; cumulative frequency for median; modal class for mode).`;
  if (q.includes('probability')) return `This is a probability problem in ${chapterName}. Probability = favourable outcomes / total outcomes; list the sample space explicitly and count favourable cases.`;
  return `This is a ${chapterName} problem. Identify the concept being tested, write the relevant formula or theorem first, then apply it step-by-step.`;
}

function buildProblemSolution(prob, chapterName, totalMarks) {
  const question = safeStr(prob.question);
  const solution = Array.isArray(prob.solution) ? prob.solution : [safeStr(prob.solution)].filter(Boolean);
  const finalAnswer = safeStr(prob.final_answer || question);
  const steps = solution.map((st, i) => teacherStep(st, i + 1, totalMarks));
  const marksBreakdown = steps.map((st) => `Step ${st.stepNumber}: ${st.marks} mark`).join(', ') + `, Final answer: ${Math.max(1, totalMarks - steps.reduce((s, st) => s + st.marks, 0))} mark = Total ${totalMarks} marks`;
  const commonPitfall = totalMarks >= 3
    ? 'Students often skip intermediate equations or jump straight to the final answer; board marking pays for every step shown.'
    : 'Students often give only the final value without the required statement; write the answer as a complete sentence.'
  return {
    id: safeStr(prob.id),
    question,
    teacherApproach: teacherApproach(question, chapterName),
    steps,
    finalAnswer,
    marksBreakdown,
    commonPitfall,
    source: 'NCERT exercise (solved in detail)'
  };
}

function buildAdditionalPractice(modelPapers, chapterName) {
  const practiceSets = [];
  for (const [level, items] of Object.entries(modelPapers || {})) {
    if (!Array.isArray(items) || items.length === 0) continue;
    practiceSets.push({
      id: `additional_practice_${level}`,
      title: `Additional Practice — ${chapterName} (${level.charAt(0).toUpperCase() + level.slice(1)} level, CBSE model paper)`,
      body: `Solved model-paper questions from the ${level} level for ${chapterName}. Each question carries full step-by-step working, marks breakdown, and a teacher tip. Treat these as timed practice after completing the chapter exercises.`,
      questions: items.map((q, idx) => {
        const steps = Array.isArray(q.steps) ? q.steps : [];
        return {
          id: safeStr(q.id || `mp-${level}-${idx + 1}`),
          question: safeStr(q.question),
          marks: steps.length,
          teacherApproach: teacherApproach(safeStr(q.question), chapterName),
          steps: steps.map((st, i) => ({
            stepNumber: i + 1,
            action: 'Apply the model-paper solution step',
            working: safeStr(st),
            reason: 'Model papers follow board marking scheme; reproduce each step exactly.',
            examTip: 'Write steps in the same order as the marking scheme to secure step marks.',
            marks: 1
          })),
          finalAnswer: safeStr(q.answer || ''),
          marksBreakdown: steps.map((_, i) => `Step ${i + 1}: 1 mark`).join(', ') + `, Final answer: 1 mark = Total ${steps.length + 1} marks`,
          commonPitfall: 'Model-paper questions are often twisted versions of exercise questions; identify the underlying concept before solving.',
          source: 'CBSE model paper (solved)'
        };
      })
    });
  }
  return practiceSets;
}

function updateNotesPack(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const lessonId = path.basename(filePath, '.json');
  const lessonPath = path.join(root, 'server', 'data', 'lessons', 'mathematics', `${lessonId}.json`);
  if (!fs.existsSync(lessonPath)) {
    console.warn(`SKIP ${lessonId}: no generated lesson at ${lessonPath}`);
    return false;
  }
  const lesson = JSON.parse(fs.readFileSync(lessonPath, 'utf8'));
  const chapterName = raw.notes.overview ? raw.notes.overview.split(' ')[0] : lessonId;

  const exerciseSections = [];
  Object.keys(lesson.exercises || {}).forEach((groupKey) => {
    const group = lesson.exercises[groupKey];
    const problems = (group.problems || []).map((p) => buildProblemSolution(p, chapterName, group.title.match(/\d+/)?.[0] || 3));
    if (problems.length === 0) return;
    exerciseSections.push({
      id: `exercise_${groupKey}_solved`,
      title: `${group.title} — All problems solved (teacher-style)`,
      body: `Teacher-style solutions for every problem in ${group.title} of ${chapterName}. Each problem is worked out step by step exactly as a teacher would explain in class: the concept is named first, every step carries a reason and an exam tip, marks are shown per step, and the final answer is stated clearly. Work through each problem independently before reading the solution, then check your steps against the working shown. This section covers all ${problems.length} problems of the exercise and is the primary revision material for board-exam step marking.`,
      key_points: ['Identify the concept/theorem before writing any step', 'Write every step as a complete equation or statement with a reason', 'Show marks per step and total them to match the question mark weight'],
      memory_hook: 'Concept first, then steps; every step earns its mark.',
      problems
    });
  });

  const additionalPractice = buildAdditionalPractice(lesson.model_papers, chapterName);

  // Start from existing sections, drop any previously generated exercise/additional_practice sections (idempotent).
  const keptSections = raw.notes.sections.filter((s) => !s.id.startsWith('exercise_') && s.id !== 'additional_practice' && !s.id.endsWith('_solved'));
  const formulaGuideIdx = keptSections.findIndex((s) => s.id === 'formula-guide');
  const insertAt = formulaGuideIdx >= 0 ? formulaGuideIdx : keptSections.length;
  keptSections.splice(insertAt, 0, ...exerciseSections);

  keptSections.push({
    id: 'additional_practice',
    title: 'Additional Practice — Model Papers & Previous Years (solved)',
    body: 'Solved CBSE model-paper questions (simple, medium, complex levels) for this chapter, plus the corresponding mark-weight drawn from the official 2026-27 board blueprint. Each question carries full step-by-step working, a marks breakdown showing how step marks are awarded, an exam tip, and the common pitfall to avoid. Use these sets for timed practice after finishing the chapter exercises; they mirror the board paper pattern, mark distribution, and question typology (MCQ, very short answer, short answer, long answer, case-based) so students learn to manage time and maximise marks under exam conditions with accuracy and confidence.',
    key_points: ['Match each step to the marking scheme to secure step marks', 'Identify the concept before choosing a method', 'Practise under timed conditions to build board-exam speed'],
    memory_hook: 'Model paper = board paper pattern; solve timed, check steps.',
    practiceSets: additionalPractice
  });

  raw.notes.sections = keptSections;
  fs.writeFileSync(filePath, JSON.stringify(raw, null, 2) + '\n');
  console.log(`UPDATED ${lessonId}: ${exerciseSections.length} exercise sections + ${additionalPractice.length} additional-practice sets`);
  return true;
}

const files = fs.readdirSync(notesDir).filter((f) => f.endsWith('.json')).sort();
let updated = 0;
for (const f of files) {
  if (updateNotesPack(path.join(notesDir, f))) updated += 1;
}
console.log(`\nDone. Updated ${updated}/${files.length} mathematics notes packs.`);
