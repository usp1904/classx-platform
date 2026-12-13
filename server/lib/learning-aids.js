import { getLesson, getChapter, subjects, subjectById } from './data.js';
import { getConceptGraph } from './rag.js';
import { AGENT_SPECS, getAgentSpec, getAgentSpecs } from './agents/registry.js';
import { buildSharedContext } from './agents/context.js';
import { buildEli, simplifyEli5 } from './agents/eli.js';
import { buildFlashcards, normalizeDifficulty, firstSentence } from './agents/flashcards.js';
import { mindmapSource, flowchartSource, conceptRelations, diagramSource } from './agents/mermaid.js';
import { buildTrueFalse, buildFillBlank } from './agents/quizmodes.js';

export { getAgentSpec, getAgentSpecs };

// Grounded concept text: the first substantive, authored field on a concept.
// Subjects store concept prose under different keys (explanation / purpose /
// key_points / real_life_* / day_to_day_usage); this keeps every aid sourced
// from real lesson content instead of empty placeholders.
function conceptText(c = {}) {
  const candidates = [
    c.explanation,
    c.purpose,
    Array.isArray(c.key_points) ? c.key_points[0] : '',
    c.real_life_application,
    c.real_life_example,
    Array.isArray(c.day_to_day_usage) ? c.day_to_day_usage[0] : c.day_to_day_usage,
  ];
  for (const value of candidates) {
    const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    if (text.length >= 10) return text;
  }
  return '';
}

// Catalog derived from the agent registry (single source of truth):
// 32 skills = original 30 + eli + flashcards, appended in spec order.
const AID_IDS = AGENT_SPECS.map((spec) => spec.id);

export const AID_LABELS = Object.fromEntries(AGENT_SPECS.map((spec) => [spec.id, spec.label]));

const AID_GROUPS = {};
for (const spec of AGENT_SPECS) {
  (AID_GROUPS[spec.group] ||= []).push(spec.id);
}

const ALL_AIDS = Object.values(AID_GROUPS).flat();

export function getAllAidIds() {
  return [...AID_IDS];
}

export function getAidLabel(aidId) {
  return AID_LABELS[aidId] || aidId;
}

export function getAidGroups() {
  return AID_GROUPS;
}

export function getAidGroup(aidId) {
  for (const [group, aids] of Object.entries(AID_GROUPS)) {
    if (aids.includes(aidId)) return group;
  }
  return 'other';
}

function firstNonEmpty(...values) {
  for (const v of values) {
    if (v != null && v !== '' && !(Array.isArray(v) && v.length === 0)) return v;
  }
  return null;
}

function safeStr(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.join(' ');
  return String(value);
}

function truncateWords(value, max) {
  const s = safeStr(value).replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const space = cut.lastIndexOf(' ');
  const head = space > max * 0.5 ? cut.slice(0, space) : cut;
  return `${head.replace(/[.,;:!?\-–—]+$/, '')}…`;
}

/**
 * ELI5-style explanation: simplifies complex text into 5-year-old language.
 */
function eli5(text) {
  return simplifyEli5(text);
}

/**
 * Build solved exercise with ELI5 step-by-step, comments per step, formulas, why it matters.
 */
function buildSolvedExercise(problem, subjectId) {
  const steps = (problem.solution_step_by_step || problem.solution || [])
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);
  const finalAnswer = problem.final_answer || problem.answer || '';
  const shortcut = problem.competitive_shortcut || problem.board_tip || '';
  const bookSource = problem.book_source || 'NCERT Textbook';

  const formulaUsed = extractFormulaUsed(steps, subjectId);
  // ELI5-ify each step with a per-step WHY (formula purpose when known)
  const eli5Steps = steps.map((s, i) => ({
    stepNumber: i + 1,
    text: s,
    eli5: eli5(s, subjectId),
    why: formulaUsed.formula ? formulaUsed.when : s,
    comment: s,
  }));

  return {
    id: problem.id || '',
    question: problem.question,
    eli5Question: eli5(problem.question, subjectId),
    steps: eli5Steps,
    finalAnswer,
    shortcut,
    formulaUsed,
    whyThisMethod: extractWhyThisMethod(shortcut),
    bookSource,
    difficulty: problem.difficulty || 'medium',
    memoryHook: problem.memoryHook || `Remember: ${truncateWords(problem.question, 40)}`,
  };
}

