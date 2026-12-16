import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const notesDir = path.join(root, 'source', 'notes', 'mathematics');

function safeStr(v) { return v == null ? '' : String(v); }

/* ------------------------------------------------------------------ */
/*  Indian-pedagogy helpers                                           */
/* ------------------------------------------------------------------ */

// Concept explanation in plain Indian-English with a relatable context.
function conceptNote(prob, chapterName) {
  const q = safeStr(prob.question).toLowerCase();
  const concept = chapterName.replace(/-/g, ' ');
  if (q.includes('hcf') || q.includes('highest common')) return `HCF means the biggest number that divides two or more numbers exactly. Think of it like cutting two cakes of different sizes into the largest possible equal pieces without any leftover. In ${concept}, we find HCF using Euclid's Division Algorithm.`;
  if (q.includes('lcm') || q.includes('least common')) return `LCM means the smallest number that two or more numbers divide into exactly. Like two buses leaving a stand at different intervals — when will they leave together again? That is LCM.`;
  if (q.includes('irrational') || q.includes('prove')) return `An irrational number cannot be written as a simple fraction p/q. √2 is irrational because its decimal never ends and never repeats. We prove it by contradiction: assume it is rational, then show the assumption breaks.`;
  if (q.includes('decimal') || q.includes('terminating') || q.includes('recurring')) return `A terminating decimal ends (like 0.75); a recurring decimal repeats forever (like 0.333...). To decide without dividing, look at the denominator in simplest form — only prime factors 2 and 5 mean it terminates.`;
  if (q.includes('polynomial') || q.includes('zero')) return `A polynomial is an expression like x² − 5x + 6. Its zeroes are the x-values where the graph touches the x-axis. The sum and product of zeroes relate to the coefficients by fixed formulas.`;
  if (q.includes('quadratic') || q.includes('x²') || q.includes('roots')) return `A quadratic equation is ax² + bx + c = 0. We solve it by factorisation, completing the square, or the quadratic formula, and the discriminant (b² − 4ac) tells us whether roots are real or imaginary.`;
  if (q.includes('pair of linear') || q.includes('consistent')) return `A pair of linear equations means two straight-line equations. Comparing ratios of coefficients tells us whether lines intersect (unique solution), are parallel (no solution), or coincide (infinitely many solutions).`;
  if (q.includes('triangle') || q.includes('similar') || q.includes('pythagoras')) return `Two triangles are similar if their angles are equal and sides are proportional (SSS, SAS, AA). In a right triangle, the square of the hypotenuse equals the sum of squares of the other two sides.`;
  if (q.includes('circle') || q.includes('tangent')) return `A tangent touches a circle at exactly one point and is perpendicular to the radius at that point. From an external point, two tangents to a circle are equal in length.`;
  if (q.includes('trigonometry') || q.includes('sin') || q.includes('cos')) return `Trigonometry studies right triangles. For an angle θ, sin θ = opposite/hypotenuse, cos θ = adjacent/hypotenuse, tan θ = opposite/adjacent. We draw the triangle and label sides before computing.`;
  if (q.includes('arithmetic') || q.includes('AP')) return `An Arithmetic Progression increases by a fixed difference each time (like 2, 5, 8, 11...). The nth term is a + (n−1)d and the sum of n terms is n/2[2a + (n−1)d].`;
  if (q.includes('coordinate') || q.includes('distance')) return `Coordinate geometry places points on a graph. The distance between (x₁,y₁) and (x₂,y₂) is √[(x₂−x₁)² + (y₂−y₁)²]; plot points before calculating.`;
  if (q.includes('surface area') || q.includes('volume') || q.includes('sphere') || q.includes('cylinder') || q.includes('cone')) return `Mensuration measures surface area (outer covering) and volume (space inside). Always state the formula, substitute with units, and give the final answer in cm² or cm³.`;
  if (q.includes('statistics') || q.includes('mean') || q.includes('median')) return `Statistics summarises data. Mean = total/count (direct, assumed-mean, or step-deviation method); median is the middle value; mode is the most frequent value.`;
  if (q.includes('probability')) return `Probability = favourable outcomes ÷ total outcomes, always between 0 and 1. List the sample space (coin: H,T; die: 1..6; cards: 52) and count favourable cases.`;
  return `This is a ${concept} problem. Identify the concept, write the relevant formula first, then apply it step-by-step.`;
}

