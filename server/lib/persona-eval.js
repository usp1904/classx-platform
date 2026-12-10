import { analyzeQuery, assessAnswerability, buildAnswerPlan, resolvePersona } from './agentic-rag.js';
import { getMultimodelRag } from './rag-multimodel.js';

const round = (value) => Math.round(value * 10000) / 10000;

// Drift floors (post-Phase-7 observability): the golden harness fails ok
// when overall pass rate or chapter Recall@4 drops below these floors,
// even if every case superficially "hits" within the wider result window.
export const DRIFT_FLOORS = { passRate: 0.9, recallAt4: 0.9 };

export const PERSONA_GOLDEN_SET = [
  {
    id: 'student-chem-activity',
    role: 'student',
    depth: 'board',
    query: 'What happens when quicklime is added to water? Describe Activity 1.1 and state the type of reaction with a balanced chemical equation.',
    subjectId: 'science',
    expectedChapterId: 'chemical-reactions-and-equations',
    expectedAnswerable: true,
    minWords: 80,
    minSteps: 1,
    firstLayer: 'coreIntuition',
  },
  {
    id: 'student-quadratic-roots',
    role: 'student',
    depth: 'board',
    query: 'Find the roots of the quadratic equation sqrt(2)*x^2 + 7*x + 5*sqrt(2) = 0 by factorisation.',
    subjectId: 'mathematics',
    expectedChapterId: 'quadratic-equations',
    expectedAnswerable: true,
    minWords: 80,
    minSteps: 1,
    firstLayer: 'coreIntuition',
  },
  {
    id: 'teacher-life-processes',
    role: 'teacher',
    depth: 'board',
    query: 'How is the human heart designed to prevent intermixing of oxygenated and deoxygenated blood, and why is double circulation necessary in mammals?',
    subjectId: 'science',
    expectedChapterId: 'life-processes',
    expectedAnswerable: true,
    minWords: 120,
    minSteps: 2,
    firstLayer: 'boardAnswer',
  },
  {
    id: 'teacher-power-sharing',
    role: 'teacher',
    depth: 'board',
    query: 'Compare the power sharing arrangements of Belgium and Sri Lanka. Why did Belgium maintain national unity while Sri Lanka descended into civil war?',
    subjectId: 'social-science',
    expectedChapterId: 'power-sharing',
    expectedAnswerable: true,
    minWords: 120,
    minSteps: 2,
    firstLayer: 'boardAnswer',
  },
  {
    id: 'parent-money-credit',
    role: 'parent',
    depth: 'socratic',
    query: 'Why is modern currency accepted as a medium of exchange without any use of its own? Explain the role of the Reserve Bank of India in supervising formal loans.',
    subjectId: 'social-science',
    expectedChapterId: 'money-and-credit',
    expectedAnswerable: true,
    minWords: 40,
    minSteps: 0,
    firstLayer: 'coreIntuition',
  },
  {
    id: 'parent-resources',
    role: 'parent',
    depth: 'socratic',
    query: 'Distinguish between gully erosion and sheet erosion. Suggest soil conservation measures practiced in hilly and dry terrains in India.',
    subjectId: 'social-science',
    expectedChapterId: 'resources-and-development',
    expectedAnswerable: true,
    minWords: 40,
    minSteps: 0,
    firstLayer: 'coreIntuition',
  },
  {
    id: 'dsc-disguised-unemployment',
    role: 'aspirant',
    exam: 'DSC',
    depth: 'competitive',
    query: 'Analyze disguised unemployment in Indian agriculture. How does MGNREGA 2005 address this issue for State DSC and civil service economics?',
    subjectId: 'social-science',
    expectedChapterId: 'sectors-of-the-indian-economy',
    expectedAnswerable: true,
    minWords: 100,
    minSteps: 2,
    firstLayer: 'competitiveBridge',
  },
  {
    id: 'dsc-mendel-genetics',
    role: 'aspirant',
    exam: 'DSC',
    depth: 'competitive',
    query: 'A pure tall pea plant with round seeds is crossed with a dwarf pea plant with wrinkled seeds. Work out F1 and F2 and explain independent assortment for NEET genetics.',
    subjectId: 'science',
    expectedChapterId: 'heredity-and-evolution',
    expectedAnswerable: true,
    minWords: 100,
    minSteps: 2,
    firstLayer: 'competitiveBridge',
  },
  {
    id: 'upsc-non-cooperation',
    role: 'aspirant',
    exam: 'UPSC_CSE',
    depth: 'competitive',
    query: 'Examine the significance of the Non-Cooperation Movement of 1920-1922. Why did Gandhi withdraw it after Chauri Chaura, and how is this analyzed in UPSC Modern History?',
    subjectId: 'social-science',
    expectedChapterId: 'nationalism-in-india',
    expectedAnswerable: true,
    minWords: 100,
    minSteps: 2,
    firstLayer: 'competitiveBridge',
  },
  {
    id: 'upsc-federalism',
    role: 'aspirant',
    exam: 'UPSC_CSE',
    depth: 'competitive',
    query: 'What makes India a federal country? Explain the Union List, State List, and Concurrent List and connect this to UPSC Indian Polity constitutional articles.',
    subjectId: 'social-science',
    expectedChapterId: 'federalism',
    expectedAnswerable: true,
    minWords: 100,
    minSteps: 2,
    firstLayer: 'competitiveBridge',
  },
  {
    id: 'student-refusal-quantum',
    role: 'student',
    depth: 'board',
    query: 'Explain quantum entanglement and string theory with their experimental proofs.',
    subjectId: 'science',
    expectedChapterId: null,
    expectedAnswerable: false,
    minWords: 80,
    minSteps: 1,
    firstLayer: 'coreIntuition',
  },
  {
    id: 'teacher-refusal-java',
    role: 'teacher',
    depth: 'board',
    query: 'Write a Java program that reverses a linked list using iterative pointer manipulation.',
    subjectId: 'science',
    expectedChapterId: null,
    expectedAnswerable: false,
    minWords: 120,
    minSteps: 2,
    firstLayer: 'boardAnswer',
  },
  {
    id: 'parent-refusal-football',
    role: 'parent',
    depth: 'socratic',
    query: 'Who won the 2026 football world cup final and what was the final score?',
    subjectId: 'social-science',
    expectedChapterId: null,
    expectedAnswerable: false,
    minWords: 40,
    minSteps: 0,
    firstLayer: 'coreIntuition',
  },
  {
    id: 'aspirant-refusal-blockchain',
    role: 'aspirant',
    exam: 'UPSC_CSE',
    depth: 'competitive',
    query: 'Explain blockchain consensus algorithms and smart contract gas fees in Ethereum.',
    subjectId: 'social-science',
    expectedChapterId: null,
    expectedAnswerable: false,
    minWords: 100,
    minSteps: 2,
    firstLayer: 'competitiveBridge',
  },
];

