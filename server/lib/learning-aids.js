import { getLesson, getChapter, subjects, subjectById } from './data.js';
import { getConceptGraph } from './rag.js';
import { AGENT_SPECS, getAgentSpec, getAgentSpecs } from './agents/registry.js';
import { buildSharedContext } from './agents/context.js';
import { buildEli, simplifyEli5 } from './agents/eli.js';
import { buildFlashcards, normalizeDifficulty, firstSentence } from './agents/flashcards.js';
import { mindmapSource, flowchartSource, conceptRelations, diagramSource, conceptMapSource, structuredFlowchartSource } from './agents/mermaid.js';
import { buildTrueFalse, buildFillBlank } from './agents/quizmodes.js';
import { resolvePersona, applyPersonaToAids, PERSONAS } from './agents/personas.js';
import { resolveTopic, conceptName, conceptSummary } from './agents/topics.js';
import { buildScienceExperiments } from './agents/science-experiments.js';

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

// Simple, student-friendly explanation: strips jargon, short sentences, plain words.
function simpleExplain(text, maxWords = 45) {
  const t = safeStr(text).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  // Replace common jargon with student-friendly words
  const jargon = [
    ['photosynthesis', 'plants making food using sunlight'],
    ['respiration', 'cells releasing energy from food'],
    ['constitution', 'the supreme law of the land'],
    ['democracy', 'rule by the people'],
    ['federalism', 'sharing power between centre and states'],
    ['globalisation', 'countries connecting through trade and technology'],
    ['inflation', 'prices rising over time'],
    ['gravity', 'the force that pulls things toward Earth'],
    ['acceleration', 'how quickly speed changes'],
    ['refraction', 'light bending when it changes medium'],
    ['evaporation', 'water turning into vapour'],
    ['combustion', 'burning'],
    ['oxidation', 'a substance reacting with oxygen'],
    ['catalyst', 'something that speeds up a reaction without being used up'],
    ['allele', 'a version of a gene'],
    ['photosynthetic', 'related to plants making food'],
    ['autotrophic', 'making its own food'],
    ['heterotrophic', 'depending on others for food'],
  ];
  let simplified = t;
  for (const [j, rep] of jargon) {
    simplified = simplified.replace(new RegExp(j, 'gi'), rep);
  }
  const sentences = simplified.split(/(?<=[.!?])\s+/).filter(Boolean);
  const picked = sentences.slice(0, 3);
  let out = picked.join(' ');
  if (out.length > maxWords * 6) {
    const words = out.split(' ');
    out = words.slice(0, maxWords).join(' ');
  }
  if (!/[.!?]$/.test(out)) out += '.';
  return out;
}

// Memorable analogy: maps an abstract concept to an everyday Indian-life image.
function makeAnalogy(conceptName, chapterName, conceptText) {
  const c = String(conceptName || '').trim();
  const ch = String(chapterName || '').trim();
  const ctx = safeStr(conceptText).toLowerCase();
  const analogies = {
    'hcf': 'Think of HCF like cutting two cakes of different sizes into the largest equal pieces with nothing left over.',
    'lcm': 'LCM is like two buses leaving a stand at different intervals — when will they leave together again?',
    'irrational': 'An irrational number is like a road that never ends and never repeats its pattern.',
    'polynomial': 'A polynomial is like a recipe with ingredients raised to whole-number powers.',
    'quadratic': 'A quadratic equation is like throwing a ball — its path forms a curve (parabola).',
    'triangle': 'Congruent triangles are like two identical photo prints; similar triangles are like a print and its enlargement.',
    'circle': 'A tangent to a circle is like a road just touching a roundabout at one point.',
    'trigonometry': 'Trigonometry is like measuring a tree height using its shadow and the angle of the sun.',
    'arithmetic progression': 'An AP is like climbing stairs where every step is the same height.',
    'probability': 'Probability is like drawing one ticket from a raffle — your chance of winning.',
    'statistics': 'Statistics is like summarising your class marks into one average number.',
    'photosynthesis': 'Photosynthesis is like a plant kitchen cooking food using sunlight, water and air.',
    'respiration': 'Respiration is like burning food in your cells to release energy, just like burning wood releases heat.',
    'refraction': 'Refraction is like a straw looking bent in a glass of water.',
    'ohm': "Ohm's law is like water flow through a pipe — voltage is pressure, current is flow, resistance is a narrow part.",
    'democracy': 'Democracy is like a class choosing its monitor by voting.',
    'federalism': 'Federalism is like a family sharing decisions between parents and children.',
    'globalisation': 'Globalisation is like your neighbourhood shop selling products from many countries.',
    'non-cooperation': 'Non-Cooperation is like students peacefully refusing to attend classes until demands are met.',
    'consumer rights': 'Consumer rights are like a shopkeeper giving you a proper bill and replacing a defective item.',
  };
  const key = c.toLowerCase();
  for (const [k, a] of Object.entries(analogies)) {
    if (key.includes(k) || ctx.includes(k)) return a;
  }
  // Generic analogy based on subject
  if (ch.toLowerCase().includes('math')) return `Think of ${c} like a tool in a toolbox — used to solve a specific kind of problem.`;
  if (ch.toLowerCase().includes('science')) return `Think of ${c} like a everyday phenomenon you can observe at home.`;
  if (ch.toLowerCase().includes('social')) return `Think of ${c} like a rule or event that shapes how people live together.`;
  return `Think of ${c} like a familiar everyday example you already know.`;
}

// Real-world application: when and where to use this concept, with Indian context.
function realWorldApply(conceptName, subjectId, chapterName) {
  const c = String(conceptName || '').trim();
  const ch = String(chapterName || '').trim();
  const sub = String(subjectId || '').toLowerCase();
  const applications = {
    'hcf': 'Use when dividing items equally — e.g. packing 420 samosas and 130 water bottles into identical gift boxes (HCF = 10 boxes).',
    'lcm': 'Use when two repeating events coincide — e.g. two buses leaving every 12 and 18 minutes will leave together after LCM(12,18) = 36 minutes.',
    'irrational': 'Use when measuring diagonal lengths — e.g. the diagonal of a square tile of side 1 unit is √2, which never ends.',
    'polynomial': 'Use in business — e.g. profit = (price × quantity) − (rent + staff), which is a polynomial in quantity.',
    'quadratic': 'Use in physics — e.g. a ball thrown upward follows a quadratic path; you can find when it hits the ground.',
    'triangle': 'Use in construction — e.g. checking if a triangular frame is congruent to the design before erecting a roof.',
    'circle': 'Use in wheels — e.g. the distance a wheel travels in one rotation equals its circumference (2πr).',
    'trigonometry': 'Use in surveying — e.g. finding the height of Qutub Minar using the angle of elevation and distance from base.',
    'arithmetic progression': 'Use in savings — e.g. saving ₹50 more each month: ₹500, ₹550, ₹600… is an AP.',
    'probability': 'Use in risk — e.g. chance of drawing a red card from 52 cards is 26/52 = 1/2.',
    'statistics': 'Use in report cards — e.g. your average (mean) across subjects shows overall performance.',
    'photosynthesis': 'Use in farming — e.g. farmers ensure crops get sunlight, water and CO₂ so plants can make food.',
    'respiration': 'Use in health — e.g. during exercise you breathe faster because cells need more energy from respiration.',
    'refraction': 'Use in lenses — e.g. spectacles and camera lenses bend light to focus images.',
    'ohm': 'Use in home wiring — e.g. choosing the right fuse based on current (I = V/R) drawn by appliances.',
    'democracy': 'Use in elections — e.g. voting for class monitor or MP is direct participation in democracy.',
    'federalism': 'Use in governance — e.g. education policy is decided by states, while defence is decided by the Centre.',
    'globalisation': 'Use in trade — e.g. buying a phone with parts from multiple countries assembled in India.',
    'non-cooperation': 'Use in civic action — e.g. peaceful boycott of goods to protest unfair policies.',
    'consumer rights': 'Use in shopping — e.g. demanding a bill and replacing a defective product within warranty.',
  };
  const key = c.toLowerCase();
  for (const [k, app] of Object.entries(applications)) {
    if (key.includes(k)) return app;
  }
  // Generic by subject
  if (sub === 'mathematics') return `Use when solving board questions that ask about ${c}; write the formula, substitute values, and show each step.`;
  if (sub === 'science') return `Use when explaining everyday events — observe, identify ${c}, and relate it to what you see at home or school.`;
  if (sub === 'social-science') return `Use when understanding news or history — e.g. how ${c} affects people's lives and government decisions.`;
  if (sub === 'english') return `Use when writing or speaking — e.g. applying grammar rules makes your English clearer and correct.`;
  return `Use in exams and daily life whenever you encounter ${c}; identify it, state the rule, and apply it step by step.`;
}