// Relatable Indian real-life context (rupees, paise, kg, bus, temple prasadam, mandi).
function indianContext(question, chapterName) {
  const q = safeStr(question).toLowerCase();
  const examples = {
    hcf: 'A caterer has 420 samosas and 130 bottles of water. The largest number of identical gift boxes he can make (same items in each, none left) is HCF(420,130) = 10 — exactly like dividing prasadam equally among devotees in a temple.',
    lcm: 'Two buses leave Tambaram stand, one every 12 minutes and another every 18 minutes. They will leave together again after LCM(12,18) = 36 minutes — just like temple festival processions that coincide.',
    irrational: 'The diagonal of your smartphone screen or the golden ratio in the Konark Sun Temple is irrational — it exists as a real length but cannot be written as a simple fraction.',
    decimal: 'When you recharge your phone for ₹99.99, that is a terminating decimal (two digits after the point). A value like 0.333... never ends — like a Kolam pattern that repeats forever.',
    polynomial: 'Think of a polynomial like a crop-yield formula: yield = a × area² + b × area + c. The zeroes are the field sizes where the yield becomes zero.',
    quadratic: 'A ball thrown upward follows a quadratic path. The maximum height and time to land come from solving ax² + bx + c = 0 — just like calculating when a coconut falls from a tree.',
    triangle: 'If you need to find the height of a temple tower without climbing it, you use similar triangles — measure the shadow of a 1-metre stick and scale up.',
    circle: 'The rim of a temple wheel or a cycle wheel is a circle; the tangent is like a road just touching the wheel at one point without crossing it.',
    trigonometry: 'To find the height of a Qutub Minar-like tower from the ground, measure the angle of elevation and the distance from the base — that is trigonometry in action.',
    ap: 'Your pocket money increases by ₹50 every month: ₹500, ₹550, ₹600... That is an AP with first term 500 and common difference 50.',
    'pair of linear': 'Two shopkeepers sell the same item at different prices with different quantities — solving the pair tells you the cost price and quantity, like balancing a daily accounts book.',
    'coordinate geometry': 'Like marking your house and school on a Google Maps grid, coordinate geometry uses (x,y) to find distances between any two points.',
    statistics: 'Like your class marks across subjects — average (mean) tells your overall performance, the middle mark (median) shows the typical score, and the most repeated mark (mode) is what most students scored.',
    probability: 'Like drawing one ticket from a 100-ticket raffle — your chance of winning is 1/100, always between 0 (impossible) and 1 (certain).',
  };
  for (const [key, ex] of Object.entries(examples)) if (q.includes(key)) return ex;
  return `Think of this ${chapterName} problem like a daily calculation you already do — splitting items equally, comparing quantities, or measuring a distance — then apply the same logic here.`;
}

function givenToFind(question) {
  const q = safeStr(question);
  const mNum = q.match(/\b(\d{1,4})\b/g);
  const given = mNum ? `Given: Numbers mentioned — ${mNum.join(', ')}. Write these exactly as they appear in your answer.` : 'Given: Read the question statement carefully and write down every number, condition, and unit provided.';
  const toFind = q.includes('find') || q.includes('calculate') || q.includes('compute')
    ? `To find: The value asked in the question — state it clearly before you begin working.`
    : 'To find: Prove or show what the question asks; state the required result at the start.';
  return { given, toFind };
}