function extractFormulaUsed(text, subjectId) {
  const texts = (Array.isArray(text) ? text : [String(text || '')]).map((s) => String(s || ''));
  const formulaMap = {
    mathematics: [
      { pattern: /hcf|gcd|euclid/i, formula: 'HCF/GCD via Euclid\'s Algorithm', when: 'When finding the largest common divisor of two numbers' },
      { pattern: /lcm/i, formula: 'LCM via Prime Factorization', when: 'When finding the smallest common multiple' },
      { pattern: /a × b = lcm|a.*b.*lcm.*hcf/i, formula: 'a × b = LCM × HCF', when: 'To find one number when LCM, HCF and other number are known' },
      { pattern: /prime factorization|prime factor/i, formula: 'Prime Factorization', when: 'To break down composite numbers into prime factors' },
      { pattern: /decimal expansion|terminating decimal|denominator.*\b2\b.*\b5\b/i, formula: 'Denominator Prime Factor Rule', when: 'To check if a decimal terminates (only prime factors 2 and 5)' },
      { pattern: /quadratic formula|discriminant|ax²\s*\+\s*bx|\(-b\s*±|x²\s*[-+]\s*\d+\s*x/i, formula: 'Quadratic Formula: x = (-b ± √(b²-4ac)) / 2a', when: 'To solve ax² + bx + c = 0' },
      { pattern: /pythagoras|a²\s*\+\s*b²\s*=\s*c²/i, formula: 'a² + b² = c² (Pythagoras)', when: 'For right-angled triangles' },
    ],
    science: [
      { pattern: /photosynthesis/i, formula: '6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂', when: 'Photosynthesis — plants make food' },
      { pattern: /respiration/i, formula: 'C₆H₁₂O₆ + 6O₂ → 6CO₂ + 6H₂O + Energy', when: 'Cellular respiration — energy from food' },
      { pattern: /newton.*law|f = ma/i, formula: 'F = ma (Force = mass × acceleration)', when: 'Newton\'s Second Law' },
      { pattern: /ohm/i, formula: 'V = IR (Ohm\'s Law)', when: 'Electricity — voltage, current, resistance' },
    ],
    social_science: [],
  };
  const subjectFormulas = formulaMap[subjectId] || [];
  for (const { pattern, formula, when } of subjectFormulas) {
    if (texts.some((s) => pattern.test(s))) return { formula, when };
  }
  return { formula: '', when: '' };
}

function extractWhyThisMethod(shortcut) {
  if (!shortcut) return 'This method uses step-by-step logical reasoning as taught in NCERT.';
  return shortcut;
}

/**
 * Build science experiments with detailed steps.
 */
function buildScienceExperiments(lesson, chapterName) {
  const concepts = lesson.concepts || [];
  const experiments = [];

  concepts.forEach((c, i) => {
    const name = c.name || c.title || `Concept ${i + 1}`;
    const explanation = c.explanation || c.key_points?.[0] || '';
    const realLife = c.real_life_example || c.real_life_application || '';
    const dayToDay = c.day_to_day_usage || [];

    experiments.push({
      id: `exp-${i + 1}`,
      title: `Experiment: ${name}`,
      chapter: chapterName,
      objective: `To understand and verify: ${name}`,
      materialsRequired: ['NCERT Textbook', 'Notebook', 'Pen/Pencil', 'Related lab equipment (as per school lab)'],
      steps: [
        `Step 1: Read the concept "${name}" carefully from your NCERT textbook.`,
        `Step 2: Write down the definition: ${truncateWords(explanation, 120)}`,
        `Step 3: Perform the activity described in the textbook for this concept under teacher supervision.`,
        `Step 4: Record your observations in a table with columns: What I did, What I saw, What it means.`,
        `Step 5: Write the conclusion connecting to real life: ${truncateWords(realLife, 120)}`,
      ],
      observations: 'Record observations as per your school science lab manual. Note down measurements, colors, changes, and results.',
      conclusion: `The experiment confirms: ${name} works exactly as explained in the textbook.`,
      realLifeConnection: realLife || 'See textbook for real-life applications.',
      dayToDayUsage: dayToDay,
      safetyNote: 'Perform all experiments under teacher supervision. Wear safety goggles for chemistry experiments. Never taste chemicals.',
    });
  });

  return experiments;
}

/**
 * Build MCQ answers with detailed explanations.
 */
function buildMcqAnswers(quizzes) {
  return quizzes.map((q, i) => ({
    id: q.id || `mcq-${i + 1}`,
    question: q.question,
    eli5Question: eli5(q.question, 'general'),
    options: q.options || [],
    correctIndex: q.correct != null ? q.correct : 0,
    correctAnswer: q.options?.[q.correct] || '',
    explanation: q.explanation?.correct || q.explanation?.wrong_options || 'Refer to NCERT textbook for detailed explanation.',
    difficulty: q.difficulty || 'medium',
    memoryHook: q.memoryHook || `Remember: ${truncateWords(q.question, 40)}`,
  }));
}

/**
 * Build bibliography and equations at end of chapter.
 */
function buildBibliographyAndEquations(lesson, subjectId) {
  const theorems = lesson.theorems || [];
  const concepts = lesson.concepts || [];
  const shortcuts = lesson.vedic_math_shortcuts || [];

  const equations = [];
  const bibliography = [];

  theorems.forEach((t, i) => {
    if (t.statement) {
      equations.push({
        id: `eq-${i + 1}`,
        name: t.name,
        statement: t.statement,
        subject: subjectId,
        context: t.proposed_by?.name ? `Proposed by ${t.proposed_by.name} (${t.proposed_by.era})` : 'NCERT',
        realWorldUtility: t.real_world_utility || '',
      });
    }
  });

  bibliography.push({
    id: 'bib-1',
    title: 'NCERT Textbook — Class X',
    publisher: 'National Council of Educational Research and Training (NCERT)',
    year: '2026-27',
    subject: subjectId,
    chapter: lesson.chapter || lesson.title,
    type: 'Primary Textbook',
  });

  if (lesson.advanced_extensions) {
    bibliography.push({
      id: 'bib-2',
      title: 'Advanced Extensions — Mathematics Class X',
      publisher: 'ClassX Academic Reference',
      year: 'Latest Edition',
      subject: subjectId,
      type: 'Reference Practice',
    });
  }

  if (lesson.competitive_bridge_extensions) {
    bibliography.push({
      id: 'bib-3',
      title: 'Competitive Bridge — Mathematics Class X',
      publisher: 'NCERT Reference Practice',
      year: 'Latest Edition',
      subject: subjectId,
      type: 'Reference Practice',
    });
  }

  return { equations, bibliography };
}

/**
 * Build social studies historical data: dates, revolts, wars, renaissance, notes.
 */
function buildSocialStudiesData(lesson, chapterName) {
  const concepts = lesson.concepts || [];

  const historicalEvents = [];
  const revoltsAndWars = [];
  const renaissanceEvents = [];
  const importantDates = [];
  const questionNotes = [];

  concepts.forEach((c, i) => {
    const name = c.name || c.title || `Event ${i + 1}`;
    const explanation = c.explanation || '';
    const keyPoints = c.key_points || [];

    // Extract dates
    const dateMatches = safeStr(explanation).match(/\b(18|19|20)\d{2}\b/g) || [];
    dateMatches.forEach((d) => {
      importantDates.push({
        year: d,
        event: name,
        description: truncateWords(explanation, 150),
      });
    });

    const text = safeStr(explanation) + ' ' + safeStr(keyPoints.join(' '));

    if (/revolt|rebellion|uprising|mutiny|war|battle|independence|freedom/i.test(text)) {
      revoltsAndWars.push({
        name,
        type: /revolt|rebellion|uprising|mutiny/i.test(text) ? 'Revolt/Uprising' : /war|battle/i.test(text) ? 'War' : 'Movement',
        description: truncateWords(explanation, 200),
        significance: 'Important event in Indian/World history',
        memoryHook: `Remember ${name}: ${c.key_points?.[0] || ''}`,
      });
    }

    if (/renaissance|reformation|enlightenment|industrial|colon|imperial/i.test(text)) {
      renaissanceEvents.push({
        name,
        period: '14th–19th Century',
        description: truncateWords(explanation, 200),
        impact: 'Shaped modern world history',
      });
    }

    questionNotes.push({
      question: `What is ${name}?`,
      answer: safeStr(explanation),
      keyPoints,
      type: 'short_answer',
      marks: 3,
      memoryHook: c.key_points?.[0] || '',
    });
  });

  return {
    historicalEvents,
    revoltsAndWars,
    renaissanceEvents,
    importantDates: importantDates.slice(0, 20),
    questionNotes,
  };
}

export function buildLearningAids(subjectId, chapterId, opts = {}) {
  let chapter = getChapter(subjectId, chapterId);
  if (!chapter) {
    const sub = subjects.find((s) => s.id === subjectId) || subjects[0];
    if (sub && sub.chapters.length) {
      chapter = sub.chapters.find((c) => c.id === chapterId || c.id.includes(chapterId) || chapterId.includes(c.id)) || sub.chapters[0];
    }
  }

  if (!chapter) {
    chapter = {
      id: chapterId,
      name: chapterId ? chapterId.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()) : 'Chapter Study',
      subjectId: subjectId || 'mathematics',
      subjectName: subjectId ? subjectId.replace(/-/g, ' ').toUpperCase() : 'Mathematics',
      summary: `Master the foundational concepts and questions for ${chapterId}.`,
      topics: [],
      stats: { concepts: 4, quizzes: 5, examples: 3 },
    };
  }

  const effectiveChapterId = chapter.id || chapterId;
  const lesson = getLesson(subjectId, effectiveChapterId);
  const graph = getConceptGraph(subjectId, effectiveChapterId);

  const fallbackTopics = (chapter.topics || []).map((t) => (typeof t === 'string' ? t : t.name || t.topic || ''));
  const rawConcepts = (lesson && lesson.concepts && lesson.concepts.length)
    ? lesson.concepts
    : (fallbackTopics.length
      ? fallbackTopics.map((t) => ({
          name: t,
          title: t,
          explanation: `Key syllabus module: ${t}. Fundamental learning unit under ${chapter.name}.`,
          purpose: `Builds theoretical clarity and problem-solving capability in ${chapter.name}.`,
          key_points: [`Understand principles governing ${t}`, `Apply concepts to board exercises and competitive questions`],
          real_life_application: `Widely used in scientific analysis and real-life scenarios related to ${chapter.subjectName || subjectId}.`,
        }))
      : [
          {
            name: `${chapter.name} Fundamentals`,
            title: `${chapter.name} Fundamentals`,
            explanation: chapter.summary || `Comprehensive overview of ${chapter.name}.`,
            purpose: 'Master foundational definitions and principles',
            key_points: ['Understand core theorems and laws', 'Apply concepts to solve examination problems'],
            real_life_application: 'Foundation for higher secondary and competitive examinations',
          },
          {
            name: 'Standard Problem Framework',
            title: 'Standard Problem Framework',
            explanation: 'Methodology for breaking down complex examination problems systematically.',
            purpose: 'Maximise accuracy and step marks',
            key_points: ['Identify given parameters', 'Select appropriate governing equations', 'Verify final units'],
            real_life_application: 'Analytical problem solving and logical deduction',
          },
        ]
    );

  const concepts = rawConcepts;
  const theorems = (lesson && lesson.theorems) || [];
  const examples = (lesson && lesson.worked_examples) || [];
  const exercises = lesson && lesson.exercises ? Object.values(lesson.exercises).flatMap((g) => g.problems || []) : [];
  const quizzes = lesson && lesson.quizzes ? Object.values(lesson.quizzes).flat() : [];
  const misconceptions = (lesson && lesson.common_misconceptions) || [];
  const examQuestions = Array.isArray(lesson?.exam_questions) ? lesson.exam_questions : [];
  const shortcuts = (lesson && lesson.vedic_math_shortcuts) || [];
  const mindMaps = (lesson && lesson.mind_maps) || null;
  const conceptMaps = (lesson && lesson.concept_maps) || null;
  const flowcharts = (lesson && lesson.flowcharts) || [];
  const visualizations = (lesson && lesson.visualizations) || [];
  const chapterStats = chapter ? chapter.stats : {};

  // Foundation layer: shared context (curriculum structure + proficiency
  // from learning history). Agents below read it for personalization;
  // opts.progress is optional (guest/static builds pass none).
  const sharedContext = buildSharedContext({ subjectId, chapterId: effectiveChapterId, progress: opts?.progress || null });

  // ---- Source References ----
  const source_references = lesson?.source_references || {};
  const web_references = lesson?.web_references || [];
  const educational_disclaimer = lesson?.educational_disclaimer || 'This content is for educational purposes only.';

  // ---- TL;DR ----
  const tldrSummary = firstNonEmpty(
    lesson && lesson.outcomes && lesson.outcomes[0],
    chapter && chapter.summary
  ) || `This chapter covers ${chapter.name}. Study the concepts, solve the exercises, and revise using the learning aids below.`;
  const tldr = {
    title: 'TL;DR',
    summary: tldrSummary,
    points: (lesson?.outcomes || []).slice(0, 5),
    takeaway: (lesson?.outcomes || []).slice(-1)[0] || tldrSummary,
  };

  // ---- Key Ideas ----
  const keyideas = concepts.slice(0, 6).map((c, i) => ({
    id: `key-${i}`,
    title: c.name || c.title || 'Key Concept',
    explanation: c.explanation || c.purpose || c.key_points?.[0] || '',
    eli5: eli5(c.explanation || c.purpose || '', subjectId),
    realLife: c.real_life_example || c.real_life_application || c.day_to_day_usage
      || (Array.isArray(c.key_points) ? c.key_points[0] : '') || c.explanation || c.purpose || '',
  }));

  // ---- Big Picture ----
  const bigpictureOutcomes = lesson && lesson.outcomes ? lesson.outcomes.slice(0, 5) : [
    `Understand the core concepts of ${chapter.name}`,
    `Apply knowledge to solve problems`,
    `Connect learning to real-life situations`,
  ];
  const bigpicture = {
    title: 'Big Picture',
    problem: concepts[0]?.purpose || chapter?.summary || `What ${chapter.name} enables you to understand and solve.`,
    fit: `${chapter.unitName || chapter.unitId || subjectId} · chapter ${sharedContext.curriculumStructure.order || ''} of ${sharedContext.curriculumStructure.totalChapters || ''}`.trim(),
    interactions: bigpictureOutcomes,
    summary: bigpictureOutcomes[0] || '',
  };

  // ---- Chapter Overview ----
  const chapteroverview = {
    title: 'Chapter Overview',
    summary: chapter && chapter.summary ? chapter.summary : `This chapter covers ${chapter.name} in the CBSE Class X curriculum.`,
    sections: concepts.slice(0, 8).map((c) => ({
      title: c.name || c.title || 'Section',
      objective: c.purpose || c.explanation || c.key_points?.[0] || '',
    })),
  };

  // ---- Why It Matters ----
  const whyitmatters = concepts.slice(0, 5).map((c) => {
    const reason = c.real_life_example || c.real_life_application || c.purpose || c.explanation || c.key_points?.[0] || '';
    return {
      concept: c.name || c.title || 'Concept',
      title: c.name || c.title || 'Concept',
      reason,
      summary: reason,
      realWorld: reason,
      exam: chapter.marks ? `Carries weightage in the ${chapter.marks}-mark board section` : (chapter.examWeightage ? `Exam weightage: ${chapter.examWeightage}` : ''),
      practical: c.real_life_example || c.real_life_application || '',
    };
  });

  // ---- Cheat Sheet ----
  const cheatsheet = [
    ...theorems.slice(0, 3).map((t) => ({ name: t.name, statement: t.statement || '', type: 'theorem', kind: 'formula', formula: t.statement || '' })),
    ...concepts.slice(0, 3).map((c) => ({ name: c.name || c.title, statement: conceptText(c), type: 'concept', kind: 'definition' })),
  ];

  // ---- Recap ----
  const recap = {
    title: 'Recap',
    learned: concepts.slice(0, 6).map((c) => c.name || c.title || 'Concept'),
    remember: concepts
      .map((c) => (Array.isArray(c.key_points) && c.key_points[0])
        || c.purpose || c.real_life_application || c.real_life_example
        || c.day_to_day_usage || firstSentence(c.explanation || '') || '')
      .filter(Boolean)
      .slice(0, 6),
  };

  // ---- Exam Notes ----
  const examnotes = [
    ...examQuestions.map((q, index) => ({
      id: q.id || `exam-q-${index + 1}`,
      kind: 'question',
      frequency: q.marks >= 4 ? 'high' : 'medium',
      type: `Exam Question (${q.marks} mark${q.marks === 1 ? '' : 's'})`,
      marks: q.marks,
      content: `Q: ${q.question}`,
      steps: Array.isArray(q.answer_steps) ? q.answer_steps : [],
      answer: q.final_answer || '',
      memoryHook: q.memory_hook || '',
    })),
    ...theorems.slice(0, 2).map((t) => ({ kind: 'formula', frequency: 'medium', type: 'Theorem', content: `Theorem: ${t.name} — ${t.statement || ''}` })),
    ...exercises.slice(0, 3).map((e) => ({ kind: 'question', frequency: 'medium', type: 'Practice Question', content: `Q: ${e.question}` })),
    ...misconceptions.slice(0, 2).map((m) => ({ kind: 'definition', frequency: 'medium', type: 'Common Mistake', content: `Avoid: ${m.misconception || m}. Correct: ${m.correction || ''}` })),
  ];

  // ---- Solved Exercises (Solve Like a Teacher) ----
  const solveliketeacher = exercises.length > 0
    ? exercises.map((ex) => buildSolvedExercise(ex, subjectId))
    : concepts.slice(0, 3).map((c, i) => ({
        id: i + 1,
        question: `Explain the fundamental concept of ${c.name || c.title} and outline its primary application.`,
        steps: [
          `Identify the core definition and syllabus context of ${c.name || c.title}.`,
          `Analyze the governing principles or rules outlined in the CBSE curriculum.`,
          `Work through a representative application example step-by-step.`,
          `Verify conclusions against textbook standards and write concise exam conclusions.`,
        ],
        finalAnswer: `Demonstrated mastery of ${c.name || c.title} according to CBSE standards.`,
        shortcut: 'State definition first, highlight key terms, and frame points sequentially for maximum marks.',
        memoryHook: `${c.name || c.title}: Definition → Principle → Step Proof → Application.`,
      }));

  // ---- Worked Examples ----
  const workedexamples = examples.length > 0
    ? examples.map((ex) => ({
        id: ex.id || ex.topic || 'example',
        title: ex.topic || ex.title || 'Worked Example',
        problem: ex.problem || ex.title || '',
        steps: ex.board_mode || ex.solution || [],
        reasoning: ex.board_mode || ex.solution || [],
        lesson: ex.topic || ex.title || '',
        difficulty: normalizeDifficulty(ex.difficulty),
        answer: ex.answer || ex.final_answer
          || (Array.isArray(ex.board_mode) ? String(ex.board_mode.slice(-1)[0] || '').replace(/^Step\s*\d+\s*[:.]\s*/i, '') : '')
          || (Array.isArray(ex.solution) ? String(ex.solution.slice(-1)[0] || '') : ''),
        shortcut: ex.competitive_shortcut || ex.speed_mode || '',
        subject: subjectId,
      }))
    : concepts.slice(0, 3).map((c, i) => ({
        id: `example-${i + 1}`,
        title: `${c.name || c.title} Walkthrough`,
        problem: `Examine the operational scope of ${c.name || c.title} under examination conditions.`,
        steps: [
          `State the primary premise of ${c.name || c.title}.`,
          `Apply deductive reasoning according to CBSE standards.`,
          `Conclude with exact terminology.`,
        ],
        answer: `Complete and verified solution for ${c.name || c.title}.`,
        shortcut: 'Structure into numbered points with underlined keywords.',
        subject: subjectId,
      }));

  // ---- Shortcut Methods ----
  const shortcutmethods = shortcuts.length > 0
    ? shortcuts.map((s) => ({
        id: s.name || s.title || 'shortcut',
        name: s.name || s.title || 'Shortcut Method',
        method: s.method || s.description || s.concept || '',
        whenToUse: s.when_to_use || s.real_numbers_application || s.concept || s.example || 'Use when the standard method is too lengthy for board exams.',
        example: s.example || s.examples?.[0]?.problem || s.examples?.[0]?.question || '',
        traditional: exercises[0] ? `Standard method: ${firstSentence(exercises[0].solution_step_by_step?.[0] || exercises[0].solution?.[0] || exercises[0].question || '')}` : '',
      }))
    : concepts.slice(0, 5).map((c, i) => {
        const name = c.name || c.title || `Concept ${i + 1}`;
        const keyword = String(name).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4)[0] || '';
        const example = exercises.find((e) => keyword && String(e.question || '').toLowerCase().includes(keyword))
          || examples.find((ex) => keyword && String(ex.problem || ex.title || '').toLowerCase().includes(keyword));
        return {
          id: `shortcut-c${i + 1}`,
          name: `${name} — recall-first method`,
          method: conceptText(c),
          whenToUse: `When a board question tests ${name}.`,
          example: example?.question || example?.problem || '',
          traditional: 'Read the full concept, then answer using the recalled definition and example.',
        };
      });

  // ---- Mistake Guide ----
  const splitMisconception = (m) => {
    if (typeof m !== 'string') return { misconception: m.misconception || '', correction: m.correction || '' };
    const marker = /\s*(?:—\s*)?\b(FALSE|TRUE)\b[^:—]*[—:]\s*/i;
    const idx = m.search(marker);
    if (idx >= 0) {
      return { misconception: m.slice(0, idx).trim(), correction: m.slice(idx).replace(marker, '').trim() || m };
    }
    const dash = m.split(/\s+—\s+/);
    if (dash.length > 1) return { misconception: dash[0].trim(), correction: dash.slice(1).join(' — ').trim() };
    return { misconception: m, correction: m };
  };
  const mistakeguide = misconceptions.length > 0
    ? misconceptions.map((m, index) => {
        const split = splitMisconception(m);
        return {
          id: (typeof m === 'string' ? `mistake-${index + 1}` : (m.id || m.misconception || 'mistake')),
          misconception: split.misconception,
          correction: split.correction,
          whyItHappens: typeof m === 'string' ? '' : (m.why || m.cause || m.reason || ''),
          howToAvoid: typeof m === 'string' ? '' : (m.howToAvoid || m.avoid || ''),
        };
      })
    : [
        {
          id: 'mistake-1',
          misconception: 'Writing only final answers without specifying theorems, rules, or intermediate steps',
          correction: 'Always write the theorem name, governing law, and formula explicitly',
          whyItHappens: 'Rushing under time pressure',
          howToAvoid: 'Use the 4-step answer framework to capture step marks',
        },
        {
          id: 'mistake-2',
          misconception: 'Forgetting SI units or direction in final numerical or descriptive answers',
          correction: 'Circle the unit requirement in the question and verify upon completion',
          whyItHappens: 'Cognitive fatigue near exam end',
          howToAvoid: 'Check units during final review',
        },
      ];

  // ---- Problem Patterns ----
  const problempatterns = exercises.length > 0
    ? exercises.slice(0, 8).map((e, i) => {
        const matched = concepts.find((c) => e.question && (c.name || c.title) && e.question.toLowerCase().includes(String(c.name || c.title).toLowerCase().split(' ').slice(0, 3).join(' ')));
        const patternType = matched ? (matched.name || matched.title) : `${normalizeDifficulty(e.difficulty)} level problem`;
        return {
          id: `pattern-${i + 1}`,
          patternType,
          identifyWhen: [patternType, normalizeDifficulty(e.difficulty)],
          solveSteps: ['Identify the concept', 'Apply the relevant formula/theorem', 'Solve step-by-step', 'Verify'],
          pattern: e.question,
          type: e.difficulty || 'medium',
          solutionApproach: 'Identify the concept, apply the relevant formula/theorem, solve step-by-step, verify.',
          similarQuestions: `See exercises in the same difficulty level (${e.difficulty || 'medium'}).`,
        };
      })
    : concepts.slice(0, 5).map((c, i) => ({
        id: `pattern-${i + 1}`,
        pattern: `Direct conceptual or descriptive question testing ${c.name || c.title}`,
        type: i % 2 === 0 ? 'simple' : 'medium',
        solutionApproach: 'State definition, provide mathematical or real-world example, summarize significance.',
        similarQuestions: 'Standard NCERT exercise questions',
      }));

  // ---- Formulasheet ----
  const rawFormulasheet = [
    ...theorems.map((t) => ({ name: t.name, kind: 'formula', statement: t.statement || '', formula: t.statement || '', whenToUse: t.real_world_utility || 'Apply when the theorem condition is met', example: t.examples?.[0]?.problem || '' })),
    ...shortcuts.map((s) => ({ name: s.name || s.title || 'Shortcut', kind: 'rule', statement: s.concept || s.description || '', formula: s.method || s.concept || '', whenToUse: s.when_to_use || s.real_numbers_application || s.concept || 'Use for quick calculation in board exams', example: s.example || s.examples?.[0]?.problem || s.examples?.[0]?.question || '' })),
  ];
  const formulasheet = rawFormulasheet.length > 0
    ? rawFormulasheet
    : concepts.slice(0, 5).map((c) => ({
        name: c.name || c.title,
        kind: subjectId === 'mathematics' || subjectId === 'science' ? 'rule' : 'pattern',
        statement: conceptText(c),
        formula: c.purpose || conceptText(c),
        whenToUse: 'Apply when analyzing or writing board exam answers',
        example: c.real_life_example || '',
      }));

  // ---- Science-specific: Experiments ----
  let scienceExperiments = [];
  let mcqAnswers = [];
  let bibliographyAndEquations = { equations: [], bibliography: [] };

  if (subjectId === 'science') {
    scienceExperiments = buildScienceExperiments(lesson, chapter.name);
    mcqAnswers = buildMcqAnswers(quizzes);
    bibliographyAndEquations = buildBibliographyAndEquations(lesson, subjectId);
  }

  // ---- Social Studies: Historical Data ----
  let socialStudiesData = { historicalEvents: [], revoltsAndWars: [], renaissanceEvents: [], importantDates: [], questionNotes: [] };
  if (subjectId === 'social-science' || subjectId === 'social') {
    socialStudiesData = buildSocialStudiesData(lesson, chapter.name);
  }

  // ---- Cause & Effect ----
  const causeeffect = concepts.map((c) => ({
    cause: c.name || c.title || 'Concept',
    effect: c.real_life_example || c.real_life_application || c.explanation || c.key_points?.[0] || '',
    secondaryEffects: (c.key_points || []).slice(1, 3),
  })).filter((row) => row.effect);

  // ---- Process Breakdown ----
  const normalizeSteps = (rawSteps, fallbackConcepts) => {
    const list = Array.isArray(rawSteps) && rawSteps.length ? rawSteps : null;
    if (list) {
      return list.map((s, i) => (typeof s === 'string'
        ? { step: i + 1, name: s, description: '' }
        : { step: s.step || i + 1, name: s.name || s.label || s.title || `Step ${i + 1}`, description: s.description || s.detail || '' }));
    }
    return fallbackConcepts.slice(0, 5).map((c, i) => ({ step: i + 1, name: c.name || c.title, description: c.explanation || '' }));
  };
  const processSteps = normalizeSteps(flowcharts[0]?.steps, concepts);
  const processbreakdown = {
    title: flowcharts[0]?.title || 'Process Breakdown',
    input: (lesson?.prerequisite_nodes || []).join(', ') || `${chapter.name} concepts and given data`,
    steps: processSteps,
    output: (lesson?.outcomes || [])[0] || `Understood ${chapter.name} process and solved board-style answers`,
    mermaid: flowchartSource(flowcharts[0]?.title || 'Process Breakdown', processSteps.map((s) => s.name)),
  };

  // ---- Mechanism ----
  const mechanism = concepts.slice(0, 5).map((c) => ({
    concept: c.name || c.title || 'Concept',
    explanation: c.explanation || c.key_points?.[0] || '',
    howItWorks: c.day_to_day_usage?.[0] || '',
    components: concepts.slice(0, 5).map((x) => x.name || x.title || ''),
    interactions: conceptRelations(
      concepts.slice(0, 6).map((x, idx) => ({ id: `n-${idx}`, label: x.name || x.title })),
      concepts.slice(1, 6).map((_, idx) => [`n-${idx}`, `n-${idx + 1}`]),
    ).slice(0, 4),
    outcome: c.purpose || '',
  }));

  // ---- Scientific Story ----
  const scientificstory = (theorems && theorems.length) ? {
    title: 'Scientific Story',
    problem: chapter.summary || `A problem in ${chapter.name} needed solving.`,
    discovery: theorems[0].statement || conceptText(concepts[0]) || chapter.summary || '',
    experiment: scienceExperiments[0]?.objective || '',
    result: theorems[0].historical_context || theorems[0].why_proposed || conceptText(concepts[1]) || (lesson?.outcomes || []).slice(-1)[0] || chapter.summary || '',
    impact: theorems[0].real_world_utility || concepts[0]?.real_life_example || '',
    story: theorems[0].historical_context || theorems[0].why_proposed || conceptText(concepts[0]) || '',
    scientist: theorems[0].proposed_by?.name || 'Historical Scholar',
    era: theorems[0].proposed_by?.era || '',
  } : {
    title: 'Scientific Story & Historical Arc',
    problem: chapter.summary || `The progressive development of ${chapter.name}.`,
    discovery: conceptText(concepts[0]) || chapter.summary || '',
    experiment: scienceExperiments[0]?.objective || '',
    result: conceptText(concepts[1]) || (lesson?.outcomes || []).slice(-1)[0] || chapter.summary || `The progressive development of ${chapter.name} spans seminal contributions by educators and scholars.`,
    impact: concepts[0]?.real_life_example || concepts[0]?.real_life_application || '',
    story: conceptText(concepts[0]) || chapter.summary || `The progressive development of ${chapter.name} spans seminal contributions by educators and scholars.`,
    scientist: 'Core Educational Tradition',
    era: 'Curriculum Foundations',
  };

  // ---- Break It Down ----
  const breakitdown = concepts.slice(0, 6).map((c, i) => ({
    part: c.name || c.title || 'Part',
    detail: (Array.isArray(c.key_points) && c.key_points.length ? c.key_points.join('; ') : '') || conceptText(c),
    depth: i + 1,
    dependsOn: i > 0 ? [concepts[i - 1].name || concepts[i - 1].title || ''] : [],
  }));

  // ---- Learn from Scratch ----
  const learnfromscratch = chapter && chapter.summary ? {
    title: 'Learn from Scratch',
    summary: chapter.summary,
    what: chapter.summary,
    why: (lesson?.outcomes || [])[0] || concepts[0]?.purpose || '',
    how: ['Read each concept carefully.', 'Solve the worked examples.', 'Attempt practice exercises.', 'Review using Cheat Sheet and Exam Notes.'],
    examples: workedexamples.slice(0, 3).map((w) => w.problem || w.title || ''),
    practice: exercises.slice(0, 3).map((e) => e.question || ''),
    prerequisites: lesson && lesson.prerequisite_nodes ? lesson.prerequisite_nodes : [],
    firstStep: 'Start by reading the NCERT chapter summary.',
    nextSteps: ['Read each concept carefully.', 'Solve the worked examples.', 'Attempt practice exercises.', 'Review using Cheat Sheet and Exam Notes.'],
  } : null;

  // ---- Tutor Mode ----
  const tutormode = {
    title: 'Tutor Mode',
    subjectId,
    chapterId,
    mode: 'socratic',
    chapterName: chapter.name,
    prompts: concepts.slice(0, 5).map((c) => ({
      concept: c.name || c.title || 'Concept',
      question: `Explain ${c.name || c.title} in your own words.`,
      hint: c.key_points?.[0] || c.purpose || '',
      expectedPoints: c.key_points || [],
    })),
    gaps: misconceptions.slice(0, 4).map((m) => ({
      concept: typeof m === 'string' ? '' : (m.concept || ''),
      check: typeof m === 'string' ? m : (m.misconception || ''),
      hint: typeof m === 'string' ? '' : (m.correction || ''),
    })),
  };

  // ---- Story Method with Memory Hooks ----
  const storymethodwithmemoryhooks = concepts.slice(0, 5).map((c) => {
    const memoryHook = c.day_to_day_usage?.[0] || c.key_points?.[1] || c.key_points?.[0] || c.real_life_example || '';
    const name = c.name || c.title || 'Concept';
    return {
      id: name,
      hook: name,
      concept: name,
      story: c.real_life_example || c.real_life_application || c.purpose || c.explanation || '',
      memoryHook,
      recallTrigger: memoryHook ? `When you see "${name}", think: ${memoryHook}` : '',
    };
  });

  // ---- Concept Connections ----
  const internalNodes = conceptMaps ? (conceptMaps.nodes || []) : (graph?.nodes || []);
  const internalEdges = conceptMaps ? (conceptMaps.edges || []) : (graph?.edges || []);
  const externalConnections = [];
  {
    const keywords = new Set(concepts.flatMap((c) => String(c.name || c.title || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 5)));
    for (const other of subjects) {
      if (other.id === subjectId) continue;
      for (const sibling of other.chapters) {
        const siblingLesson = getLesson(other.id, sibling.id);
        let matched = null;
        for (const sc of (siblingLesson?.concepts || []).slice(0, 8)) {
          const words = String(sc.name || sc.title || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 5);
          if (words.some((w) => keywords.has(w))) { matched = sc; break; }
        }
        if (matched) {
          externalConnections.push({ subjectId: other.id, subjectName: other.name, chapterId: sibling.id, chapterName: sibling.name, concept: matched.name || matched.title, relation: 'applies' });
        }
      }
    }
  }
  const conceptconnections = {
    internal: { nodes: internalNodes, edges: internalEdges, relations: conceptRelations(internalNodes, internalEdges) },
    external: externalConnections.slice(0, 6),
    nodes: internalNodes,
    edges: internalEdges,
  };

  // ---- Learning Path ----
  const chapterDone = sharedContext.completedChapterIds.includes(`${subjectId}:${effectiveChapterId}`);
  const practiced = sharedContext.proficiency.answered > 0;
  const learningpath = {
    subjectId, chapterId, chapterName: chapter.name, unitName: chapter.unitName || '',
    levels: [
      { level: 1, label: 'Foundations', prerequisites: (lesson?.prerequisite_nodes || []).map(String), dependsOn: [], aidIds: ['chapteroverview', 'keyideas'], completed: chapterDone },
      { level: 2, label: 'Core Concepts', prerequisites: [], dependsOn: [1], aidIds: ['solveliketeacher', 'workedexamples', 'eli'], completed: chapterDone },
      { level: 3, label: 'Applications', prerequisites: [], dependsOn: [2], aidIds: ['flashcards', 'shortcutmethods'], completed: practiced },
      { level: 4, label: 'Mastery', prerequisites: [], dependsOn: [3], aidIds: ['examnotes', 'quizme'], completed: false },
    ],
    steps: [
      { step: 1, action: 'Read Chapter Overview', completed: chapterDone },
      { step: 2, action: 'Study Key Ideas', completed: chapterDone },
      { step: 3, action: 'Watch Video Lesson', completed: chapterDone },
      { step: 4, action: 'Solve Worked Examples', completed: chapterDone },
      { step: 5, action: 'Attempt Practice Questions', completed: practiced },
      { step: 6, action: 'Review Mistake Guide', completed: practiced },
      { step: 7, action: 'Take Quiz Me', completed: false },
    ],
  };

  // ---- Quiz Me (modes: mcq / true-false / fill-blank / scenario) ----
  const flashcardsData = buildFlashcards({ concepts, quizzes });
  const examStepText = (step) => (typeof step === 'string'
    ? step
    : String(step?.text ?? step?.step ?? step?.detail ?? '').trim());
  const quizScenario = examQuestions.map((q, index) => {
    const stepTexts = (Array.isArray(q.answer_steps) ? q.answer_steps : [])
      .map(examStepText)
      .filter(Boolean);
    return {
      id: q.id || `exam-q-${index + 1}`,
      type: 'scenario',
      question: q.question,
      marks: q.marks,
      steps: stepTexts,
      answer: q.final_answer || '',
      explanation: stepTexts.join(' ') || q.final_answer || '',
      memoryHook: q.memory_hook || '',
    };
  });
  const quizme = {
    chapterId: effectiveChapterId,
    subjectId,
    count: quizzes.length > 0 ? Math.min(quizzes.length, 10) : 3,
    adaptive: {
      targetDifficulty: sharedContext.proficiency.targetDifficulty,
      minCorrectToAdvance: 3,
      basedOn: sharedContext.proficiency.accuracy != null ? 'progress' : 'default',
    },
    questions: [
      ...(quizzes.length > 0
        ? quizzes.slice(0, 10).map((q, i) => ({
            id: q.id || `quiz-${i + 1}`,
            type: 'mcq',
            difficulty: normalizeDifficulty(q.difficulty),
            question: q.question,
            options: q.options || [],
            correctIndex: q.correct != null ? q.correct : 0,
            explanation: (typeof q.explanation === 'string' ? q.explanation : q.explanation?.correct) || 'Refer to NCERT textbook.',
          }))
        : concepts.slice(0, 3).map((c, i) => ({
            id: `quiz-${i + 1}`,
            type: 'mcq',
            difficulty: 'medium',
            question: `Which of the following best characterizes ${c.name || c.title}?`,
            options: [
              c.explanation || `Core theoretical requirement under ${chapter.name}`,
              'Irrelevant topic excluded from CBSE evaluation',
              'Purely optional background reading without exam weightage',
              'None of the above',
            ],
            correctIndex: 0,
            explanation: `In the CBSE Class X curriculum, ${c.name || c.title} is an essential assessment benchmark.`,
          }))),
      ...buildTrueFalse(concepts),
      ...buildFillBlank(flashcardsData),
    ],
    scenario: quizScenario,
    examQuestions: quizScenario,
  };

  // ---- ELI (age-adapted explanations) ----
  const eli = buildEli({ concepts }, sharedContext);
  sharedContext.previousOutputs.eli = 'levels:5,10,15,18';

  const aidData = {
    tldr,
    keyideas,
    bigpicture,
    chapteroverview,
    whyitmatters,
    cheatsheet,
    recap,
    examnotes,
    mindmap: (() => {
      const branches = mindMaps
        ? (mindMaps.branches || [])
        : concepts.slice(0, 5).map((c) => ({
            name: c.name || c.title,
            subtopics: (Array.isArray(c.key_points) && c.key_points.length
              ? c.key_points
              : [c.purpose, c.real_life_application, c.day_to_day_usage, firstSentence(c.explanation || '')].filter(Boolean)
            ).slice(0, 3),
          }));
      const title = mindMaps?.title || `${chapter.name} Mind Map`;
      return { title, root: chapter.name, branches, mermaid: mindmapSource(title, branches) };
    })(),
    conceptmap: (() => {
      const base = conceptMaps
        ? { title: conceptMaps.title || 'Concept Map', nodes: conceptMaps.nodes || [], edges: conceptMaps.edges || [] }
        : (graph && graph.nodes && graph.nodes.length
          ? { title: graph.title || 'Concept Map', nodes: graph.nodes, edges: graph.edges || [] }
          : {
              title: `${chapter.name} Concept Map`,
              nodes: concepts.slice(0, 6).map((c, idx) => ({ id: `n-${idx}`, label: c.name || c.title, group: idx === 0 ? 'foundation' : 'concept' })),
              edges: concepts.slice(1, 6).map((_, idx) => [`n-0`, `n-${idx + 1}`]),
            });
      const relations = conceptRelations(base.nodes, base.edges);
      return { ...base, relations, mermaid: flowchartSource(base.title, relations.map((r) => `${r.fromLabel} ${r.label} ${r.toLabel}`)) };
    })(),
    flowchart: (() => {
      const steps = flowcharts.length
        ? (flowcharts[0].steps || [])
        : concepts.slice(0, 5).map((c, idx) => `Step ${idx + 1}: Master ${c.name || c.title}`);
      const title = flowcharts[0]?.title || `${chapter.name} Logical Workflow`;
      return { title, steps, start: 'Start', result: `Master ${chapter.name}`, mermaid: flowchartSource(title, steps) };
    })(),
    diagram: (() => {
      const kindBySubject = { mathematics: 'scientific', science: 'scientific', 'social-science': 'systems', english: 'systems' };
      if (visualizations.length) {
        const props = visualizations[0].visualizationProperties;
        return {
          title: props?.title || 'Diagram',
          kind: kindBySubject[subjectId] || 'scientific',
          type: props?.type || 'visual',
          props,
          mermaid: diagramSource(props?.title || 'Diagram', props || {}),
          caption: props?.description || props?.title || '',
        };
      }
      return {
        title: `${chapter.name} Structural Diagram`,
        kind: kindBySubject[subjectId] || 'systems',
        type: 'concept-diagram',
        description: `Visual architecture of ${chapter.name}`,
        mermaid: diagramSource(`${chapter.name} Structural Diagram`, { nodes: concepts.slice(0, 4).map((c) => c.name || c.title) }),
        caption: `Visual architecture of ${chapter.name}`,
      };
    })(),
    visualsummary: visualizations.length > 1
      ? {
          title: 'Visual Summary',
          count: visualizations.length,
          items: visualizations.map((v) => v.visualizationProperties?.title || 'Visual'),
          blocks: visualizations.map((v) => ({
            kind: 'block',
            heading: v.visualizationProperties?.title || 'Visual',
            items: [v.visualizationProperties?.type || 'diagram'].filter(Boolean),
          })),
        }
      : {
          title: 'Visual Summary',
          count: 1,
          items: [`${chapter.name} Overview Diagram`],
          blocks: [{ kind: 'block', heading: `${chapter.name} Overview`, items: concepts.slice(0, 4).map((c) => c.name || c.title || '') }],
        },
    formulasheet,
    solveliketeacher,
    shortcutmethods,
    mistakeguide,
    problempatterns,
    workedexamples,
    causeeffect,
    processbreakdown,
    mechanism,
    scientificstory,
    breakitdown,
    learnfromscratch,
    tutormode,
    storymethodwithmemoryhooks,
    conceptconnections,
    learningpath,
    quizme,
    eli,
    flashcards: flashcardsData,
    // Subject-specific additions
    scienceExperiments,
    mcqAnswers,
    bibliographyAndEquations,
    socialStudiesData,
    // Source references and metadata
    source_references,
    okf_version: 'OKF-v1',
    board: 'CBSE',
    class: 'X',
    academicYear: '2026-27',
    educational_disclaimer,
  };

  const aids = [];
  for (const aidId of AID_IDS) {
    const data = aidData[aidId];
    const hasContent = data != null && (
      Array.isArray(data) ? data.length > 0 : typeof data === 'string' ? data.length > 0 : Object.keys(data).length > 0
    );
    aids.push({
      id: aidId,
      label: AID_LABELS[aidId],
      group: getAidGroup(aidId),
      hasContent,
      data,
    });
  }

  return {
    subjectId,
    chapterId,
    chapterName: chapter ? chapter.name : null,
    subjectName: chapter ? chapter.subjectName : null,
    hasLesson: Boolean(lesson),
    stats: chapterStats,
    aids,
    aidsWithContent: aids.filter((a) => a.hasContent),
    sharedContext: {
      topic: sharedContext.topic,
      audienceLevel: sharedContext.audienceLevel,
      learningGoal: sharedContext.learningGoal,
      proficiency: sharedContext.proficiency,
      completedChapterIds: sharedContext.completedChapterIds,
      curriculumStructure: sharedContext.curriculumStructure,
    },
    scienceExperiments,
    mcqAnswers,
    bibliographyAndEquations,
    socialStudiesData,
    source_references,
    educational_disclaimer,
    okf_version: 'OKF-v1',
    board: 'CBSE',
    class: 'X',
    academicYear: '2026-27',
  };
}

export function getLearningAids(subjectId, chapterId, opts = {}) {
  return buildLearningAids(subjectId, chapterId, opts);
}