// Memory hook: one-line phrase to remember the concept forever.
function memoryHook(text, name) {
  const t = safeStr(text).replace(/\s+/g, ' ').trim();
  const n = String(name || '').trim();
  if (!t) return `Remember ${n}: first identify it, then apply the rule step by step.`;
  const hook = t.split(/(?<=[.!?])\s+/).filter(Boolean)[0] || t;
  const short = hook.length > 80 ? hook.slice(0, 77).trim() + '…' : hook;
  return `Remember ${n}: ${short}`;
}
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

function slugify(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

// Turn authored prerequisite ids such as MATH_CLASS9_NUMBER_SYSTEMS into a
// readable prerequisite without inventing a new dependency.
function humanizePrerequisite(value) {
  const raw = safeStr(value).trim();
  if (!raw) return '';
  const stripped = raw.replace(/^[A-Z]+_[A-Z0-9]+_/, '').replace(/_/g, ' ').toLowerCase().trim();
  if (!stripped) return raw;
  return stripped.replace(/\b\w/g, (c) => c.toUpperCase());
}

function conceptRole(concept) {
  return conceptSummary(concept) || conceptText(concept) || '';
}

function groundingFor({ chapter, lesson, usedConcepts = [] }) {
  const topics = (chapter?.topics || [])
    .map((t) => (typeof t === 'string' ? t : t?.name || t?.topic || ''))
    .filter(Boolean)
    .slice(0, 8);
  const sources = [];
  const refs = lesson?.source_references || {};
  for (const [book, meta] of Object.entries(refs)) {
    if (meta && typeof meta === 'object') {
      sources.push({
        book,
        pages: meta.pages || meta.page || meta.chapter_page || '',
        topics: Array.isArray(meta.topics_covered) ? meta.topics_covered.slice(0, 4) : [],
      });
    }
  }
  for (const web of (lesson?.web_references || []).slice(0, 3)) {
    if (web?.url) sources.push({ book: web.title || web.source || 'Web reference', url: web.url });
  }
  return {
    syllabusTopics: topics,
    conceptIds: usedConcepts.map((c) => c.id || slugify(conceptName(c))).filter(Boolean),
    sources,
  };
}

function sentenceList(values = []) {
  const out = [];
  for (const value of values) {
    const text = safeStr(value).replace(/\s+/g, ' ').trim();
    if (text) out.push(/[.!?]$/.test(text) ? text : `${text}.`);
  }
  return out;
}

// Bounded lead sentence: keeps a complete sentence when one exists, otherwise
// trims authored run-on text to a readable length instead of emitting the whole
// blob. Used for the Big Picture hook/overview where a wall of text defeats the
// purpose of the aid.
function leadSentence(text, maxWords = 26) {
  const t = safeStr(text).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const match = t.match(/^.{12,200}?[.!?](\s|$)/);
  if (match) return match[0].trim();
  const words = t.split(' ');
  if (words.length <= maxWords) return /[.!?]$/.test(t) ? t : `${t}.`;
  return `${words.slice(0, maxWords).join(' ').replace(/[,;:—–-]+$/, '')}.`;
}

// Content compressor: reads full authored text, scores each segment by term
// frequency, position and keep-term weight, drops low-importance segments and
// returns a compressed summary within maxChars and maxWords. Deterministic
// (no LLM, no network). Always terminates with sentence punctuation when the
// source has any, so callers never emit a dangling run-on.
function compressContent(fullText, maxChars = 320, maxWords = 40, keepTerms = []) {
  const text = safeStr(fullText).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (text.length <= maxChars) {
    return terminate(text, maxWords);
  }

  const keepSet = new Set((keepTerms || []).map((t) => String(t).toLowerCase()));
  const allWords = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4);
  const freq = {};
  for (const w of allWords) freq[w] = (freq[w] || 0) + 1;

  // Split into segments: sentence boundaries first, then semicolons/dots,
  // then commas, then word-chunks — so text without sentence terminators still
  // compresses instead of returning a raw run-on.
  let segments = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  if (!segments.length) {
    segments = text.split(/;\s+/).map((s) => s.trim()).filter(Boolean);
  }
  if (!segments.length) {
    segments = text.split(/,\s+/).map((s) => s.trim()).filter(Boolean);
  }
  if (!segments.length) {
    const words = text.split(' ');
    segments = [];
    for (let i = 0; i < words.length; i += 12) segments.push(words.slice(i, i + 12).join(' '));
  }

  const scored = segments.map((s, i) => {
    const words = s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4);
    let score = (segments.length - i) * 3;
    score += words.filter((w) => keepSet.has(w)).length * 6;
    score += words.reduce((sum, w) => sum + (freq[w] || 0), 0);
    score += (words.length >= 4 && words.length <= 40) ? 2 : 0;
    return { sentence: s, score, index: i };
  });

  const chosenIndexes = new Set();
  let budget = maxChars;
  let chosenWords = 0;
  for (const s of [...scored].sort((a, b) => b.score - a.score || a.index - b.index)) {
    const sw = s.sentence.split(/\s+/).filter(Boolean).length;
    const len = s.sentence.length + (chosenIndexes.size ? 1 : 0);
    if (chosenWords + sw > maxWords) continue;
    if (len > budget) continue;
    chosenIndexes.add(s.index);
    budget -= len;
    chosenWords += sw;
  }

  let result = '';
  for (let i = 0; i < segments.length; i += 1) {
    if (!chosenIndexes.has(i)) continue;
    const add = result ? ` ${segments[i]}` : segments[i];
    if (result.length + add.length > maxChars) break;
    result += add;
  }
  return terminate(result || truncateWords(text, maxChars), maxWords);
}