function formulaFor(question, chapterName) {
  const q = safeStr(question).toLowerCase();
  const fmap = {
    hcf: 'HCF by Euclid: Larger = Divisor × Quotient + Remainder; repeat till remainder = 0; last divisor is HCF.',
    lcm: 'LCM by Prime Factorisation: n = p₁ᵃ¹ × p₂ᵃ² × …; LCM = highest power of every prime present.',
    irrational: 'Proof by contradiction: assume rational p/q (coprime), square, force a common prime factor, contradict coprimality.',
    decimal: 'Terminating test: denominator in simplest form must have only prime factors 2 and 5.',
    polynomial: 'Zeroes–coefficients: sum = −b/a, product = c/a (for ax² + bx + c = 0).',
    quadratic: 'Quadratic formula: x = (−b ± √(b² − 4ac)) / 2a; discriminant D = b² − 4ac decides root nature.',
    'pair of linear': 'Consistency: compare a₁/a₂, b₁/b₂, c₁/c₂. Solve by substitution, elimination, or cross-multiplication.',
    triangle: 'Pythagoras: a² + b² = c². Similar triangles: corresponding sides proportional.',
    circle: 'Tangent ⟂ radius at point of contact; two tangents from an external point are equal.',
    trigonometry: 'sin θ = opp/hyp, cos θ = adj/hyp, tan θ = opp/adj; draw and label the right triangle first.',
    ap: 'nth term: aₙ = a + (n−1)d; Sum: Sₙ = n/2[2a + (n−1)d].',
    'coordinate geometry': 'Distance: √[(x₂−x₁)² + (y₂−y₁)²]. Section and area formulas as applicable.',
    'surface area': 'State the solid\'s formula (CSA/TSA/Volume), substitute values with units.',
    statistics: 'Mean (direct/assumed-mean/step-deviation), median (cumulative frequency), mode (modal class).',
    probability: 'P(E) = favourable outcomes ÷ total outcomes; list the sample space first.',
  };
  for (const [key, f] of Object.entries(fmap)) if (q.includes(key)) return f;
  return `Write the standard formula or theorem for this ${chapterName} topic before substituting values.`;
}

function teacherStep(stepText, stepNumber, totalMarks) {
  const s = safeStr(stepText).replace(/^Step\s*\d+\s*[:.]\s*/i, '').trim();
  const isEquation = /[=≠≤≥<>\+-\×\÷\²\³\√]/.test(s);
  const statement = isEquation ? `Write: ${s}` : `State: ${s}`;
  const justification = isEquation
    ? 'Each line must be a complete equation; the marking scheme awards marks for the equation chain, not just the final number.'
    : 'Write this as a formal statement with a reason — board marking pays for every justified step.'
  const examTip = isEquation
    ? 'Keep LHS = RHS balanced on every line. Never skip an intermediate equation.'
    : 'Use exact mathematical terms; avoid vague words like "it" or "this" without naming the quantity.'
  return {
    stepNumber,
    statement,
    working: s,
    justification,
    examTip,
    marks: Math.max(1, Math.floor(totalMarks / 3))
  };
}

function verification(finalAnswer, question) {
  const q = safeStr(question).toLowerCase();
  const fa = safeStr(finalAnswer);
  if (q.includes('hcf') || q.includes('lcm')) return `Verification: Multiply HCF × LCM and check it equals the product of the two numbers (valid for two numbers only). Substitute the HCF back into Euclid's steps to confirm the last non-zero divisor matches.`;
  if (q.includes('irrational') || q.includes('prove')) return `Verification: Re-read the last line — it must say "Therefore our assumption is false, hence ... is irrational" followed by Q.E.D. No calculation error in the contradiction step.`;
  if (q.includes('decimal')) return `Verification: If terminating, count decimal digits and confirm the denominator's prime factors are only 2 and 5 after simplifying the fraction.`;
  if (q.includes('quadratic') || q.includes('roots')) return `Verification: Substitute the root back into ax² + bx + c and confirm the result equals 0.`;
  if (q.includes('pair of linear')) return `Verification: Substitute both values into each original equation and confirm LHS = RHS for both.`;
  if (fa && fa.length > 0) return `Verification: Re-check the final answer against the question's demand (units, marks, and the exact value asked).`;
  return 'Verification: Confirm the result directly answers what the question asks, with correct units.';
}