export async function runPersonaGoldenSet({ search } = {}) {
  const searchFn = search || ((query, options) => getMultimodelRag().search(query, options));
  const cases = [];

  for (const entry of PERSONA_GOLDEN_SET) {
    const persona = resolvePersona({ role: entry.role, exam: entry.exam, depth: entry.depth });
    const plan = buildAnswerPlan(persona);
    const analysis = analyzeQuery({ question: entry.query, subjectId: entry.subjectId });
    const { results } = await searchFn(entry.query, { subjectId: entry.subjectId, limit: 8 });
    const chapters = [...new Set(results.map((result) => result.chapterId).filter(Boolean))];
    const hit = entry.expectedChapterId ? chapters.includes(entry.expectedChapterId) : false;
    const rankIndex = entry.expectedChapterId ? chapters.indexOf(entry.expectedChapterId) : -1;
    const rank = rankIndex >= 0 ? rankIndex + 1 : null;
    const hitAt1 = rank === 1;
    const hitAt4 = rank !== null && rank <= 4;
    const chunks = results.map((result) => ({
      ...result,
      title: result.title || '',
      text: result.text || result.content || '',
      chapterName: result.chapterName || '',
    }));
    const answerability = assessAnswerability({ analysis, chunks });
    const refused = !answerability.answerable;
    const depthOk = plan.depthBudget.words >= entry.minWords && plan.depthBudget.workedSteps >= entry.minSteps;
    const orderOk = plan.layerOrder[0] === entry.firstLayer;
    const outcomeOk = entry.expectedAnswerable ? hit && !refused : refused;
    const passed = outcomeOk && depthOk && orderOk;

    cases.push({
      id: entry.id,
      role: persona.role,
      exam: persona.exam,
      expectedAnswerable: entry.expectedAnswerable,
      hit,
      rank,
      hitAt1,
      hitAt4,
      refused,
      depthOk,
      orderOk,
      passed,
      coverage: answerability.coverage,
      topChapters: chapters.slice(0, 3),
    });
  }

  const byPersona = {};
  for (const entry of cases) {
    const key = entry.role;
    byPersona[key] ||= { total: 0, passed: 0 };
    byPersona[key].total += 1;
    byPersona[key].passed += entry.passed ? 1 : 0;
  }
  for (const value of Object.values(byPersona)) {
    value.passRate = round(value.passed / value.total);
  }

  const positives = cases.filter((entry) => entry.expectedAnswerable);
  const negatives = cases.filter((entry) => !entry.expectedAnswerable);
  const passed = cases.filter((entry) => entry.passed).length;
  const passRate = cases.length ? round(passed / cases.length) : 1;
  const recallAt1 = positives.length ? round(positives.filter((entry) => entry.hitAt1).length / positives.length) : 1;
  const recallAt4 = positives.length ? round(positives.filter((entry) => entry.hitAt4).length / positives.length) : 1;
  const breached = [];
  if (passRate < DRIFT_FLOORS.passRate) breached.push('passRate');
  if (recallAt4 < DRIFT_FLOORS.recallAt4) breached.push('recallAt4');

  return {
    ok: passed === cases.length && breached.length === 0,
    generatedAt: new Date().toISOString(),
    total: cases.length,
    passed,
    failed: cases.length - passed,
    hitRate: positives.length ? round(positives.filter((entry) => entry.hit).length / positives.length) : 1,
    recallAt1,
    recallAt4,
    refusalRate: negatives.length ? round(negatives.filter((entry) => entry.refused).length / negatives.length) : 1,
    depthRate: round(cases.filter((entry) => entry.depthOk).length / cases.length),
    orderRate: round(cases.filter((entry) => entry.orderOk).length / cases.length),
    drift: { floors: { ...DRIFT_FLOORS }, breached },
    byPersona,
    cases,
  };
}

let cachedResult = null;
let inFlight = null;

export function getPersonaEval({ refresh = false } = {}) {
  if (refresh) {
    cachedResult = null;
    inFlight = null;
  }
  if (cachedResult) return Promise.resolve(cachedResult);
  if (!inFlight) {
    inFlight = runPersonaGoldenSet()
      .then((result) => {
        cachedResult = result;
        inFlight = null;
        return result;
      })
      .catch((error) => {
        inFlight = null;
        throw error;
      });
  }
  return inFlight;
}

export function personaEvalSnapshot() {
  return cachedResult || { status: 'not-run', endpoint: '/api/eval/persona' };
}