// Ensure a compressed summary ends with terminal punctuation and stays within
// maxWords; never returns a dangling run-on.
function terminate(text, maxWords) {
  const t = safeStr(text).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const words = t.split(' ');
  if (words.length > maxWords) return `${words.slice(0, maxWords).join(' ')}.`;
  if (/[.!?]$/.test(t)) return t;
  return `${t}.`;
}

// Gather every authored text field for a chapter into one source string for
// compression. Nothing is invented: outcomes, chapter summary and notes bodies.
function gatherFullContent(lesson, chapter) {
  const parts = [];
  if (chapter?.summary) parts.push(String(chapter.summary));
  if (lesson?.outcomes?.length) parts.push(lesson.outcomes.join(' '));
  if (lesson?.notes?.sections) {
    for (const section of lesson.notes.sections) {
      // Skip exercise-solution and additional-practice sections: they contain
      // solved-problem write-ups, not concept content. Compressing them would
      // make TLDR/ChapterOverview emit solution text instead of chapter concepts.
      if (section.id.startsWith('exercise_') || section.id === 'additional_practice') continue;
      if (section.title) parts.push(String(section.title));
      if (section.body) parts.push(String(section.body));
    }
  }
  if (lesson?.concepts?.length) {
    for (const c of lesson.concepts) {
      const t = conceptText(c);
      if (t) parts.push(t);
    }
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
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
function buildSolvedExercise(problem, subjectId, chapterName, subjectName) {
  const steps = (problem.solution_step_by_step || problem.solution || [])
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);
  const finalAnswer = problem.final_answer || problem.answer || '';
  const shortcut = problem.competitive_shortcut || problem.board_tip || '';
  const bookSource = problem.book_source || 'NCERT Textbook';
  const pName = problem.question || problem.id || 'Exercise Problem';

  const formulaUsed = extractFormulaUsed(steps, subjectId);
  // ELI5-ify each step with a per-step WHY (formula purpose when known)
  const eli5Steps = steps.map((s, i) => {
    const simple = simpleExplain(s, 40);
    const analogy = makeAnalogy(pName, chapterName || '', s);
    const realWorld = realWorldApply(s, subjectId, chapterName);
    return {
      stepNumber: i + 1,
      text: s,
      simpleExplanation: simple,
      analogy,
      example: realWorld,
      realWorldApplication: realWorld,
      eli5: eli5(s, subjectId),
      why: formulaUsed.formula ? formulaUsed.when : s,
      comment: s,
    };
  });

  return {
    id: problem.id || '',
    question: problem.question,
    eli5Question: eli5(problem.question, subjectId),
    simpleExplanation: simpleExplain(problem.question, 40),
    analogy: makeAnalogy(pName, chapterName || '', problem.question),
    example: realWorldApply(problem.question, subjectId, chapterName),
    realWorldApplication: realWorldApply(problem.question, subjectId, chapterName),
    memoryHook: problem.memoryHook || `Remember: ${truncateWords(problem.question, 40)}`,
    steps: eli5Steps,
    finalAnswer,
    shortcut,
    formulaUsed,
    whyThisMethod: extractWhyThisMethod(shortcut),
    bookSource,
    difficulty: problem.difficulty || 'medium',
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

  const allConcepts = rawConcepts;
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
  // from learning history) plus the active persona and selected topic.
  // opts.progress is optional (guest/static builds pass none).
  const activePersona = resolvePersona(opts?.persona);
  const topicScope = resolveTopic({
    chapter,
    lesson,
    topic: opts?.topic,
    mode: opts?.mode,
    progress: opts?.progress || null,
  });
  const concepts = topicScope.all ? allConcepts : (topicScope.concepts.length ? topicScope.concepts : allConcepts);
  const sharedContext = buildSharedContext({
    subjectId,
    chapterId: effectiveChapterId,
    progress: opts?.progress || null,
    persona: activePersona,
    topic: topicScope,
  });
  sharedContext.allConcepts = allConcepts;
  sharedContext.focusConcepts = concepts;

  // ---- Source References ----
  const source_references = lesson?.source_references || {};
  const web_references = lesson?.web_references || [];
  const educational_disclaimer = lesson?.educational_disclaimer || 'This content is for educational purposes only.';

  // ---- TL;DR ----
  // Built as a rich, student-facing summary (what-the-chapter-is-about,
  // key-concepts, why-it-matters, quick-example) so it serves its purpose
  // instead of a one-line compressed sentence.
  const tldrChapterSummary = safeStr(chapter?.summary || '');
  const tldrOutcomes = lesson?.outcomes || [];
  const tldrConcepts = lesson?.concepts || [];
  const firstConceptExample = (tldrConcepts[0]?.real_life_example || tldrConcepts[0]?.real_life_application || '').trim();
  const tldrKeyConcepts = tldrConcepts.slice(0, 5).map((c) => c.name || c.title || 'Concept').filter(Boolean);
  const tldrWhyItMatters = (tldrConcepts[0]?.purpose || tldrConcepts[0]?.explanation || chapter?.summary || '').slice(0, 200);
  const tldrQuickExample = firstConceptExample ? `Example: ${firstConceptExample.slice(0, 160)}` : '';

  const tldrSummaryParts = [];
  if (tldrChapterSummary) tldrSummaryParts.push(tldrChapterSummary);
  if (tldrOutcomes.length) tldrSummaryParts.push(`You will learn to: ${tldrOutcomes.slice(0, 4).join('; ')}.`);
  if (tldrWhyItMatters) tldrSummaryParts.push(`Why it matters: ${tldrWhyItMatters}.`);
  if (tldrQuickExample) tldrSummaryParts.push(tldrQuickExample);
  const tldrSummary = tldrSummaryParts.length
    ? tldrSummaryParts.join(' ')
    : `This chapter covers ${chapter.name}. Study the concepts, solve the exercises, and revise using the learning aids below.`;

  const tldrPoints = tldrKeyConcepts.length
    ? tldrKeyConcepts
    : tldrOutcomes.slice(0, 5).map((o) => o.split('.')[0].trim()).filter(Boolean);
  const tldrTakeaway = (tldrOutcomes.slice(-1)[0] || tldrChapterSummary || 'Master the concepts and practise the exercises.').trim();

  // Simple-in-words summary: one plain sentence a Class X student can repeat.
  const tldrSimple = simpleExplain(tldrSummary, 40);
  // Analogy to anchor the chapter in everyday life.
  const tldrAnalogy = tldrConcepts[0] ? makeAnalogy(tldrConcepts[0].name || tldrConcepts[0].title || chapter.name, chapter.name, tldrChapterSummary) : makeAnalogy(tldrKeyConcepts[0] || chapter.name, chapter.name, tldrChapterSummary);
  // Concrete worked example students can picture.
  const tldrExample = tldrQuickExample
    ? `Example: ${tldrQuickExample.replace(/^Example:\s*/i, '')}`
    : `Example: calculating ${tldrKeyConcepts[0] || chapter.name} step by step, as shown in the chapter exercises.`;
  // Real-world when/where to apply.
  const tldrRealWorld = realWorldApply(tldrKeyConcepts[0] || chapter.name, subjectId, chapter.name);

  const tldr = {
    title: 'TL;DR',
    summary: tldrSummary,
    simpleExplanation: tldrSimple,
    analogy: tldrAnalogy,
    example: tldrExample,
    realWorldApplication: tldrRealWorld,
    memoryHook: memoryHook(tldrSummary, tldrKeyConcepts[0] || chapter.name),
    points: tldrPoints,
    takeaway: tldrTakeaway,
  };

  // ---- Key Ideas ----
  const keyideas = concepts.slice(0, 6).map((c, i) => {
    const name = c.name || c.title || `Concept ${i + 1}`;
    const plainText = c.explanation || c.purpose || c.key_points?.[0] || '';
    const simple = simpleExplain(plainText, 40);
    const analogy = makeAnalogy(name, chapter.name, plainText);
    const realWorld = realWorldApply(name, subjectId, chapter.name);
    return {
      id: `key-${i}`,
      title: name,
      explanation: compressContent(plainText, 140, 18),
      simpleExplanation: simple,
      analogy,
      example: realWorld,
      realWorldApplication: realWorld,
      memoryHook: memoryHook(plainText, name),
      eli5: eli5(plainText, subjectId),
    };
  });

  // ---- Big Picture ----
  const bigpictureOutcomes = lesson && lesson.outcomes ? lesson.outcomes.slice(0, 8) : [
    `Understand the core concepts of ${chapter.name}`,
    `Apply knowledge to solve problems`,
    `Connect learning to real-life situations`,
  ];
  const prerequisiteLabels = (lesson?.prerequisite_nodes || []).map(humanizePrerequisite).filter(Boolean);
  const conceptArc = allConcepts.map((c, i) => ({
    step: i + 1,
    concept: conceptName(c) || `Concept ${i + 1}`,
    role: conceptRole(c),
    buildsOn: i > 0 ? (conceptName(allConcepts[i - 1]) || `Concept ${i}`) : '',
  }));
  const bigpictureSummary = sentenceList([
    ...bigpictureOutcomes.slice(0, 3),
    prerequisiteLabels.length ? `It builds on ${prerequisiteLabels.slice(0, 3).join(', ')}` : '',
  ]).join(' ');
  const bigpicture = {
    title: 'Big Picture',
    hook: `Why ${chapter.name} matters now: ${leadSentence(bigpictureOutcomes[0] || chapter?.summary, 22)}`,
    problem: firstNonEmpty(allConcepts[0]?.purpose, chapter?.summary, `What ${chapter.name} lets you explain and solve`) || '',
    prerequisites: prerequisiteLabels,
    conceptArc,
    interactions: bigpictureOutcomes,
    examConnection: chapter?.marks
      ? `Board weightage: ${chapter.marks}-mark section. ${examQuestions.length} authored exam question${examQuestions.length === 1 ? '' : 's'} are included in Exam Notes.`
      : (chapter?.examWeightage || `Exam link: outcomes above map directly to board questions.`),
    masteryOutcome: bigpictureOutcomes.slice(-1)[0] || `Explain and apply ${chapter.name} independently.`,
    focus: topicScope.name,
    summary: bigpictureSummary || compressContent(gatherFullContent(lesson, chapter), 260) || `${chapter.name} is taught as a connected arc from ${conceptArc[0]?.concept || 'foundations'} to ${conceptArc.slice(-1)[0]?.concept || 'mastery'}.`,
    simpleExplanation: simpleExplain(bigpictureSummary || chapter?.summary || '', 45),
    analogy: makeAnalogy(chapter.name, chapter.name, bigpictureSummary || chapter?.summary || ''),
    example: realWorldApply(chapter.name, subjectId, chapter.name),
    realWorldApplication: realWorldApply(chapter.name, subjectId, chapter.name),
    memoryHook: memoryHook(bigpictureSummary || chapter?.summary || '', chapter.name),
  };

  // ---- Chapter Overview ----
  const chapteroverview = {
    title: 'Chapter Overview',
    summary: chapter && chapter.summary ? compressContent(chapter.summary, 220, 19) : `This chapter covers ${chapter.name} in the CBSE Class X curriculum.`,
    focus: topicScope.name,
    simpleExplanation: simpleExplain(chapter?.summary || `This chapter covers ${chapter.name}.`, 40),
    analogy: makeAnalogy(chapter.name, chapter.name, chapter?.summary || ''),
    example: realWorldApply(chapter.name, subjectId, chapter.name),
    realWorldApplication: realWorldApply(chapter.name, subjectId, chapter.name),
    memoryHook: memoryHook(chapter?.summary || chapter.name, chapter.name),
    sections: allConcepts.slice(0, 12).map((c) => ({
      title: conceptName(c) || 'Section',
      objective: conceptRole(c) || conceptText(c) || '',
      inFocus: !topicScope.all && concepts.includes(c),
    })),
  };

  // ---- Why It Matters ----
  const whyitmatters = concepts.slice(0, 5).map((c) => {
    const name = c.name || c.title || 'Concept';
    const plainText = c.real_life_example || c.real_life_application || c.purpose || c.explanation || c.key_points?.[0] || '';
    const reason = compressContent(plainText, 140, 18);
    const simple = simpleExplain(plainText, 40);
    const analogy = makeAnalogy(name, chapter.name, plainText);
    const example = realWorldApply(name, subjectId, chapter.name);
    const realWorld = realWorldApply(name, subjectId, chapter.name);
    return {
      concept: name,
      title: name,
      reason,
      summary: reason,
      simpleExplanation: simple,
      analogy,
      example,
      realWorldApplication: realWorld,
      memoryHook: memoryHook(plainText, name),
      realWorld: compressContent(c.real_life_example || c.real_life_application || '', 140, 18),
      exam: chapter.marks ? `Carries weightage in the ${chapter.marks}-mark board section` : (chapter.examWeightage ? `Exam weightage: ${chapter.examWeightage}` : ''),
      practical: c.real_life_example || c.real_life_application || '',
    };
  });

  // ---- Cheat Sheet ----
  const misconceptionText = (m) => (typeof m === 'string' ? m : m?.misconception || m?.correction || '');
  const trapFor = (name) => {
    const words = String(name || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4);
    const hit = misconceptions.find((m) => {
      const text = misconceptionText(m).toLowerCase();
      return words.some((w) => text.includes(w));
    });
    return hit ? firstSentence(misconceptionText(hit)) : '';
  };
  const cheatsheet = [
    ...theorems.slice(0, 8).map((t) => {
      const name = t.name || 'Theorem';
      const plain = t.statement || t.real_world_utility || t.why_proposed || '';
      return {
        name,
        kind: 'theorem',
        type: 'theorem',
        statement: t.statement || '',
        formula: t.statement || '',
        purpose: compressContent(firstNonEmpty(t.real_world_utility, t.why_proposed, t.historical_context, chapter?.summary) || '', 140, 18),
        whenToUse: compressContent(firstNonEmpty(t.when_to_use, t.condition, `Use when the question asks about ${t.name || 'this theorem'}.`) || '', 140, 18),
        simpleExplanation: simpleExplain(plain, 40),
        analogy: makeAnalogy(name, chapter.name, plain),
        example: realWorldApply(name, subjectId, chapter.name),
        realWorldApplication: realWorldApply(name, subjectId, chapter.name),
        memoryHook: memoryHook(plain, name),
        trap: trapFor(t.name),
        source: 'Authored lesson theorem',
      };
    }),
    ...shortcuts.slice(0, 4).map((s) => {
      const name = s.name || s.title || 'Shortcut';
      const plain = s.method || s.description || s.concept || '';
      return {
        name,
        kind: 'shortcut',
        type: 'shortcut',
        statement: firstNonEmpty(s.concept, s.description, s.method) || '',
        formula: firstNonEmpty(s.method, s.concept) || '',
        purpose: compressContent(firstNonEmpty(s.when_to_use, s.real_numbers_application, s.concept, 'Faster board-exam calculation with the same reasoning.') || '', 140, 18),
        whenToUse: compressContent(firstNonEmpty(s.when_to_use, s.real_numbers_application, s.concept) || '', 140, 18),
        simpleExplanation: simpleExplain(plain, 40),
        analogy: makeAnalogy(name, chapter.name, plain),
        example: realWorldApply(name, subjectId, chapter.name),
        realWorldApplication: realWorldApply(name, subjectId, chapter.name),
        memoryHook: memoryHook(plain, name),
        trap: trapFor(s.name || s.title),
        source: 'Authored shortcut method',
      };
    }),
    ...concepts.slice(0, 8).map((c) => {
      const name = conceptName(c) || 'Concept';
      const plain = conceptText(c);
      return {
        name,
        kind: 'concept',
        type: 'concept',
        statement: plain,
        formula: firstNonEmpty(c.purpose, conceptSummary(c)) || '',
        purpose: compressContent(firstNonEmpty(c.purpose, conceptSummary(c), conceptText(c)) || '', 140, 18),
        whenToUse: compressContent(`When a question tests ${name}.`, 140, 18),
        simpleExplanation: simpleExplain(plain, 40),
        analogy: makeAnalogy(name, chapter.name, plain),
        example: realWorldApply(name, subjectId, chapter.name),
        realWorldApplication: realWorldApply(name, subjectId, chapter.name),
        memoryHook: memoryHook(plain, name),
        trap: trapFor(name),
        source: 'Authored lesson concept',
      };
    }),
  ].filter((row) => row.name && row.statement);

  // ---- Recap ----
  const recap = {
    title: 'Recap',
    learned: concepts.slice(0, 6).map((c) => {
      const name = c.name || c.title || 'Concept';
      const plain = c.key_points?.[0] || c.purpose || c.real_life_application || c.real_life_example || c.day_to_day_usage || firstSentence(c.explanation || '') || '';
      return {
        name,
        simpleExplanation: simpleExplain(plain, 40),
        analogy: makeAnalogy(name, chapter.name, plain),
        example: realWorldApply(name, subjectId, chapter.name),
        realWorldApplication: realWorldApply(name, subjectId, chapter.name),
        memoryHook: memoryHook(plain, name),
      };
    }),
    remember: concepts
      .map((c) => {
        const plain = (Array.isArray(c.key_points) && c.key_points[0])
          || c.purpose || c.real_life_application || c.real_life_example
          || c.day_to_day_usage || firstSentence(c.explanation || '') || '';
        return compressContent(plain, 140, 18);
      })
      .filter(Boolean)
      .slice(0, 6),
  };

  // ---- Exam Notes ----
  const examnotes = [
    ...examQuestions.map((q, index) => {
      const qName = q.question || `Exam Question ${index + 1}`;
      return {
        id: q.id || `exam-q-${index + 1}`,
        kind: 'question',
        frequency: q.marks >= 4 ? 'high' : 'medium',
        type: `Exam Question (${q.marks} mark${q.marks === 1 ? '' : 's'})`,
        marks: q.marks,
        content: `Q: ${q.question}`,
        steps: Array.isArray(q.answer_steps) ? q.answer_steps : [],
        answer: q.final_answer ? compressContent(q.final_answer, 200, 12) : '',
        memoryHook: q.memory_hook || '',
        simpleExplanation: simpleExplain(q.question, 40),
        analogy: makeAnalogy(q.question, chapter.name, q.final_answer || ''),
        example: realWorldApply(q.question, subjectId, chapter.name),
        realWorldApplication: realWorldApply(q.question, subjectId, chapter.name),
      };
    }),
    ...theorems.slice(0, 2).map((t) => ({ kind: 'formula', frequency: 'medium', type: 'Theorem', content: `Theorem: ${t.name} — ${t.statement || ''}` })),
    ...exercises.slice(0, 3).map((e) => ({ kind: 'question', frequency: 'medium', type: 'Practice Question', content: `Q: ${e.question}` })),
    ...misconceptions.slice(0, 2).map((m) => ({ kind: 'definition', frequency: 'medium', type: 'Common Mistake', content: `Avoid: ${m.misconception || m}. Correct: ${m.correction || ''}` })),
  ];

  // ---- Solved Exercises (Solve Like a Teacher) ----
  const solveliketeacher = exercises.length > 0
    ? exercises.map((ex) => buildSolvedExercise(ex, subjectId, chapter.name, chapter.subjectName || subjectId))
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
    ? shortcuts.map((s) => {
        const name = s.name || s.title || 'Shortcut';
        const plain = s.method || s.description || s.concept || '';
        return {
          id: s.name || s.title || 'shortcut',
          name,
          kind: 'shortcut',
          type: 'shortcut',
          method: compressContent(plain, 140, 18),
          whenToUse: compressContent(s.when_to_use || s.real_numbers_application || s.concept || s.example || 'Use when the standard method is too lengthy for board exams.', 140, 18),
          example: s.example || s.examples?.[0]?.problem || s.examples?.[0]?.question || '',
          traditional: compressContent(exercises[0] ? `Standard method: ${firstSentence(exercises[0].solution_step_by_step?.[0] || exercises[0].solution?.[0] || exercises[0].question || '')}` : '', 140, 18),
          simpleExplanation: simpleExplain(plain, 40),
          analogy: makeAnalogy(name, chapter.name, plain),
          example: realWorldApply(name, subjectId, chapter.name),
          realWorldApplication: realWorldApply(name, subjectId, chapter.name),
          memoryHook: memoryHook(plain, name),
        };
      })
    : concepts.slice(0, 5).map((c, i) => {
        const name = c.name || c.title || `Concept ${i + 1}`;
        const keyword = String(name).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4)[0] || '';
        const example = exercises.find((e) => keyword && String(e.question || '').toLowerCase().includes(keyword))
          || examples.find((ex) => keyword && String(ex.problem || ex.title || '').toLowerCase().includes(keyword));
        return {
          id: `shortcut-c${i + 1}`,
          name: `${name} — recall-first method`,
          method: compressContent(conceptText(c), 140, 18),
          whenToUse: compressContent(`When a board question tests ${name}.`, 140, 18),
          simpleExplanation: simpleExplain(conceptText(c), 40),
          analogy: makeAnalogy(name, chapter.name, conceptText(c)),
          example: realWorldApply(name, subjectId, chapter.name),
          realWorldApplication: realWorldApply(name, subjectId, chapter.name),
          memoryHook: memoryHook(conceptText(c), name),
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
        const name = (typeof m === 'string' ? m : m.misconception || 'Mistake') || `Mistake ${index + 1}`;
        const plain = split.correction || split.misconception || '';
        return {
          id: (typeof m === 'string' ? `mistake-${index + 1}` : (m.id || m.misconception || 'mistake')),
          misconception: split.misconception,
          correction: compressContent(split.correction, 140, 18),
          whyItHappens: compressContent(typeof m === 'string' ? '' : (m.why || m.cause || m.reason || ''), 140, 18),
          howToAvoid: compressContent(typeof m === 'string' ? '' : (m.howToAvoid || m.avoid || ''), 140, 18),
          simpleExplanation: simpleExplain(plain, 40),
          analogy: makeAnalogy(name, chapter.name, plain),
          example: realWorldApply(name, subjectId, chapter.name),
          realWorldApplication: realWorldApply(name, subjectId, chapter.name),
          memoryHook: memoryHook(plain, name),
        };
      })
    : [
        {
          id: 'mistake-1',
          misconception: 'Writing only final answers without specifying theorems, rules, or intermediate steps',
          correction: 'Always write the theorem name, governing law, and formula explicitly',
          whyItHappens: 'Rushing under time pressure',
          howToAvoid: 'Use the 4-step answer framework to capture step marks',
          simpleExplanation: 'Write down every step and the rule you used, not just the final number.',
          analogy: 'Like showing your work in a math exam so the teacher sees your thinking.',
          example: 'For an HCF question, write each division step instead of jumping to 45.',
          realWorldApplication: 'Use whenever writing board answers — markers award step marks for each correct step.',
          memoryHook: 'Steps first, answer last.',
        },
        {
          id: 'mistake-2',
          misconception: 'Forgetting SI units or direction in final numerical or descriptive answers',
          correction: 'Circle the unit requirement in the question and verify upon completion',
          whyItHappens: 'Cognitive fatigue near exam end',
          howToAvoid: 'Check units during final review',
          simpleExplanation: 'Always attach the correct unit (metre, second, kg) to your final answer.',
          analogy: 'Like saying "5" instead of "5 kilograms" — the number alone is incomplete.',
          example: 'Answer "5 kg" not just "5" when asked for mass.',
          realWorldApplication: 'Use whenever answering numerical questions in Science or Mathematics board exams.',
          memoryHook: 'Number + Unit = Complete Answer.',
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
          simpleExplanation: simpleExplain(e.question, 40),
          analogy: makeAnalogy(e.question, chapter.name, e.question),
          example: realWorldApply(e.question, subjectId, chapter.name),
          realWorldApplication: realWorldApply(e.question, subjectId, chapter.name),
          memoryHook: memoryHook(e.question, patternType),
          similarQuestions: `See exercises in the same difficulty level (${e.difficulty || 'medium'}).`,
        };
      })
    : concepts.slice(0, 5).map((c, i) => ({
        id: `pattern-${i + 1}`,
        pattern: `Direct conceptual or descriptive question testing ${c.name || c.title}`,
        type: i % 2 === 0 ? 'simple' : 'medium',
        solutionApproach: 'State definition, provide mathematical or real-world example, summarize significance.',
        simpleExplanation: simpleExplain(c.name || c.title || '', 40),
        analogy: makeAnalogy(c.name || c.title, chapter.name, conceptText(c)),
        example: realWorldApply(c.name || c.title, subjectId, chapter.name),
        realWorldApplication: realWorldApply(c.name || c.title, subjectId, chapter.name),
        memoryHook: memoryHook(c.name || c.title, c.name || c.title),
        similarQuestions: 'Standard NCERT exercise questions',
      }));

  // ---- Formulasheet ----
  const rawFormulasheet = [
    ...theorems.map((t) => {
      const name = t.name || 'Theorem';
      const plain = t.statement || t.real_world_utility || '';
      return {
        name,
        kind: 'formula',
        statement: t.statement || '',
        formula: t.statement || '',
        whenToUse: t.real_world_utility || 'Apply when the theorem condition is met',
        example: t.examples?.[0]?.problem || '',
        simpleExplanation: simpleExplain(plain, 40),
        analogy: makeAnalogy(name, chapter.name, plain),
        example: realWorldApply(name, subjectId, chapter.name),
        realWorldApplication: realWorldApply(name, subjectId, chapter.name),
        memoryHook: memoryHook(plain, name),
      };
    }),
    ...shortcuts.map((s) => {
      const name = s.name || s.title || 'Shortcut';
      const plain = s.method || s.description || s.concept || '';
      return {
        name,
        kind: 'rule',
        statement: s.concept || s.description || '',
        formula: s.method || s.concept || '',
        whenToUse: s.when_to_use || s.real_numbers_application || s.concept || 'Use for quick calculation in board exams',
        example: s.example || s.examples?.[0]?.problem || s.examples?.[0]?.question || '',
        simpleExplanation: simpleExplain(plain, 40),
        analogy: makeAnalogy(name, chapter.name, plain),
        example: realWorldApply(name, subjectId, chapter.name),
        realWorldApplication: realWorldApply(name, subjectId, chapter.name),
        memoryHook: memoryHook(plain, name),
      };
    }),
  ];
  const formulasheet = rawFormulasheet.length > 0
    ? rawFormulasheet
    : concepts.slice(0, 5).map((c) => {
        const name = c.name || c.title;
        const plain = conceptText(c);
        return {
          name,
          kind: subjectId === 'mathematics' || subjectId === 'science' ? 'rule' : 'pattern',
          statement: plain,
          formula: c.purpose || conceptText(c),
          whenToUse: 'Apply when analyzing or writing board exam answers',
          example: c.real_life_example || '',
          simpleExplanation: simpleExplain(plain, 40),
          analogy: makeAnalogy(name, chapter.name, plain),
          example: realWorldApply(name, subjectId, chapter.name),
          realWorldApplication: realWorldApply(name, subjectId, chapter.name),
          memoryHook: memoryHook(plain, name),
        };
      });

  // ---- Science-specific: Experiments ----
  let scienceExperiments = [];
  let mcqAnswers = [];
  let bibliographyAndEquations = { equations: [], bibliography: [] };

  if (subjectId === 'science') {
    scienceExperiments = buildScienceExperiments(effectiveChapterId, chapter.name);
    mcqAnswers = buildMcqAnswers(quizzes);
    bibliographyAndEquations = buildBibliographyAndEquations(lesson, subjectId);
  }

  // ---- Social Studies: Historical Data ----
  let socialStudiesData = { historicalEvents: [], revoltsAndWars: [], renaissanceEvents: [], importantDates: [], questionNotes: [] };
  if (subjectId === 'social-science' || subjectId === 'social') {
    socialStudiesData = buildSocialStudiesData(lesson, chapter.name);
  }

  // ---- Cause & Effect ----
  const causeeffect = concepts.map((c) => {
    const name = c.name || c.title || 'Concept';
    const plain = c.real_life_example || c.real_life_application || c.explanation || c.key_points?.[0] || '';
    return {
      cause: name,
      effect: plain,
      secondaryEffects: (c.key_points || []).slice(1, 3),
      simpleExplanation: simpleExplain(plain, 40),
      analogy: makeAnalogy(name, chapter.name, plain),
      example: realWorldApply(name, subjectId, chapter.name),
      realWorldApplication: realWorldApply(name, subjectId, chapter.name),
      memoryHook: memoryHook(plain, name),
    };
  });

  // ---- Process Breakdown ----
  const normalizeSteps = (rawSteps, fallbackConcepts) => {
    const list = Array.isArray(rawSteps) && rawSteps.length ? rawSteps : null;
    if (list) {
      return list.map((s, i) => (typeof s === 'string'
        ? { step: i + 1, name: s, description: '' }
        : { step: s.step || i + 1, name: s.name || s.label || s.title || s.action || s.text || `Step ${i + 1}`, description: s.description || s.detail || '' }));
    }
    return fallbackConcepts.slice(0, 5).map((c, i) => ({ step: i + 1, name: c.name || c.title, description: c.explanation || '' }));
  };
  const processSteps = normalizeSteps(flowcharts[0]?.steps, concepts);
  const processbreakdown = {
    title: flowcharts[0]?.title || 'Process Breakdown',
    input: compressContent((lesson?.prerequisite_nodes || []).join(', ') || `${chapter.name} concepts and given data`, 160, 18),
    steps: processSteps.map((s) => ({ ...s, name: compressContent(s.name || `Step ${s.step}`, 100, 12), description: compressContent(s.description || '', 140, 18), simpleExplanation: simpleExplain(s.name || `Step ${s.step}`, 30), analogy: makeAnalogy(s.name || `Step ${s.step}`, chapter.name, s.description || ''), realWorldApplication: realWorldApply(s.name || `Step ${s.step}`, subjectId, chapter.name), memoryHook: memoryHook(s.name || `Step ${s.step}`, `Step ${s.step}`) })),
    output: compressContent((lesson?.outcomes || [])[0] || `Understood ${chapter.name} process and solved board-style answers`, 160, 18),
    mermaid: flowchartSource(flowcharts[0]?.title || 'Process Breakdown', processSteps.map((s) => s.name)),
  };

  // ---- Mechanism ----
  const mechanism = concepts.slice(0, 5).map((c) => ({
    concept: c.name || c.title || 'Concept',
    explanation: compressContent(c.explanation || c.key_points?.[0] || '', 140, 18),
    howItWorks: compressContent(c.day_to_day_usage?.[0] || '', 140, 18),
    components: concepts.slice(0, 5).map((x) => x.name || x.title || ''),
    interactions: conceptRelations(
      concepts.slice(0, 6).map((x, idx) => ({ id: `n-${idx}`, label: x.name || x.title })),
      concepts.slice(1, 6).map((_, idx) => [`n-${idx}`, `n-${idx + 1}`]),
    ).slice(0, 4),
    outcome: compressContent(c.purpose || '', 140, 18),
  }));

  // ---- Scientific Story ----
  const scientificstory = (theorems && theorems.length) ? {
    title: 'Scientific Story',
    problem: compressContent(chapter.summary || `A problem in ${chapter.name} needed solving.`, 200, 18),
    discovery: compressContent(theorems[0].statement || conceptText(concepts[0]) || chapter.summary || '', 200, 18),
    experiment: scienceExperiments[0]?.objective || '',
    result: compressContent(theorems[0].historical_context || theorems[0].why_proposed || conceptText(concepts[1]) || (lesson?.outcomes || []).slice(-1)[0] || chapter.summary || '', 200, 18),
    impact: compressContent(theorems[0].real_world_utility || concepts[0]?.real_life_example || '', 200, 18),
    story: compressContent(theorems[0].historical_context || theorems[0].why_proposed || conceptText(concepts[0]) || '', 200, 18),
    scientist: theorems[0].proposed_by?.name || 'Historical Scholar',
    era: theorems[0].proposed_by?.era || '',
  } : {
    title: 'Scientific Story & Historical Arc',
    problem: compressContent(chapter.summary || `The progressive development of ${chapter.name}.`, 200, 18),
    discovery: compressContent(conceptText(concepts[0]) || chapter.summary || '', 200, 18),
    experiment: scienceExperiments[0]?.objective || '',
    result: compressContent(conceptText(concepts[1]) || (lesson?.outcomes || []).slice(-1)[0] || chapter.summary || `The progressive development of ${chapter.name} spans seminal contributions by educators and scholars.`, 200, 18),
    impact: compressContent(concepts[0]?.real_life_example || concepts[0]?.real_life_application || '', 200, 18),
    story: compressContent(conceptText(concepts[0]) || chapter.summary || `The progressive development of ${chapter.name} spans seminal contributions by educators and scholars.`, 200, 18),
    scientist: 'Core Educational Tradition',
    era: 'Curriculum Foundations',
  };

  // ---- Break It Down ----
  const breakitdown = concepts.slice(0, 6).map((c, i) => ({
    part: c.name || c.title || 'Part',
    detail: compressContent((Array.isArray(c.key_points) && c.key_points.length ? c.key_points.join('; ') : '') || conceptText(c), 160, 18),
    depth: i + 1,
    dependsOn: i > 0 ? [concepts[i - 1].name || concepts[i - 1].title || ''] : [],
  }));

  // ---- Learn from Scratch ----
  const learnfromscratch = chapter && chapter.summary ? {
    title: 'Learn from Scratch',
    summary: compressContent(chapter.summary, 300),
    what: compressContent(chapter.summary, 300),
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
      hint: compressContent(typeof m === 'string' ? '' : (m.correction || ''), 140, 18),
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
      story: compressContent(c.real_life_example || c.real_life_application || c.purpose || c.explanation || '', 140, 18),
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
      explanation: compressContent(stepTexts.join(' ') || q.final_answer || '', 200, 18),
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
            explanation: compressContent((typeof q.explanation === 'string' ? q.explanation : q.explanation?.correct) || 'Refer to NCERT textbook.', 200, 18),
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
            explanation: compressContent(`In the CBSE Class X curriculum, ${c.name || c.title} is an essential assessment benchmark.`, 200, 18),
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
      const rawBranches = Array.isArray(mindMaps?.branches) && mindMaps.branches.length
        ? mindMaps.branches
        : concepts.slice(0, 8).map((c) => ({
            concept: conceptName(c),
            sub_nodes: (Array.isArray(c.key_points) && c.key_points.length
              ? c.key_points
              : [c.purpose, c.real_life_application, c.real_life_example, conceptText(c)]
            ).filter(Boolean).slice(0, 4),
            connections: '',
          }));
      let branches = rawBranches
        .map((b) => {
          const name = safeStr(b.concept || b.name || b.title).trim();
          const leaves = (b.sub_nodes || b.subtopics || b.children || [])
            .map((s) => (typeof s === 'string' ? s : s?.name || s?.title || s?.label || ''))
            .map((s) => safeStr(s).trim())
            .filter(Boolean)
            .slice(0, 6);
          return { name, concept: name, leaves, subtopics: leaves, connections: safeStr(b.connections).trim() };
        })
        .filter((b) => b.name);
      if (!topicScope.all) {
        const focusWords = new Set(concepts.map(conceptName).join(' ').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
        const filtered = branches.filter((b) => b.name.toLowerCase().split(/[^a-z0-9]+/).some((w) => focusWords.has(w)));
        if (filtered.length) branches = filtered;
      }
      branches = branches.map((b) => ({
        ...b,
        leaves: b.leaves.length ? b.leaves : [b.connections || conceptRole(allConcepts.find((c) => conceptName(c) === b.name) || {}) || b.name],
        subtopics: b.leaves.length ? b.leaves : [b.connections || conceptRole(allConcepts.find((c) => conceptName(c) === b.name) || {}) || b.name],
      }));
      const title = mindMaps?.title || `${chapter.name} Mind Map`;
      return {
        title,
        root: chapter.name,
        focus: topicScope.name,
        branches,
        textOutline: [chapter.name, ...branches.flatMap((b) => [`- ${b.name}`, ...b.leaves.map((leaf) => `  - ${leaf}`)])],
        mermaid: mindmapSource(title, branches),
      };
    })(),
    conceptmap: (() => {
      const baseNodes = conceptMaps?.nodes?.length
        ? conceptMaps.nodes
        : (graph?.nodes?.length
          ? graph.nodes
          : concepts.map((c, idx) => ({ id: `n-${idx}`, label: conceptName(c), group: idx === 0 ? 'foundation' : 'concept' })));
      const baseEdges = conceptMaps?.edges?.length
        ? conceptMaps.edges
        : (graph?.edges?.length
          ? graph.edges
          : concepts.slice(1).map((_, idx) => ['n-0', `n-${idx + 1}`]));
      const roleById = new Map(concepts.map((c) => [c.id || slugify(conceptName(c)), conceptRole(c)]));
      const nodes = baseNodes.map((n) => {
        const id = n.id || slugify(n.label || n.name);
        return {
          ...n,
          id,
          label: n.label || n.name || id,
          role: roleById.get(id) || n.role || '',
          focus: !topicScope.all && concepts.some((c) => conceptName(c) === (n.label || n.name)),
        };
      });
      const relations = conceptRelations(nodes, baseEdges).map((r) => {
        const targetRole = nodes.find((n) => n.id === r.to)?.role || '';
        return { ...r, explanation: `${r.fromLabel} ${r.label} ${r.toLabel}.${targetRole ? ` ${targetRole}` : ''}` };
      });
      const title = conceptMaps?.title || graph?.title || `${chapter.name} Concept Map`;
      return {
        title,
        focus: topicScope.name,
        nodes,
        edges: baseEdges,
        relations,
        textTable: relations.map((r) => ({ from: r.fromLabel, relation: r.label, to: r.toLabel, explanation: r.explanation })),
        mermaid: conceptMapSource(title, nodes, relations),
      };
    })(),
    flowchart: (() => {
      const authored = flowcharts[0]?.steps || [];
      const title = flowcharts[0]?.title || `${chapter.name} Logical Flowchart`;
      let nodes;
      if (authored.length) {
        nodes = authored.map((s, idx) => {
          const order = Number(s.order) || idx + 1;
          const action = s.action || s.text || s.step || s.label || `Step ${order}`;
          const kind = s.decision ? 'decision' : (/^(end|stop|result|finish|done)/i.test(String(action)) ? 'end' : 'process');
          const nextRaw = s.next;
          return {
            order,
            label: action,
            action,
            kind,
            yes: s.if_yes ? Number(s.if_yes) : null,
            no: s.if_no ? Number(s.if_no) : null,
            next: nextRaw && nextRaw !== 'END' ? Number(nextRaw) : null,
          };
        });
      } else {
        const focus = concepts.slice(0, 6);
        nodes = focus.map((c, idx) => ({
          order: idx + 1,
          label: conceptName(c) || `Step ${idx + 1}`,
          action: conceptName(c) || `Step ${idx + 1}`,
          kind: idx === focus.length - 1 ? 'end' : 'process',
          yes: null,
          no: null,
          next: idx < focus.length - 1 ? idx + 2 : null,
        }));
      }
      nodes = nodes.map((n, idx) => (n.kind !== 'decision' && !n.next && idx < nodes.length - 1
        ? { ...n, next: nodes[idx + 1].order }
        : n));
      return {
        title,
        focus: topicScope.name,
        steps: nodes.map((n) => n.label),
        nodes,
        start: nodes[0]?.label || 'Start',
        result: nodes.filter((n) => n.kind === 'end').slice(-1)[0]?.label || nodes.slice(-1)[0]?.label || `Master ${chapter.name}`,
        textSteps: nodes.map((n) => `Step ${n.order}: ${n.label}${n.kind === 'decision'
          ? ` — Yes → ${n.yes ? `Step ${n.yes}` : 'end'}; No → ${n.no ? `Step ${n.no}` : 'end'}`
          : ''}`),
        mermaid: structuredFlowchartSource(title, nodes),
      };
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
    visualsummary: (() => {
      const blocks = visualizations.length
        ? visualizations.map((v, idx) => {
            const props = v.visualizationProperties || {};
            const rawItems = props.markers || props.points || props.labels || props.nodes || [];
            const items = rawItems
              .map((m) => (typeof m === 'string' ? m : m?.label || m?.name || m?.title || (m?.position != null ? `${m.position}` : '')))
              .filter(Boolean)
              .slice(0, 6);
            return {
              kind: 'block',
              heading: props.title || `Visual ${idx + 1}`,
              type: props.type || 'diagram',
              items: items.length ? items : [props.description || props.title || 'Diagram'],
              description: props.description || '',
            };
          })
        : [{
            kind: 'block',
            heading: `${chapter.name} Overview`,
            type: 'concept',
            items: allConcepts.slice(0, 5).map((c) => conceptName(c)).filter(Boolean),
            description: chapter.summary || '',
          }];
      return { title: 'Visual Summary', count: blocks.length, items: blocks.map((b) => b.heading), blocks };
    })(),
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
      grounding: groundingFor({ chapter, lesson, usedConcepts: concepts }),
    });
  }

  const framedAids = applyPersonaToAids(aids, activePersona, {
    chapter,
    topic: topicScope,
    outcomes: lesson?.outcomes || [],
    concepts: allConcepts,
    misconceptions,
  });
  const topics = [
    topicScope.index.whole,
    ...topicScope.index.official,
    ...topicScope.index.concepts,
  ];

  return {
    subjectId,
    chapterId,
    chapterName: chapter ? chapter.name : null,
    subjectName: chapter ? chapter.subjectName : null,
    hasLesson: Boolean(lesson),
    stats: chapterStats,
    persona: activePersona,
    personaLabel: PERSONAS[activePersona]?.label || 'Student',
    topic: { id: topicScope.id, name: topicScope.name, all: topicScope.all, auto: topicScope.auto, basedOn: topicScope.basedOn },
    topics,
    aids: framedAids,
    aidsWithContent: framedAids.filter((a) => a.hasContent),
    sharedContext: {
      topic: sharedContext.topic,
      topicId: sharedContext.topicId,
      persona: sharedContext.persona,
      personaLabel: sharedContext.personaLabel,
      audienceLevel: sharedContext.audienceLevel,
      learningGoal: sharedContext.learningGoal,
      proficiency: sharedContext.proficiency,
      completedChapterIds: sharedContext.completedChapterIds,
      curriculumStructure: sharedContext.curriculumStructure,
      allConcepts: sharedContext.allConcepts,
      focusConcepts: sharedContext.focusConcepts,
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