function alternativeMethod(question, chapterName) {
  const q = safeStr(question).toLowerCase();
  if (q.includes('hcf') || q.includes('lcm')) return `Shortcut: For two numbers, HCF × LCM = product of the numbers. Use this to cross-check — but it does NOT work for three or more numbers (board trap!).`;
  if (q.includes('quadratic')) return `Shortcut: If coefficients are small, try factorisation by splitting the middle term before using the quadratic formula — it saves time in the board exam.`;
  if (q.includes('decimal')) return `Shortcut: For terminating decimals, just count the denominator's prime factors after simplifying — no long division needed.`;
  if (q.includes('ap')) return `Shortcut: To find a specific term, use aₙ directly instead of adding term by term; saves steps in long APs.`;
  if (q.includes('statistics')) return `Shortcut: For large data, use the assumed-mean or step-deviation method instead of the direct mean formula — less calculation, fewer errors.`;
  return `Alternative: Look for a Vedic-math or board-recognised shortcut only after you can solve by the standard method first.`;
}

function teacherStepFromQuestion(question, totalMarks) {
  // Generic step when authored solution steps are absent
  return {
    stepNumber: 1,
    statement: `Read the question and identify the concept: ${safeStr(question).slice(0, 80)}...`,
    working: safeStr(question),
    justification: 'The first mark in any board answer is for identifying the correct concept and formula.',
    examTip: 'Write the concept name and formula in the first line; examiners award the first mark here.',
    marks: 1
  };
}

function buildProblemSolution(prob, chapterName, totalMarks) {
  const question = safeStr(prob.question);
  const solution = Array.isArray(prob.solution) ? prob.solution : [safeStr(prob.solution)].filter(Boolean);
  const finalAnswer = safeStr(prob.final_answer || question);
  const authoredSteps = solution.length > 0
    ? solution.map((st, i) => teacherStep(st, i + 1, totalMarks))
    : [teacherStepFromQuestion(question, totalMarks)];
  const stepsMarks = authoredSteps.reduce((s, st) => s + st.marks, 0);
  const finalMarks = Math.max(1, totalMarks - stepsMarks);
  const marksBreakdown = authoredSteps.map((st) => `Step ${st.stepNumber}: ${st.marks} mark`).join(', ') + `, Final answer: ${finalMarks} mark = Total ${totalMarks} marks`;
  const commonPitfall = totalMarks >= 3
    ? 'Students often skip intermediate equations or jump straight to the final answer; board marking pays for every step shown.'
    : 'Students often give only the final value without writing the required statement or formula first.'
  return {
    id: safeStr(prob.id),
    question,
    conceptNote: conceptNote(prob, chapterName),
    indianContext: indianContext(question, chapterName),
    ...givenToFind(question),
    formula: formulaFor(question, chapterName),
    steps: authoredSteps,
    finalAnswer,
    verification: verification(finalAnswer, question),
    alternativeMethod: alternativeMethod(question, chapterName),
    marksBreakdown,
    commonPitfall,
    memoryHook: `Remember: ${safeStr(prob.memory_hook || 'Identify the concept, write the formula, show every step.')}`,
    teacherTip: totalMarks >= 3 ? 'Board tip: Write each step as a complete equation with LHS = RHS; the marking scheme awards step marks, not just the final answer.' : 'Board tip: State the formula and substitute values clearly; even a 1-mark answer needs the formula line.',
    source: 'NCERT exercise (solved in detail — Indian pedagogy, teacher-style)'
  };
}

function buildAdditionalPractice(modelPapers, chapterName) {
  const practiceSets = [];
  for (const [level, items] of Object.entries(modelPapers || {})) {
    if (!Array.isArray(items) || items.length === 0) continue;
    practiceSets.push({
      id: `additional_practice_${level}`,
      title: `Additional Practice — ${chapterName} (${level.charAt(0).toUpperCase() + level.slice(1)} level, CBSE model paper)`,
      body: `Solved CBSE model-paper questions from the ${level} level for ${chapterName}. Each question carries concept explanation, Indian-context example, step-by-step working with marks breakdown, verification, and teacher tip. Use these for timed practice after finishing the chapter exercises; they mirror the official 2026-27 board paper pattern and mark distribution.`,
      key_points: ['Match each step to the marking scheme to secure step marks', 'Identify the concept before choosing a method', 'Practise under timed conditions to build board-exam speed'],
      memory_hook: 'Model paper = board paper pattern; solve timed, check every step.',
      questions: items.map((q, idx) => {
        const steps = Array.isArray(q.steps) ? q.steps : [];
        return {
          id: safeStr(q.id || `mp-${level}-${idx + 1}`),
          question: safeStr(q.question),
          marks: steps.length,
          conceptNote: conceptNote({question: safeStr(q.question)}, chapterName),
          indianContext: indianContext(safeStr(q.question), chapterName),
          ...givenToFind(safeStr(q.question)),
          formula: formulaFor(safeStr(q.question), chapterName),
          steps: steps.map((st, i) => ({
            stepNumber: i + 1,
            statement: `Write: ${safeStr(st)}`,
            working: safeStr(st),
            justification: 'Model papers follow the board marking scheme; reproduce each step exactly.',
            examTip: 'Write steps in the same order as the marking scheme to secure every step mark.',
            marks: 1
          })),
          finalAnswer: safeStr(q.answer || ''),
          verification: verification(safeStr(q.answer || ''), safeStr(q.question)),
          alternativeMethod: alternativeMethod(safeStr(q.question), chapterName),
          marksBreakdown: steps.map((_, i) => `Step ${i + 1}: 1 mark`).join(', ') + `, Final answer: 1 mark = Total ${steps.length + 1} marks`,
          commonPitfall: 'Model-paper questions are often twisted versions of exercise questions; identify the underlying concept before solving.',
          memoryHook: 'Concept first, then steps; verify before you write the final answer.',
          teacherTip: 'Write the formula line first — examiners award the first mark for the correct formula.',
          source: 'CBSE model paper (solved — Indian pedagogy)'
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
      body: `Teacher-style solutions for every problem in ${group.title} of ${chapterName}. Each problem is worked out exactly as a teacher explains in class: concept named first, Indian-context example, given/to-find, relevant formula, step-by-step working with justification and marks per step, verification, alternative method, common mistake, memory hook, and teacher tip. Work through each problem independently before reading the solution, then check your steps against the working shown. This section covers all ${problems.length} problems of the exercise and is the primary revision material for board-exam step marking. Solve each problem on paper first, then compare your method with the teacher's method shown here to secure full step marks.`,
      key_points: ['Identify the concept/theorem before writing any step', 'Write every step as a complete statement or equation with justification', 'Show marks per step and total them to match the question mark weight', 'Verify your final answer and watch for the common mistake'],
      memory_hook: 'Concept first, then steps; every step earns its mark; verify before you finish.',
      problems
    });
  });

  const additionalPractice = buildAdditionalPractice(lesson.model_papers, chapterName);

  // Idempotent: drop any previously generated exercise/additional_practice sections.
  const keptSections = raw.notes.sections.filter((s) => !s.id.startsWith('exercise_') && s.id !== 'additional_practice' && !s.id.endsWith('_solved'));
  const formulaGuideIdx = keptSections.findIndex((s) => s.id === 'formula-guide');
  const insertAt = formulaGuideIdx >= 0 ? formulaGuideIdx : keptSections.length;
  keptSections.splice(insertAt, 0, ...exerciseSections);

  keptSections.push({
    id: 'additional_practice',
    title: 'Additional Practice — Model Papers & Previous Years (solved)',
    body: 'Solved CBSE model-paper questions (simple, medium, complex levels) for this chapter, plus the corresponding mark-weight drawn from the official 2026-27 board blueprint. Each question carries full step-by-step working, a marks breakdown showing how step marks are awarded, an exam tip, verification, and the common pitfall to avoid. Use these sets for timed practice after finishing the chapter exercises; they mirror the board paper pattern, mark distribution, and question typology (MCQ, very short answer, short answer, long answer, case-based) so students learn to manage time and maximise marks under exam conditions with accuracy and confidence.',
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
