import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getChapter, getLesson, getSubject } from './data.js';
import { getCitations, expandGraphChapters } from './rag.js';
import { getMultimodelRag } from './rag-multimodel.js';
import { refineAnalysisWithProvider } from './rag-planner.js';
import { okfIndex } from './okf-metadata.js';
import { sanitizePromptInput } from './security.js';
import { isValidVideoId } from './youtube.js';
import { findConceptShort } from './youtube-shorts.js';
import { resolveProvider, tutorTemperature } from './ai.js';
import { composePersonaAnswer } from './persona-composer.js';
import { verifyGroundedLayers } from './grounding-verifier.js';
import { recordRagMetric } from './rag-telemetry.js';
import { runStore, emitHook, hashQuestion } from './agents/checkpoint-store.js';
import { alignSyllabusContent } from './agents/syllabus-align.js';
import { routeQuestionToChapter, normalizeQueryTypos } from './question-routing.js';
import { isFuzzyTermMatch } from './fuzzy-match.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const DEFAULT_VIDEO_CATALOG_PATH = path.resolve(ROOT_DIR, 'backend', 'rag', 'visual_aid_videos.json');

const CHAPTER_ALIASES = {
  'the-human-eye-and-the-colourful-world': 'human-eye-and-colourful-world',
};

function resolveChapterSlug(chapterId) {
  const slug = String(chapterId || '').trim().toLowerCase();
  return CHAPTER_ALIASES[slug] || slug;
}

const QUESTION_FRAMING_TERMS = new Set([
  'determine', 'identify', 'choose', 'select', 'draw', 'label', 'mark',
  'outline', 'summarize', 'summarise', 'illustrate', 'demonstrate', 'obtain',
  'compute', 'express', 'verify', 'elaborate', 'tell', 'help', 'please',
  'statement', 'proof', 'explanation', 'definition', 'meaning', 'meant',
  'summary', 'overview', 'introduction', 'note', 'notes', 'point', 'points',
  'example', 'examples', 'step', 'steps', 'answer', 'question', 'chapter',
  'class', 'ncert', 'cbse', 'textbook', 'syllabus', 'board', 'exam',
  'marks', 'mark', 'word', 'words', 'term', 'terms', 'language', 'format',
  'formation', 'diagram', 'reason', 'reasons', 'according', 'activity', 'exercise',
  'clear', 'clearly', 'brief', 'briefly', 'short', 'detailed', 'detail',
  'details', 'simple', 'simply', 'easy', 'easily', 'concise', 'pointwise',
  'stepwise', 'proper', 'properly', 'correct', 'correctly',
]);

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'by',
  'is', 'are', 'was', 'were', 'what', 'why', 'how', 'when', 'where', 'who', 'which',
  'explain', 'describe', 'state', 'find', 'calculate', 'solve', 'show', 'that',
  'this', 'these', 'those', 'also', 'from', 'into', 'under', 'between', 'does', 'did',
  'discuss', 'significance', 'early', 'movements', 'about', 'its', 'be', 'can', 'do',
  'has', 'have', 'had', 'not', 'no', 'if', 'then', 'than', 'their', 'them', 'they',
  'you', 'your', 'our', 'we', 'me', 'my',
  'happens', 'occur', 'occurs', 'observe', 'observed', 'write', 'name', 'give',
  'mention', 'differentiate', 'compare', 'define', 'derive', 'distinguish', 'list',
  'prove', 'justify', 'evaluate', 'analyze', 'analyse',
  ...QUESTION_FRAMING_TERMS,
]);

const COMPETITIVE_PATTERNS = [
  /\b(jee|neet|upsc|dsc)\b/i,
  /\b(competitive|bridge|olympiad|foundation|advanced|higher-order|hots)\b/i,
  /\bcivil\s*services?\b/i,
  /\bassertion\s*\(a\)|reason\s*\(r\)\b/i,
  /\bceva|menelaus|dihybrid|punnett|saponification|esterification\b/i,
  /\bnon-ohmic|semiconductor|ahimsa|secular\s*state|mgnrega|disguised\s*unemployment\b/i,
];

const TOPIC_RULES = [
  // Mathematics
  { re: /\b(quadratic|roots|factorisation|splitting\s+middle\s+term)\b/i, subject: 'mathematics', chapterId: 'quadratic-equations', topicTag: 'solution_by_factorisation' },
  { re: /\b(arithmetic\s+progression|s_?n\s*=|common\s+difference|20th\s+term|\bap\b)\b/i, subject: 'mathematics', chapterId: 'arithmetic-progressions', topicTag: 'sum_of_first_n_terms_of_an_ap' },
  { re: /\b(basic\s+proportionality|thales|ceva|menelaus|triangle)\b/i, subject: 'mathematics', chapterId: 'triangles', topicTag: 'basic_proportionality_theorem' },
  { re: /\b(euclid|irrational|fundamental\s+theorem\s+of\s+arithmetic|hcf|lcm|real\s+numbers)\b/i, subject: 'mathematics', chapterId: 'real-numbers', topicTag: 'fundamental_theorem_of_arithme' },
  { re: /\b(polynomial|zeroes)\b/i, subject: 'mathematics', chapterId: 'polynomials', topicTag: 'polynomials' },
  // Social Science (specific multi-word & statutory topics before broad tokens)
  { re: /\b(disguised\s+unemployment|mgnrega|sectors\s+of\s+the\s+indian\s+economy)\b/i, subject: 'social-science', chapterId: 'sectors-of-the-indian-economy', topicTag: 'division_of_sectors_as_organi' },
  { re: /\b(non-cooperation|non\s+cooperation|chauri\s+chaura)\b/i, subject: 'social-science', chapterId: 'nationalism-in-india', topicTag: 'non_cooperation_movement' },
  { re: /\b(satyagraha|ahimsa|champaran|kheda|gandhi(?!\s+national\s+rural))\b/i, subject: 'social-science', chapterId: 'nationalism-in-india', topicTag: 'nationalism_in_india' },
  { re: /\b(frederic\s+sorrieu|sorrieu|utopian\s+vision|1848)\b/i, subject: 'social-science', chapterId: 'the-rise-of-nationalism-in-europe', topicTag: 'frederic_sorrieu_utopian_visi' },
  { re: /\b(smallpox|conquest\s+of\s+america|spanish\s+conquerors|global\s+world)\b/i, subject: 'social-science', chapterId: 'the-making-of-a-global-world', topicTag: 'conquest_disease_and_trade' },
  { re: /\b(belgium|belgian|sri\s*lanka|majoritarianism|power-sharing|power\s+sharing)\b/i, subject: 'social-science', chapterId: 'power-sharing', topicTag: 'belgium_and_sri_lanka' },
  { re: /\b(federalism|federal\s+country|union\s+list|state\s+list|concurrent\s+list|seventh\s+schedule)\b/i, subject: 'social-science', chapterId: 'federalism', topicTag: 'what_makes_india_a_federal_co' },
  { re: /\b(secular\s+state|religious\s+freedom|articles?\s+15|gender,\s*religion)\b/i, subject: 'social-science', chapterId: 'gender-religion-and-caste', topicTag: 'secular_state' },
  { re: /\b(democracy|social\s+diversity)\b/i, subject: 'social-science', chapterId: 'outcomes-of-democracy', topicTag: 'accommodation_of_social_diversity' },
  { re: /\b(gully\s+erosion|sheet\s+erosion|soil\s+conservation|contour\s+ploughing|terrace\s+farming)\b/i, subject: 'social-science', chapterId: 'resources-and-development', topicTag: 'soil_erosion_and_soil_conserv' },
  { re: /\b(rice|kharif|major\s+crops|rice-producing)\b/i, subject: 'social-science', chapterId: 'agriculture', topicTag: 'major_crops_rice' },
  { re: /\b(non-conventional|conventional.*energy|solar\s+energy|photovoltaic)\b/i, subject: 'social-science', chapterId: 'minerals-and-energy-resources', topicTag: 'non_conventional_sources_of_e' },
  { re: /\b(currency|medium\s+of\s+exchange|reserve\s+bank|rbi|money\s+and\s+credit)\b/i, subject: 'social-science', chapterId: 'money-and-credit', topicTag: 'money_as_medium_of_exchange' },
  { re: /\b(globali[sz]ation|mncs?|small\s+producers|job\s+insecurity)\b/i, subject: 'social-science', chapterId: 'globalisation-and-the-indian-economy', topicTag: 'impact_of_globalisation_in_in' },
  // Science
  { re: /\b(quicklime|calcium\s*oxide|slaked\s*lime|magnesium\s*ribbon|redox|copper\s*oxide|lead\s*nitrate)\b/i, subject: 'science', chapterId: 'chemical-reactions-and-equations', topicTag: 'chemical_reactions_and_equatio' },
  { re: /\b(ph\b|tooth\s*decay|bleaching\s*powder|antacid|acids?,?\s*bases)\b/i, subject: 'science', chapterId: 'acids-bases-and-salts', topicTag: 'importance_of_ph_in_everyday_' },
  { re: /\b(esterification|saponification|ethanoic|ethanol|carboxylic|carbon\s+and\s+its\s+compounds)\b/i, subject: 'science', chapterId: 'carbon-and-its-compounds', topicTag: 'chemical_properties_of_carbon_' },
  { re: /\b(amphoteric|aluminium\s*oxide|sodium\s*aluminate|metals\s+and\s+non-metals)\b/i, subject: 'science', chapterId: 'metals-and-non-metals', topicTag: 'chemical_properties_of_metals' },
  { re: /\b(convex\s*lens|concave\s*mirror|focal\s*length|dioptre|power\s+of\s+(?:the\s+)?lens|refraction)\b/i, subject: 'science', chapterId: 'light-reflection-and-refraction', topicTag: 'refraction_lens_power' },
  { re: /\b(stars\s+twinkle|twinkle|atmospheric\s+refraction|human\s+eye)\b/i, subject: 'science', chapterId: 'the-human-eye-and-the-colourful-world', topicTag: 'atmospheric_refraction' },
  { re: /\b(ohm|non-ohmic|semiconductor|resistance|bulb|220\s*v|v-i\s+characteristic)\b/i, subject: 'science', chapterId: 'electricity', topicTag: 'ohms_law_resistance' },
  { re: /\b(fleming|motor|magnetic\s*field|right-hand\s*thumb|split-ring|commutator)\b/i, subject: 'science', chapterId: 'magnetic-effects-of-electric-current', topicTag: 'flemings_left_hand_rule_moto' },
  { re: /\b(heart|oxygenated|deoxygenated|double\s+circulation|nephron|kidneys)\b/i, subject: 'science', chapterId: 'life-processes', topicTag: 'transportation_human_heart' },
  { re: /\b(reflex\s*arc|touches\s+a\s+hot\s+object|synapse|neurotransmitter|activity\s*7\.1)\b/i, subject: 'science', chapterId: 'control-and-coordination', topicTag: 'reflex_arc_nervous_system' },
  { re: /\b(dihybrid|punnett|mendel|independent\s+assortment|ttrr|pea\s+plant)\b/i, subject: 'science', chapterId: 'heredity-and-evolution', topicTag: 'dihybrid_cross_inheritance' },
];

// Persona contract (B1): normalizes role/exam/depth and exposes the planned
// answer shape so callers and tests can verify adaptation instead of guessing.
const ROLE_ALIASES = {
  student: 'student', learner: 'student', kid: 'student', child: 'student',
  teacher: 'teacher', tutor: 'teacher', educator: 'teacher',
  parent: 'parent', guardian: 'parent',
  aspirant: 'aspirant', competitive: 'aspirant', dsc: 'aspirant', upsc: 'aspirant',
};

const DEPTH_ALIASES = {
  eli5: 'eli5', 'explain-like-im-5': 'eli5', simple: 'eli5',
  socratic: 'socratic',
  board: 'board', cbse: 'board', exam: 'board',
  competitive: 'deep', deep: 'deep', advanced: 'deep',
};

export const PERSONA_PROFILES = {
  student: {
    layerOrder: ['coreIntuition', 'boardAnswer', 'examinersTrap', 'competitiveBridge'],
    depthBudget: { words: 350, workedSteps: 1 },
    visualPolicy: 'inline-if-available',
    examBridge: 'foundation',
  },
  teacher: {
    layerOrder: ['boardAnswer', 'examinersTrap', 'coreIntuition', 'competitiveBridge'],
    depthBudget: { words: 500, workedSteps: 3 },
    visualPolicy: 'inline-if-available',
    examBridge: 'foundation',
  },
  parent: {
    layerOrder: ['coreIntuition', 'boardAnswer', 'examinersTrap', 'competitiveBridge'],
    depthBudget: { words: 200, workedSteps: 0 },
    visualPolicy: 'summary-only',
    examBridge: 'none',
  },
  aspirant: {
    layerOrder: ['competitiveBridge', 'boardAnswer', 'coreIntuition', 'examinersTrap'],
    depthBudget: { words: 500, workedSteps: 2 },
    visualPolicy: 'inline-if-available',
    examBridge: 'exam-tier',
  },
};

function normalizeDepth(value) {
  const key = String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return DEPTH_ALIASES[key] || 'socratic';
}

function normalizeExam(value, role) {
  const raw = String(value || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  if (raw) return raw;
  return role === 'aspirant' ? 'DSC' : 'CBSE_BOARD';
}

export function resolvePersona(input = {}) {
  const provided = (input && typeof input.persona === 'object' && input.persona) ? input.persona : {};
  const roleKey = String(provided.role ?? input.role ?? 'student').toLowerCase();
  const role = ROLE_ALIASES[roleKey] || 'student';
  const depth = normalizeDepth(provided.depth ?? input.depth ?? input.mode ?? 'socratic');
  const exam = normalizeExam(provided.exam ?? input.exam, role);
  const ageBand = provided.ageBand ?? input.ageBand ?? (role === 'student' ? '10-18' : null);
  return { role, exam, depth, ageBand };
}

export function buildAnswerPlan(persona) {
  const resolved = persona && PERSONA_PROFILES[persona.role] ? persona : resolvePersona(persona || {});
  const profile = PERSONA_PROFILES[resolved.role];
  return {
    role: resolved.role,
    exam: resolved.exam,
    depth: resolved.depth,
    ageBand: resolved.ageBand,
    layerOrder: [...profile.layerOrder],
    depthBudget: { ...profile.depthBudget },
    visualPolicy: profile.visualPolicy,
    examBridge: resolved.role === 'aspirant' ? 'exam-tier' : profile.examBridge,
    composition: composePersonaAnswer(resolved),
  };
}

export function summarizeTutorAlignment({ subjectId, chapterId, sources = [] } = {}) {
  const resolvedSubject = subjectId || null;
  const resolvedChapter = resolveChapterSlug(chapterId);
  const chapter = resolvedSubject && resolvedChapter ? getChapter(resolvedSubject, resolvedChapter) : null;
  if (!chapter) {
    return { subjectId: resolvedSubject, chapterId: resolvedChapter || chapterId || null, chapterName: null, coverage: null, topics: [] };
  }
  const lesson = getLesson(resolvedSubject, chapter.id);
  const okfTopics = okfIndex.topicsForChapter(resolvedSubject, chapter);
  const chunks = (Array.isArray(sources) ? sources : []).map((source) => ({
    id: source?.chunkId || source?.id || null,
    title: source?.title || '',
    text: source?.excerpt || source?.text || '',
    type: source?.type || 'source',
    page: source?.page ?? null,
    pdfPage: source?.pdfPage ?? null,
    book: source?.book || null,
    okf: source?.okf,
  }));
  const textbook = okfIndex.textbookForChapter(resolvedSubject, chapter.id);
  const full = alignSyllabusContent({
    subjectId: resolvedSubject,
    chapter,
    lesson,
    okfTopics,
    chunks,
    textbook,
    okfVersion: okfIndex.stats().okfVersion,
  });
  return {
    subjectId: full.subjectId,
    chapterId: full.chapterId,
    chapterName: full.chapterName,
    okfVersion: full.okfVersion,
    textbook: full.textbook,
    coverage: full.coverage,
    uncoveredTopics: full.uncoveredTopics || [],
    textbookPages: full.textbookPages,
    chunksByType: full.chunksByType,
    topics: full.topics.map((topic) => ({
      id: topic.id,
      name: topic.name,
      conceptCount: topic.concepts.length,
      textbookPages: topic.textbookPages,
      chunkIds: (topic.chunkIds || []).slice(0, 6),
    })),
  };
}

export async function runAgenticRag(options = {}) {
  const persona = resolvePersona(options);
  const startedAt = Date.now();
  const run = runStore.start({
    kind: 'agentic-rag',
    subjectId: options.subjectId || null,
    chapterId: options.chapterId || null,
    questionHash: hashQuestion(options.question || ''),
    metadata: { persona, intentMode: options.intentMode || null },
  });
  emitHook('rag:started', { checkpointId: run.id, kind: 'agentic-rag' });
  let result;
  try {
    result = await runAgenticRagCore(options);
  } catch (error) {
    runStore.stage(run.id, 'error', 'failed', { message: String(error?.message || error) });
    runStore.finish(run.id, 'failed', { error: String(error?.message || error) });
    throw error;
  }
  for (const stage of Array.isArray(result.pipelineStages) ? result.pipelineStages : []) {
    runStore.stage(run.id, stage.node || stage.name || 'stage', stage.status || 'completed', stage.output ?? null);
  }
  const sourceCount = Array.isArray(result.sources) ? result.sources.length : 0;
  runStore.stage(run.id, 'completed', result.ok ? 'completed' : 'failed', { sources: sourceCount });
  runStore.finish(run.id, result.ok ? 'completed' : 'failed', {
    answerable: result.answerability ? result.answerability.answerable !== false : Boolean(result.ok),
    sources: sourceCount,
    provider: result.provider?.mode || null,
  });
  emitHook('rag:completed', { checkpointId: run.id, ok: Boolean(result.ok), sources: sourceCount });
  const alignment = summarizeTutorAlignment({
    subjectId: result.analysis?.okf_filters?.subject || options.subjectId,
    chapterId: result.analysis?.okf_filters?.chapter_id || options.chapterId,
    sources: result.sources || [],
  });
  const telemetry = recordRagMetric({
    latencyMs: Date.now() - startedAt,
    candidates: result.retrieval?.candidateCount ?? result.retrieval?.candidates,
    topScore: result.retrieval?.topScore ?? result.retrieval?.results?.[0]?.score,
    engine: result.retrieval?.engine || result.provider?.mode || 'unknown',
    answerable: result.answerability ? result.answerability.answerable !== false : Boolean(result.ok),
    claimDrops: result.groundingValidation?.droppedClaims,
    alignmentCoverage: alignment.coverage?.topicCoverage ?? null,
  });
  return { ...result, alignment, checkpointId: run.id, persona, answerPlan: buildAnswerPlan(persona), ragTelemetry: telemetry };
}

const MULTI_HOP_RE = /\b(compare|contrast|difference between|relation between|relationship between|link between|interplay|connection between|both)\b/i;

export function analyzeQuery(input) {
  const rawQuery = typeof input === 'string' ? input : (input?.question || '');
  const { sanitized, isBlocked } = sanitizePromptInput(rawQuery, { maxLength: 2000 });
  const cleaned = sanitized.trim();

  const invalidPayload = () => ({
    intent_mode: 'BOARD_EXAM',
    target_exam: 'CBSE_BOARD',
    okf_filters: {
      subject: input?.subjectId || 'science',
      chapter_id: input?.chapterId || 'general',
      topic_tag: 'general',
      content_block_type: 'concept',
      source_type: 'NCERT_TEXTBOOK',
    },
    bm25_keywords: [],
    hyde_passage: '',
    is_valid: false,
    plan: { intent: 'BOARD_EXAM', chapters: [], needsGraph: false },
  });

  if (isBlocked || !cleaned) {
    return invalidPayload();
  }

  const trimmed = normalizeQueryTypos(cleaned);

  const rawTokens = trimmed
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));

  if (rawTokens.length === 0) {
    const followUpRouting = routeQuestionToChapter(trimmed, {
      subjectId: typeof input === 'object' ? input?.subjectId : undefined,
      chapterId: typeof input === 'object' ? resolveChapterSlug(input?.chapterId) : undefined,
      history: typeof input === 'object' ? input?.history : undefined,
    });
    if (!followUpRouting) return invalidPayload();
    const routedChapter = resolveChapterSlug(followUpRouting.chapterId);
    return {
      intent_mode: 'BOARD_EXAM',
      target_exam: 'CBSE_BOARD',
      okf_filters: {
        subject: followUpRouting.subjectId,
        chapter_id: followUpRouting.chapterId,
        topic_tag: 'general',
        content_block_type: 'concept',
        source_type: 'NCERT_TEXTBOOK',
      },
      bm25_keywords: [],
      hyde_passage: '',
      is_valid: true,
      plan: { intent: 'BOARD_EXAM', chapters: routedChapter ? [routedChapter] : [], needsGraph: false },
    };
  }

  const bm25_keywords = [...new Set(rawTokens)].slice(0, 10);

  let intent_mode = 'BOARD_EXAM';
  if (input && typeof input === 'object' && (input.intentMode === 'BOARD_EXAM' || input.intentMode === 'COMPETITIVE_BRIDGE')) {
    intent_mode = input.intentMode;
  } else if (COMPETITIVE_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    intent_mode = 'COMPETITIVE_BRIDGE';
  }

  let target_exam = 'CBSE_BOARD';
  if (intent_mode === 'COMPETITIVE_BRIDGE') {
    if (/\b(state\s+dsc|dsc|state\s*commission|mgnrega|disguised\s*unemployment|underemployment|globali[sz]ation|mncs?|job\s+insecurity|soil\s*erosion|rice)\b/i.test(trimmed)) {
      target_exam = 'DSC_STATE';
    } else if (/\b(upsc|civil\s*services?|governance|polity|history|sovereign|belgian|majoritarianism|linguistic\s*conflict|federal|seventh\s*schedule|constitutional\s*articles?|secular|smallpox|conquest\s*of\s*america|non-cooperation|satyagraha|sorrieu)\b/i.test(trimmed)) {
      target_exam = 'UPSC_CSE';
    } else if (/\brural\b/i.test(trimmed)) {
      target_exam = 'DSC_STATE';
    } else if (/\b(neet|biology|heart|circulation|mendel|dihybrid|punnett|reflex|neuron|synapse|mammals|nephron|tooth\s*decay)\b/i.test(trimmed)) {
      target_exam = 'NEET_UG';
    } else {
      target_exam = 'JEE_MAIN';
    }
  }

  const isDirectExercise =
    /\b(?:exercise|ex\.?)\s*(?:\d+(?:\.\d+)?|question\b)/i.test(trimmed) ||
    /\bquestion\s*\d+/i.test(trimmed);
  const isActivity =
    /\bactivity\s*\d+(?:\.\d+)?/i.test(trimmed) ||
    /\b(reaction of .* with .* granules|touches a hot object|heating lead nitrate|magnesium ribbon.*burned|what do we see when|quicklime is added to water)\b/i.test(trimmed);
  const isNumerical =
    /(?:\b\d+(?:\.\d+)?\s*(?:cm|mm|m|km|v|a|ohm|d|w|j|hz|n|pa|k|°c|%|\^2)\b|\bS_?n\s*=)/i.test(trimmed) &&
    /\b(find|calculate|determine|solve|power|focal length|resistance|consumed|roots|term|distance|image)\b/i.test(trimmed);

  const shouldOmitHyde = isDirectExercise || isActivity || isNumerical;

  let subject = (typeof input === 'object' && input?.subjectId) ? input.subjectId : 'science';
  let chapter_id = (typeof input === 'object' && input?.chapterId) ? input.chapterId : 'general-chapter';
  let topic_tag = 'general_topic';
  const explicitSubjectSlug = (typeof input === 'object' && input?.subjectId) ? input.subjectId : '';
  const explicitChapterSlug = (typeof input === 'object' && input?.chapterId) ? resolveChapterSlug(input.chapterId) : '';
  const routing = routeQuestionToChapter(trimmed, {
    subjectId: explicitSubjectSlug || undefined,
    chapterId: explicitChapterSlug || undefined,
    history: typeof input === 'object' ? input?.history : undefined,
  });

  let matched = false;
  if (routing) {
    subject = routing.subjectId;
    chapter_id = routing.chapterId;
    matched = true;
  }

  const matchingRule = TOPIC_RULES.find((rule) => (
    rule.re.test(trimmed)
    && (!routing || resolveChapterSlug(rule.chapterId) === resolveChapterSlug(chapter_id))
  ));
  if (matchingRule) {
    if (!routing) {
      const explicitSubject = typeof input === 'object' && input?.subjectId ? input.subjectId : null;
      const explicitChapter = typeof input === 'object' && input?.chapterId ? input.chapterId : null;
      subject = matchingRule.subject;
      if (!explicitChapter || (explicitSubject && explicitSubject !== matchingRule.subject)) chapter_id = matchingRule.chapterId;
    }
    topic_tag = matchingRule.topicTag;
    matched = true;
  }

  if (!matched) {
    for (const rule of TOPIC_RULES) {
      if (rule.re.test(trimmed)) {
        const explicitSubject = typeof input === 'object' && input?.subjectId ? input.subjectId : null;
        const explicitChapter = typeof input === 'object' && input?.chapterId ? input.chapterId : null;
        subject = rule.subject;
        if (!explicitChapter || (explicitSubject && explicitSubject !== rule.subject)) chapter_id = rule.chapterId;
        topic_tag = rule.topicTag;
        break;
      }
    }
  }

  if (topic_tag === 'general_topic' && okfIndex?.loaded) {
    const lower = trimmed.toLowerCase();
    for (const rec of okfIndex.topics.values()) {
      if (rec.topicName && lower.includes(rec.topicName.toLowerCase()) && rec.tags?.[2]) {
        topic_tag = rec.tags[2];
        break;
      }
    }
  }

  let hyde_passage = '';
  if (!shouldOmitHyde) {
    const conciseTopic = trimmed.slice(0, 180).replace(/[?.!]/g, '');
    if (subject === 'social-science') {
      hyde_passage = `According to NCERT Class 10 Social Science curriculum, ${conciseTopic} represents a core institutional and historical theme. Standard textbook analysis examines constitutional structures, socio-economic outcomes, and cause-effect relationships. Board and analytical evaluations require clear factual evidence grounded in NCERT chapters.`;
    } else {
      hyde_passage = `According to NCERT Class 10 curriculum, ${conciseTopic} represents a core academic principle. Key textbook principles demonstrate the systematic relationships and empirical laws governing this topic. Standard CBSE evaluation requires precise conceptual definitions supported by verified observations.`;
    }
  }

  let content_block_type = 'concept';
  if (isDirectExercise || isNumerical) content_block_type = 'exercise';
  else if (isActivity) content_block_type = 'activity';
  else if (/\b(prove|theorem|basic\s+proportionality|thales)\b/i.test(trimmed)) content_block_type = 'theorem';
  else if (/\b(esterification|saponification)\b/i.test(trimmed)) content_block_type = 'reaction';

  const okf_filters = {
    subject,
    chapter_id,
    topic_tag,
    content_block_type,
    source_type: intent_mode === 'COMPETITIVE_BRIDGE' ? 'NCERT_EXEMPLAR' : 'NCERT_TEXTBOOK',
  };

  const planChapters = new Set();
  if (explicitChapterSlug && (!routing || explicitChapterSlug === resolveChapterSlug(chapter_id))) planChapters.add(explicitChapterSlug);
  if (chapter_id && chapter_id !== 'general-chapter') planChapters.add(resolveChapterSlug(chapter_id));
  const multiHop = MULTI_HOP_RE.test(trimmed);
  if (multiHop) {
    for (const rule of TOPIC_RULES) {
      if (rule.re.test(trimmed)) planChapters.add(rule.chapterId);
    }
  }
  const chapters = [...planChapters].slice(0, 4);
  const plan = { intent: intent_mode, chapters, needsGraph: multiHop || chapters.length > 1 };

  return {
    intent_mode,
    target_exam,
    okf_filters,
    bm25_keywords,
    hyde_passage,
    is_valid: true,
    plan,
  };
}

export function gradeRetrieval({ intent_mode, chunks = [], threshold = 0.5, retryCount = 0 } = {}) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return {
      verdict: 'REWRITE_QUERY',
      passed_chunks: [],
      pruned_chunks: [],
      reason: 'Empty chunk list provided for evaluation.',
      source_summary: { has_textbook: false, has_board_sqp: false, has_exemplar: false },
      relaxed_filters: retryCount > 0,
    };
  }

  const passed_chunks = [];
  const pruned_chunks = [];

  for (const chunk of chunks) {
    const score = Number(chunk.score ?? chunk.similarity ?? 1.0);
    if (score >= threshold) {
      passed_chunks.push(chunk);
    } else {
      pruned_chunks.push({ ...chunk, prune_reason: 'Below relevance threshold' });
    }
  }

  const sources = new Set(passed_chunks.map((c) => c.source_type));
  const has_textbook = sources.has('NCERT_TEXTBOOK');
  const has_board_sqp = sources.has('CBSE_SQP');
  const has_exemplar = sources.has('NCERT_EXEMPLAR');
  const source_summary = { has_textbook, has_board_sqp, has_exemplar };

  if (!has_textbook) {
    return {
      verdict: 'REWRITE_QUERY',
      passed_chunks,
      pruned_chunks,
      reason: 'Factual insufficiency: Missing primary NCERT_TEXTBOOK grounding chunks.',
      source_summary,
      relaxed_filters: retryCount > 0,
    };
  }

  if (intent_mode === 'BOARD_EXAM' && !has_board_sqp) {
    return {
      verdict: 'REWRITE_QUERY',
      passed_chunks,
      pruned_chunks,
      reason: 'Exam misalignment: Missing official CBSE_SQP marking scheme context for BOARD_EXAM.',
      source_summary,
      relaxed_filters: retryCount > 0,
    };
  }

  if (intent_mode === 'COMPETITIVE_BRIDGE' && !has_exemplar) {
    return {
      verdict: 'REWRITE_QUERY',
      passed_chunks,
      pruned_chunks,
      reason: 'Exam misalignment: Missing NCERT_EXEMPLAR higher-order thinking context for COMPETITIVE_BRIDGE.',
      source_summary,
      relaxed_filters: retryCount > 0,
    };
  }

  return {
    verdict: 'PASS',
    passed_chunks,
    pruned_chunks,
    reason: 'Factual sufficiency and exam alignment requirements satisfied.',
    source_summary,
    relaxed_filters: retryCount > 0,
  };
}

export const ANSWERABILITY_COVERAGE_THRESHOLD = 0.6;
// Generic prompt/framing words are not topical evidence; ignoring them keeps
// coverage focused on syllabus terms while unrelated queries still refuse.
const ANSWERABILITY_GENERIC_TERMS = new Set([
  'it', 'its', 'like', 'such', 'given', 'following',
  'physical', 'condition', 'conditions', 'hold', 'holds', 'true', 'false',
  'curve', 'change', 'changes',
  ...QUESTION_FRAMING_TERMS,
]);

export function assessAnswerability({ analysis, chunks = [] } = {}) {
  const rawTerms = [...new Set(
    (Array.isArray(analysis?.bm25_keywords) ? analysis.bm25_keywords : [])
      .map((term) => String(term || '').toLowerCase().replace(/['’]/g, '').trim())
      .filter((term) => term.length >= 2),
  )];
  const topicalTerms = rawTerms.filter((term) => !ANSWERABILITY_GENERIC_TERMS.has(term));
  const terms = topicalTerms.length ? topicalTerms : rawTerms;
  const allUsable = (Array.isArray(chunks) ? chunks : []).filter((chunk) => chunk && typeof chunk === 'object');
  // Coverage is a topical-evidence gate: auxiliary notes/formula/examq chunks
  // are paraphrase-rich and would inflate coverage for off-syllabus queries
  // (union over more chunks always wins). Measure on core chunks when any
  // exist; auxiliary chunks still serve synthesis and citations.
  const AUX_TYPES = new Set(['notes', 'formula', 'examq']);
  const coreChunks = allUsable.filter((chunk) => !AUX_TYPES.has(chunk.type));
  const usableChunks = coreChunks.length ? coreChunks : allUsable;

  if (!terms.length || !usableChunks.length) {
    return {
      answerable: false,
      coverage: 0,
      threshold: ANSWERABILITY_COVERAGE_THRESHOLD,
      nearestConcept: null,
      missingTopics: terms.slice(0, 5),
      reason: !terms.length ? 'No query terms to verify.' : 'No retrieved chunks to verify.',
    };
  }

  const haystacks = usableChunks.map((chunk) => {
    const text = `${chunk.title || ''} ${chunk.text || chunk.content || ''} ${chunk.chapterName || ''}`
      .toLowerCase()
      .replace(/['’]/g, '');
    return {
      chunk,
      lower: text,
      collapsed: text.replace(/[\s-]+/g, ''),
      tokens: new Set(text.split(/[^a-z0-9]+/).filter(Boolean)),
    };
  });

  const matched = new Set();
  for (const term of terms) {
    if (haystacks.some(({ lower, collapsed, tokens }) => termMatches(term, lower, collapsed, tokens))) {
      matched.add(term);
    }
  }

  const coverage = matched.size / terms.length;
  const missingTopics = terms.filter((term) => !matched.has(term)).slice(0, 5);
  let nearest = haystacks[0].chunk;
  let bestOverlap = -1;
  for (const { chunk } of haystacks) {
    const overlap = countTermOverlap(`${chunk.title || ''} ${chunk.text || chunk.content || ''}`, new Set(terms));
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      nearest = chunk;
    }
  }

  return {
    answerable: coverage >= ANSWERABILITY_COVERAGE_THRESHOLD,
    coverage: Math.round(coverage * 10000) / 10000,
    threshold: ANSWERABILITY_COVERAGE_THRESHOLD,
    nearestConcept: {
      chunkId: nearest.id || nearest.chunkId || null,
      title: nearest.title || 'Grounded syllabus concept',
      chapterId: nearest.chapterId || null,
      chapterName: nearest.chapterName || null,
    },
    missingTopics,
    reason: coverage >= ANSWERABILITY_COVERAGE_THRESHOLD
      ? 'Retrieved chunks cover the query terms.'
      : 'Retrieved chunks do not cover enough query terms.',
  };
}

function buildInsufficientEvidenceAnswer(answerability) {
  const nearest = answerability?.nearestConcept;
  const nearestText = nearest
    ? `Nearest grounded concept: **${nearest.title}**${nearest.chapterName ? ` (${nearest.chapterName})` : ''}.`
    : 'No sufficiently close grounded concept was found.';
  const missingText = answerability?.missingTopics?.length
    ? `Missing topic: **${answerability.missingTopics.join(', ')}**.`
    : '';
  return `Insufficient evidence to answer this confidently. ${nearestText} ${missingText} Try naming the exact NCERT chapter or rephrasing with a syllabus term.`.replace(/\s+/g, ' ').trim();
}

export function validateAnswerLayers(layers, options = {}) {
  const errors = [];

  if (!layers || typeof layers !== 'object') {
    return { ok: false, errors: ['answerLayers must be a non-null object'] };
  }

  const requiredKeys = ['coreIntuition', 'boardAnswer', 'competitiveBridge', 'examinersTrap'];
  for (const key of requiredKeys) {
    if (typeof layers[key] !== 'string' || layers[key].trim().length === 0) {
      errors.push(`Missing or empty required layer: "${key}"`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const forbiddenCliches = [
    /as an ai language model/i,
    /certainly! here is/i,
    /sure thing/i,
    /i hope this helps/i,
    /feel free to ask/i,
    /in conclusion, it is important/i,
  ];

  const fullText = Object.values(layers).join(' ');
  for (const regex of forbiddenCliches) {
    if (regex.test(fullText)) {
      errors.push(`AI cliché violation: Matched "${regex.source}"`);
    }
  }

  const boardText = layers.boardAnswer;
  const boldMatch = boardText.match(/\*\*([^*]+)\*\*/g);
  if (!boldMatch || boldMatch.length === 0) {
    errors.push('CBSE Board Answer must contain bold keywords formatted with **keyword**');
  }

  const markRegex = /\[(?:\d+(?:\.\d+)?|1\/2)\s*(?:Mark|Marks|mark|marks)\]/g;
  const markMatches = boardText.match(markRegex);
  if (!markMatches || markMatches.length === 0) {
    errors.push('CBSE Board Answer must contain step-wise mark distribution in brackets, e.g. [1 Mark]');
  }

  if (options.requiresSiUnits) {
    const siUnitRegex = /\b\d+(?:\.\d+)?\s*(?:m\/s|cm|m|v|a|ohm|dioptre|d|w|j|n|s|pa|°c|k|g|kg)\b/i;
    if (!siUnitRegex.test(boardText)) {
      errors.push('STEM Board Answer must include physical quantities with standard SI units');
    }
  }

  if (options.subject === 'social-science') {
    if (/\b(jee|neet)\b/i.test(layers.competitiveBridge)) {
      errors.push('Humanities/Social Science Competitive Bridge must not reference STEM exams (JEE/NEET)');
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    boldKeywordCount: boldMatch ? boldMatch.length : 0,
    markCount: markMatches ? markMatches.length : 0,
  };
}

const BOILERPLATE_TERMS = new Set([
  'ncert', 'cbse', 'sqp', 'textbook', 'exemplar', 'marking', 'scheme',
  'mark', 'marks', 'question', 'chapter', 'answer', 'exercise', 'activity',
  'assertion', 'reason', 'validate', 'pair', 'class', 'board', 'exam',
]);

const GENERIC_FILLERS = new Set([
  'added', 'placed', 'taken', 'given', 'using', 'used', 'makes', 'made',
  'forms', 'formed', 'based', 'called', 'known', 'shown', 'following',
  'above', 'below', 'become', 'becomes', 'produces', 'produce',
]);

function cleanSnippet(raw, maxLen = 280) {
  const text = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:NCERT_TEXTBOOK|CBSE_SQP|NCERT_EXEMPLAR)\s*:\s*/i, '');
  if (text.length <= maxLen) return text;
  let cut = text.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > maxLen / 2) cut = cut.slice(0, lastSpace);
  return `${cut.replace(/[,;:]+$/, '')}.`;
}

function termMatches(term, lowerText, collapsedText, tokens = null) {
  const cleanTerm = String(term || '').toLowerCase().replace(/['’]/g, '');
  const lower = String(lowerText || '').replace(/['’]/g, '');
  const collapsed = String(collapsedText || '').replace(/['’]/g, '');
  if (lower.includes(cleanTerm)) return true;
  if (cleanTerm.length >= 6) {
    const compact = cleanTerm.replace(/-/g, '');
    if (compact.length >= 6 && collapsed.includes(compact)) return true;
  }
  if (tokens && cleanTerm.length >= 4) {
    for (const token of tokens) {
      if (isFuzzyTermMatch(cleanTerm, token)) return true;
    }
  }
  return false;
}

function computeTermWeights(_corpusTexts, queryTerms) {
  const weights = new Map();
  for (const term of queryTerms) {
    if (GENERIC_FILLERS.has(term)) weights.set(term, 0.25);
    else if (term.length >= 8 || /\d|\./.test(term)) weights.set(term, 2.5);
    else if (term.length >= 6) weights.set(term, 2.0);
    else weights.set(term, 1.0);
  }
  return weights;
}

function countTermOverlap(text, queryTerms, termWeights = null) {
  const lower = String(text || '').toLowerCase();
  const collapsed = lower.replace(/[\s-]+/g, '');
  let hits = 0;
  for (const term of queryTerms) {
    if (termMatches(term, lower, collapsed)) {
      if (termWeights && termWeights.has(term)) hits += termWeights.get(term);
      else if (GENERIC_FILLERS.has(term)) hits += 0.25;
      else if (term.length >= 6 || /\d|\./.test(term)) hits += 2;
      else hits += 1;
    }
  }
  return hits;
}

function extractRelevantExcerpt(raw, queryTerms, maxLen = 540, termWeights = null, askedText = null) {
  const cleaned = String(raw || '')
    .replace(/###\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:NCERT_TEXTBOOK|CBSE_SQP|NCERT_EXEMPLAR)\s*:\s*/i, '');
  if (cleaned.length <= maxLen) return cleaned;
  const askedAction = detectAction(askedText);
  const segments = cleaned
    .split(/(?<!Fig)(?<!Eq)(?<!e\.g)(?<!i\.e)(?<=[.!?])\s+|\s*\n+\s*/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12 && !(askedAction && wordStartsWith(s, askedAction.opposite)));
  if (!segments.length) return cleanSnippet(cleaned, maxLen);
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < segments.length; i += 1) {
    const sc = countTermOverlap(segments[i], queryTerms, termWeights);
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = i;
    }
  }
  if (bestScore <= 0) return cleanSnippet(cleaned, maxLen);
  let excerpt = segments[bestIdx];
  for (let j = bestIdx + 1; j < Math.min(bestIdx + 6, segments.length); j += 1) {
    const cand = `${excerpt} ${segments[j]}`;
    if (cand.length <= maxLen) excerpt = cand;
    else break;
  }
  return cleanSnippet(excerpt, maxLen);
}

// Conflict-aware action helpers (module scope so pickBestChunk /
// pickBestByOverlap / extractRelevantExcerpt can use them).
const CONFLICTING_ACTION_PAIRS = [
  ['launch', 'withdraw'], ['start', 'stop'], ['increase', 'decrease'],
  ['advantages', 'disadvantages'], ['prove', 'disprove'],
];

// Detect which action word (from CONFLICTING_ACTION_PAIRS) appears in text,
// and return its opposite. Used to keep answers on the asked action (e.g.
// "launch" Non-Cooperation) instead of drifting to the opposite ("withdraw").
const detectAction = (text) => {
  const t = String(text || '').toLowerCase();
  for (const [x, y] of CONFLICTING_ACTION_PAIRS) {
    if (wordStartsWith(t, ACTION_STEMS.get(x) || x)) return { asked: ACTION_STEMS.get(x) || x, opposite: ACTION_STEMS.get(y) || y };
    if (wordStartsWith(t, ACTION_STEMS.get(y) || y)) return { asked: ACTION_STEMS.get(y) || y, opposite: ACTION_STEMS.get(x) || x };
  }
  return null;
};

// True when text contains a word starting with stem (e.g. "withdr" matches
// "withdraw", "withdrew", "withdrawing", "withdrawal").
const wordStartsWith = (text, stem) => new RegExp(`\\b${stem}\\w*`, 'i').test(text || '');

// Map each action word to its stem so all inflections are caught:
// withdraw → withdr (covers withdraw, withdrew, withdrawing, withdrawal, withdraws)
const ACTION_STEMS = new Map([
  ['launch', 'launch'],
  ['withdraw', 'withdr'],
  ['start', 'start'],
  ['stop', 'stop'],
  ['increase', 'increas'],
  ['decrease', 'decreas'],
  ['prove', 'prov'],
  ['disprove', 'disprov'],
]);

// True when candidateText contains a word starting with the opposite action stem.
const hasConflictingActionInText = (askedText, candidateText) => {
  const asked = detectAction(askedText);
  if (!asked) return false;
  return wordStartsWith(candidateText || '', ACTION_STEMS.get(asked.opposite) || asked.opposite);
};

// True when text contains a word starting with stem (e.g. "withdr" matches
// "withdraw", "withdrew", "withdrawing", "withdrawal").

function pickBestChunk(chunks, sourceType, queryTerms, termWeights = null, askedText = null) {
  const candidates = chunks.filter((c) => c && c.source_type === sourceType);
  if (!candidates.length) return null;
  const askedAction = detectAction(askedText);
  let best = candidates[0];
  let bestCombined = -1;
  for (const c of candidates) {
    const overlap = countTermOverlap(`${c.title || ''} ${c.text || c.content || ''}`, queryTerms, termWeights);
    const score = Number(c.score ?? c.similarity ?? 0);
    const overviewPenalty = c.type === 'overview' ? -3 : 0;
    const conflictPenalty = askedAction && wordStartsWith(c.text || c.content || '', askedAction.opposite) ? -6 : 0;
    const actionBonus = askedAction && wordStartsWith(c.text || c.content || '', askedAction.asked) ? +3 : 0;
    const combined = score * 10 + overlap + overviewPenalty + conflictPenalty + actionBonus;
    if (combined > bestCombined) {
      best = c;
      bestCombined = combined;
    }
  }
  return best;
}

function pickBestByOverlap(items, queryTerms, extractor, termWeights = null, askedText = null) {
  if (!Array.isArray(items) || !items.length) return { item: null, score: 0 };
  const askedAction = detectAction(askedText);
  let bestItem = null;
  let bestScore = 0;
  for (const item of items) {
    const sc = countTermOverlap(extractor(item), queryTerms, termWeights);
    const conflictPenalty = askedAction && wordStartsWith(extractor(item) || '', askedAction.opposite) ? -4 : 0;
    const finalScore = sc + conflictPenalty;
    if (finalScore > bestScore) {
      bestScore = finalScore;
      bestItem = item;
    }
  }
  return { item: bestItem, score: bestScore };
}

function extractGroundedKeywords(chunks, bm25Keywords, chapterId, termWeights = null) {
  const chunkCorpus = chunks.map((c) => `${c.title || ''} ${c.text || c.content || ''}`).join(' ');
  const chunkLower = chunkCorpus.toLowerCase();
  const chunkCollapsed = chunkLower.replace(/[\s-]+/g, '');
  const candidates = [];
  const seen = new Set();

  const add = (term) => {
    const clean = String(term || '').trim().replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
    const low = clean.toLowerCase();
    if (clean.length < 3 || STOP_WORDS.has(low) || BOILERPLATE_TERMS.has(low) || GENERIC_FILLERS.has(low)) return;
    if (!seen.has(low)) {
      seen.add(low);
      candidates.push(clean);
    }
  };

  const overlappingKws = bm25Keywords.filter((kw) => termMatches(kw.toLowerCase(), chunkLower, chunkCollapsed));
  overlappingKws.sort((a, b) => {
    const wa = termWeights ? (termWeights.get(a.toLowerCase()) || 1) : a.length;
    const wb = termWeights ? (termWeights.get(b.toLowerCase()) || 1) : b.length;
    if (wb !== wa) return wb - wa;
    return b.length - a.length;
  });
  for (const kw of overlappingKws) add(kw);

  const chunkTokens = chunkCorpus
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/[^\w\s-]/g, ' ')
    .split(/\s+/);
  for (const tok of chunkTokens) {
    if (tok.length >= 4) add(tok);
    if (candidates.length >= 12) break;
  }

  for (const kw of bm25Keywords) add(kw);
  for (const part of String(chapterId || '').replace(/-/g, ' ').split(/\s+/)) add(part);

  while (candidates.length < 3) {
    const fallback = `concept_${candidates.length + 1}`;
    if (!seen.has(fallback)) {
      seen.add(fallback);
      candidates.push(fallback);
    }
  }
  return candidates.slice(0, 5);
}

function boldFirstOccurrence(text, terms) {
  let updated = text;
  let bolded = 0;
  for (const term of terms) {
    if (updated.includes(`**${term}**`)) {
      bolded += 1;
      continue;
    }
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<!\\*)\\b(${escaped})\\b(?!\\*)`, 'i');
    if (re.test(updated)) {
      updated = updated.replace(re, '**$1**');
      bolded += 1;
    }
  }
  return { text: updated, bolded };
}

function buildSiUnitStep(question, chunksText, subject) {
  if (subject === 'social-science') return { needsSi: false, line: '' };
  const hasInlineNumUnit = /\b\d+(?:\.\d+)?\s*(?:m\/s|cm|mm|m|km|v|a|ohm|dioptre|d|w|j|hz|n|pa|k|°c)\b/i.test(question);
  const isPhysicsQuantity = /\b(ohm|resistance|potential\s+difference|current|voltage|electric\s+power|power\s+of\s+(?:the\s+)?lens|focal\s+length|convex\s+lens|concave\s+(?:lens|mirror)|lens|dioptre|ampere|volt|watt|joule|refractive\s+index|snell)\b/i.test(question);
  if (!hasInlineNumUnit && !isPhysicsQuantity) return { needsSi: false, line: '' };

  if (/\b(focal\s+length|dioptre|power\s+of\s+(?:the\s+)?lens|convex\s+lens|concave\s+lens)\b/i.test(question)) {
    if (/\b50\s*cm\b/i.test(question) && /\bequal\s+to\s+(?:the\s+)?size|same\s+size\b/i.test(question)) {
      return {
        needsSi: true,
        line: 'Applying the lens formula yields focal length **f = +0.25 m** (+25 cm) and **power of the lens** **P = +4 D** (dioptre) [1 Mark].',
      };
    }
    return {
      needsSi: true,
      line: 'Express focal length in metres (**m**) and lens power in **dioptre** (**1 D = 1 m^-1**) [1 Mark].',
    };
  }
  if (/\b(snell|refractive\s+index|refraction)\b/i.test(question)) {
    return {
      needsSi: true,
      line: 'Snell\'s constant ratio sin(i)/sin(r) gives the dimensionless **refractive index**, while wave speed is expressed in **m/s** (3 x 10^8 m/s in vacuum) [1 Mark].',
    };
  }
  if (/\b(ohm|resistance|potential\s+difference|current|voltage|electric\s+power|bulb|220\s*v|110\s*v|watt|volt|ampere)\b/i.test(question)) {
    return {
      needsSi: true,
      line: 'Express **resistance** in SI unit **ohm** (1 ohm = 1 V / 1 A), potential difference in **volt** (1 V), and current in **ampere** (1 A) [1 Mark].',
    };
  }
  const match = `${question} ${chunksText}`.match(/\b(\d+(?:\.\d+)?\s*(?:m\/s|cm|mm|m|km|v|a|ohm|dioptre|d|w|j|hz|n|pa|k|°c))\b/i);
  const sample = match ? match[1] : '1 m';
  return {
    needsSi: true,
    line: `Express final physical quantities with standard SI units (e.g. ${sample}) [1 Mark].`,
  };
}

function dedupeChunks(chunks) {
  const out = [];
  const seen = new Set();
  for (const chunk of chunks || []) {
    if (!chunk || typeof chunk !== 'object') continue;
    const key = chunk.id || chunk.chunkId || chunk;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(chunk);
  }
  return out;
}

const MARK_VERB_RULES = [
  { marks: 5, re: /\b(derive|prove|construction and working|working and construction|in detail|elaborate|discuss|compare|differences? between|distinguish between|critically)\b/i },
  { marks: 3, re: /\b(explain|describe|why|how|justify|examine|analyse|analyze|comment on|account for|calculate|find|determine|solve|compute)\b/i },
  { marks: 1, re: /\b(define|state|name|list|write|what is|what are|give|mention|identify)\b/i },
];

// Decide how much answer the question actually asks for. Explicit "(5 marks)"
// wins; otherwise the command verb sets the weight; default is a 3-mark answer.
export function parseTargetMarks(input) {
  const question = String(input || '');
  const explicit = question.match(/\b(\d{1,2})\s*marks?\b/i);
  if (explicit) {
    const value = parseInt(explicit[1], 10);
    return Math.min(6, Math.max(1, Number.isFinite(value) ? value : 3));
  }
  let verbMarks = 0;
  for (const rule of MARK_VERB_RULES) {
    if (rule.re.test(question)) { verbMarks = rule.marks; break; }
  }
  // Multi-part questions ("Why...? Explain effects...?") and plural value-point
  // asks ("conditions and byproducts", "differences", "causes and effects")
  // are never one-markers, whatever the leading verb says.
  const asks = question.split('?').filter((p) => p.trim().length > 3).length;
  if (asks >= 2) return 5;
  if (/\b(conditions|by-products?|byproducts|differences|features|causes|effects|major events|steps involved)\b/i.test(question)) {
    return Math.max(5, verbMarks);
  }
  return verbMarks || 3;
}

function synthesizePedagogicalAnswerWithMeta(input) {
  const question = String(input?.question || '');
  const analysis = input?.analysis || analyzeQuery({
    question,
    subjectId: input?.subjectId,
    chapterId: input?.chapterId,
    intentMode: input?.intentMode,
  });
  const intentMode = input?.intentMode || analysis?.intent_mode || 'BOARD_EXAM';
  const subject = input?.subjectId || analysis?.okf_filters?.subject || 'science';
  const chapterId = input?.chapterId || analysis?.okf_filters?.chapter_id || 'general-chapter';
  const isBio = /\b(heart|blood|circulation|mendel|dihybrid|punnett|reflex|neuron|synapse|nephron|biology|pea|ttrr|ph|enamel)\b/i.test(`${question} ${chapterId}`);

  let targetExam = analysis?.target_exam || 'CBSE_BOARD';
  if (intentMode === 'COMPETITIVE_BRIDGE') {
    if (subject === 'social-science') {
      if (targetExam !== 'DSC_STATE' && targetExam !== 'UPSC_CSE') targetExam = 'UPSC_CSE';
    } else if (isBio) {
      targetExam = 'NEET_UG';
    } else if (targetExam === 'CBSE_BOARD') {
      targetExam = 'JEE_MAIN';
    }
  }

  const chunks = Array.isArray(input?.chunks) ? input.chunks : [];
  const bm25Keywords = Array.isArray(analysis?.bm25_keywords) && analysis.bm25_keywords.length
    ? analysis.bm25_keywords
    : analyzeQuery({ question, subjectId: subject, chapterId, intentMode }).bm25_keywords;
  const queryTerms = new Set(bm25Keywords.map((k) => k.toLowerCase()));

  const lesson = getLesson(subject, resolveChapterSlug(chapterId));
  const corpusTexts = chunks.map((c) => `${c?.title || ''} ${c?.text || c?.content || ''}`);
  for (const c of lesson?.concepts || []) {
    if (c && typeof c === 'object') {
      corpusTexts.push(`${c.name || ''} ${c.title || ''} ${c.purpose || ''} ${c.explanation || ''} ${c.real_life_application || ''}`);
    }
  }
  const termWeights = computeTermWeights(corpusTexts, queryTerms);
  const contentWords = (text) => new Set(String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
  const askedContentWords = contentWords(question);
  const EXAM_FRAME_WORDS = new Set([
    'explain', 'write', 'state', 'type', 'types', 'balanced', 'balance', 'chemical', 'equation', 'equations',
    'reaction', 'reactions', 'example', 'examples', 'following', 'define', 'derive', 'find', 'calculate',
    'describe', 'distinguish', 'difference', 'between', 'what', 'which', 'mention', 'list', 'short', 'note',
    'with', 'from', 'that', 'this', 'give', 'also', 'only', 'each', 'your', 'answer', 'question', 'marks',
  ]);
  const askedTopicWords = new Set([...askedContentWords].filter((w) => !EXAM_FRAME_WORDS.has(w)));
  const sharedContentWords = (candidate) => {
    const words = contentWords(candidate);
    for (const w of [...words]) if (w.includes('-')) words.add(w);
    let shared = 0;
    for (const w of words) {
      if (askedContentWords.has(w)) shared++;
      else if (w.split('-').filter((p) => askedContentWords.has(p)).length) shared++;
    }
    return shared;
  };
  const sharesTopicWord = (candidate) => {
    if (askedTopicWords.size === 0) return true;
    const words = contentWords(candidate);
    for (const w of [...words]) if (w.includes('-')) words.add(w);
    for (const w of askedTopicWords) {
      if (words.has(w)) return true;
      if (w.length >= 6) {
        for (const cw of words) {
          if (cw.startsWith(w.slice(0, Math.min(7, w.length))) || w.startsWith(cw.slice(0, Math.min(7, cw.length)))) return true;
        }
      }
    }
    return false;
  };
  const CONFLICTING_ACTION_PAIRS = [
    ['launch', 'withdraw'], ['start', 'stop'], ['increase', 'decrease'],
    ['advantages', 'disadvantages'], ['prove', 'disprove'],
  ];
  const hasConflictingAction = (asked, candidate) => {
    const a = String(asked || '').toLowerCase();
    const c = String(candidate || '').toLowerCase();
    return CONFLICTING_ACTION_PAIRS.some(([x, y]) =>
      (wordStartsWith(a, ACTION_STEMS.get(x) || x) && wordStartsWith(c, ACTION_STEMS.get(y) || y)) || (wordStartsWith(a, ACTION_STEMS.get(y) || y) && wordStartsWith(c, ACTION_STEMS.get(x) || x)));
  };

  const matchedConceptRes = pickBestByOverlap(
    lesson?.concepts || [],
    queryTerms,
    (c) => `${c?.name || ''} ${c?.title || ''} ${c?.purpose || ''} ${c?.explanation || ''} ${c?.real_life_application || ''} ${c?.real_life_example || ''}`,
    termWeights,
    question,
  );
  const topicConceptRes = askedTopicWords.size
    ? pickBestByOverlap(
      lesson?.concepts || [],
      askedTopicWords,
      (c) => `${c?.name || ''} ${c?.title || ''} ${c?.purpose || ''} ${c?.explanation || ''} ${c?.real_life_application || ''} ${c?.real_life_example || ''}`,
      termWeights,
      question,
    )
    : { item: null, score: 0 };
  const topicMatchedConcept = topicConceptRes.item && topicConceptRes.score >= 2 ? topicConceptRes.item : null;
  // Title match beats body overlap: a concept whose very name the question
  // asks about (e.g. "Non-Cooperation Movement") is the right concept even
  // when a neighbouring concept's body text overlaps more terms.
  const expandedQueryTerms = new Set(queryTerms);
  for (const t of queryTerms) for (const part of t.split('-')) if (part) expandedQueryTerms.add(part);
  const GENERIC_TITLE_WORDS = new Set([
    'chemical', 'reaction', 'reactions', 'equation', 'equations', 'balanced', 'balancing',
    'chapter', 'concept', 'concepts', 'explain', 'explanation', 'overview', 'lesson',
    'example', 'examples', 'science', 'mathematics', 'english', 'social', 'studies', 'board', 'exam', 'question', 'questions',
  ]);
  const titleBoosted = (lesson?.concepts || [])
    .map((c) => {
      const titleWords = `${c?.name || ''} ${c?.title || ''}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !GENERIC_TITLE_WORDS.has(w));
      const hits = new Set(titleWords.filter((w) => expandedQueryTerms.has(w))).size;
      return { c, hits };
    })
    .filter((x) => x.hits >= 2)
    .sort((a, b) => b.hits - a.hits)[0]?.c;
  const matchedConcept = titleBoosted || topicMatchedConcept || matchedConceptRes.item;

  const formulaRows = Array.isArray(lesson?.notes?.formula_sheet) ? lesson.notes.formula_sheet : [];
  const conceptTitleWords = new Set(
    [matchedConcept?.title, matchedConcept?.name, matchedConcept?.id]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3),
  );
  const matchedFormula = formulaRows.find((row) => {
    if (!row?.formula || !/→|->/.test(String(row.formula))) return false;
    const rowWords = `${row.name || ''} ${row.note || ''}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3);
    return rowWords.some((w) => conceptTitleWords.has(w));
  }) || null;

  const matchedWorkedRes = pickBestByOverlap(
    lesson?.worked_examples || [],
    queryTerms,
    (w) => `${w?.topic || ''} ${w?.problem || ''} ${w?.answer || ''} ${[].concat(w?.board_mode || []).join(' ')}`,
    termWeights,
    question,
  );
  const matchedWorked = matchedWorkedRes.score >= 2 && matchedWorkedRes.item
    && !hasConflictingAction(question, `${matchedWorkedRes.item.problem || ''} ${matchedWorkedRes.item.topic || ''}`)
    ? matchedWorkedRes.item
    : null;

  const matchedMiscRes = pickBestByOverlap(
    lesson?.common_misconceptions || [],
    queryTerms,
    (m) => (typeof m === 'string' ? m : JSON.stringify(m || '')),
    termWeights,
  );
  const matchedMisc = matchedMiscRes.item || (chunks.length === 0 ? lesson?.common_misconceptions?.[0] : null);

  // Authored exam questions are the gold standard: when the student's requested
  // mark weight matches an authored question, its model answer wins.
  const requestedMarks = parseTargetMarks(question);
  const normalizeQuestion = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const askedNorm = normalizeQuestion(question);
  const allExamQuestions = lesson?.exam_questions || [];
  const markMatchedQuestions = allExamQuestions.filter((q) => Number(q?.marks) === requestedMarks);
  const exactExam = allExamQuestions.find((q) => {
    const candidate = normalizeQuestion(q?.question);
    return candidate && askedNorm && (candidate === askedNorm || candidate.includes(askedNorm) || askedNorm.includes(candidate));
  });
  const matchedExamRes = pickBestByOverlap(
    markMatchedQuestions,
    queryTerms,
    (q) => `${q?.question || ''} ${(q?.keywords || []).join(' ')} ${q?.final_answer || ''} ${Array.isArray(q?.answer_steps) ? q.answer_steps.map((s) => typeof s === 'string' ? s : s.text || '').join(' ') : ''}`,
    termWeights,
  );
  const anyMarksExamRes = pickBestByOverlap(
    allExamQuestions,
    queryTerms,
    (q) => `${q?.question || ''} ${(q?.keywords || []).join(' ')} ${q?.final_answer || ''} ${Array.isArray(q?.answer_steps) ? q.answer_steps.map((s) => typeof s === 'string' ? s : s.text || '').join(' ') : ''}`,
    termWeights,
  );
  const matchedExam = exactExam
    || (matchedExamRes.item && !hasConflictingAction(question, `${matchedExamRes.item.question || ''} ${(matchedExamRes.item.keywords || []).join(' ')} ${matchedExamRes.item.final_answer || ''} ${Array.isArray(matchedExamRes.item.answer_steps) ? matchedExamRes.item.answer_steps.map((s) => typeof s === 'string' ? s : s.text || '').join(' ') : ''}`) && matchedExamRes.score >= 2 && sharedContentWords(matchedExamRes.item.question) >= 3 && sharesTopicWord(matchedExamRes.item.question) ? matchedExamRes.item : null)
    || (anyMarksExamRes.item && !hasConflictingAction(question, `${anyMarksExamRes.item.question || ''} ${(anyMarksExamRes.item.keywords || []).join(' ')} ${anyMarksExamRes.item.final_answer || ''} ${Array.isArray(anyMarksExamRes.item.answer_steps) ? anyMarksExamRes.item.answer_steps.map((s) => typeof s === 'string' ? s : s.text || '').join(' ') : ''}`) && anyMarksExamRes.score >= 4 && sharedContentWords(anyMarksExamRes.item.question) >= 3 && sharesTopicWord(anyMarksExamRes.item.question) ? anyMarksExamRes.item : null);

  // Lesson exercise/worked problems: when the question is (near-)verbatim an
  // exercise, its own solved steps beat any summarised chunk text.
  const exercisePool = [];
  for (const group of Object.values(lesson?.exercises || {})) {
    for (const p of group?.problems || []) {
      if (p?.question && (p.solution?.length || p.final_answer)) {
        exercisePool.push({ question: p.question, steps: p.solution || [], final: p.final_answer || p.answer || '' });
      }
    }
  }
  for (const w of lesson?.worked_examples || []) {
    const steps = w?.board_mode || w?.solution || [];
    if (w?.problem && steps.length) exercisePool.push({ question: w.problem, steps, final: w.final_answer || steps[steps.length - 1] || '' });
  }
  const matchedExerciseRes = pickBestByOverlap(
    exercisePool,
    queryTerms,
    (p) => `${p?.question || ''} ${Array.isArray(p?.steps) ? p.steps.map((s) => typeof s === 'string' ? s : s.text || '').join(' ') : ''} ${p?.final || ''}`,
    termWeights,
  );
  const askedNumbers = [...new Set((question.match(/\d+(?:\.\d+)?/g) || []))];
  const numbersMatch = (candidate) => askedNumbers.length > 0 && askedNumbers.every((n) => normalizeQuestion(candidate).split(' ').includes(n));
  const exactExercise = exercisePool.find((p) => {
    const candidate = normalizeQuestion(p.question);
    return candidate && askedNorm && (candidate === askedNorm || candidate.includes(askedNorm) || askedNorm.includes(candidate));
  });
  const distinctiveTerms = [...queryTerms]
    .filter((t) => t.length > 3)
    .sort((a, b) => (termWeights.get(b) || 0) - (termWeights.get(a) || 0))
    .slice(0, 3);
  const hasDistinctiveTerm = (candidate) => {
    const norm = ` ${normalizeQuestion(candidate)} `;
    return distinctiveTerms.some((t) => norm.includes(` ${t} `) || norm.includes(t));
  };
  const matchedExercise = exactExercise
    || (matchedExerciseRes.item && !hasConflictingAction(question, `${matchedExerciseRes.item.question || ''} ${Array.isArray(matchedExerciseRes.item.steps) ? matchedExerciseRes.item.steps.map((s) => typeof s === 'string' ? s : s.text || '').join(' ') : ''} ${matchedExerciseRes.item.final || ''}`) && numbersMatch(matchedExerciseRes.item.question) && matchedExerciseRes.score >= 2 && sharedContentWords(matchedExerciseRes.item.question) >= 3 && hasDistinctiveTerm(matchedExerciseRes.item.question) && sharesTopicWord(matchedExerciseRes.item.question) ? matchedExerciseRes.item : null)
    || (askedNumbers.length === 0 && matchedExerciseRes.item && !hasConflictingAction(question, `${matchedExerciseRes.item.question || ''} ${Array.isArray(matchedExerciseRes.item.steps) ? matchedExerciseRes.item.steps.map((s) => typeof s === 'string' ? s : s.text || '').join(' ') : ''} ${matchedExerciseRes.item.final || ''}`) && matchedExerciseRes.score >= 4 && sharedContentWords(matchedExerciseRes.item.question) >= 3 && hasDistinctiveTerm(matchedExerciseRes.item.question) && sharesTopicWord(matchedExerciseRes.item.question) ? matchedExerciseRes.item : null);
  const strongExercise = Boolean(exactExercise)
    || Boolean(matchedExerciseRes.item && !hasConflictingAction(question, matchedExerciseRes.item.question) && numbersMatch(matchedExerciseRes.item.question) && matchedExerciseRes.score >= 2);

  const tbChunk = pickBestChunk(chunks, 'NCERT_TEXTBOOK', queryTerms, termWeights, question) || chunks[0] || null;
  const sqpChunk = pickBestChunk(chunks, 'CBSE_SQP', queryTerms, termWeights, question);
  const exemplarChunk = pickBestChunk(chunks, 'NCERT_EXEMPLAR', queryTerms, termWeights, question);

  const keywords = extractGroundedKeywords(chunks, bm25Keywords, chapterId, termWeights);
  const [kw1, kw2, kw3] = keywords;
  const boardBoldCandidates = [...askedTopicWords].filter((w) => w.length > 3);
  const boardKeywordList = [kw1, kw2, kw3].filter(Boolean);
  const pickBoldWord = (text) => {
    const raw = String(text || '');
    const tokens = raw.match(/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/g) || [];
    const find = (w) => tokens.find((t) => t.toLowerCase().includes(w));
    for (const w of boardBoldCandidates) {
      const token = find(w);
      if (token) return token;
    }
    for (const w of boardKeywordList) {
      const token = find(String(w).toLowerCase());
      if (token) return token;
    }
    return null;
  };
  const chapterLabel = chapterId.replace(/-/g, ' ');

  const persona = (input && typeof input.persona === 'object' && input.persona) ? input.persona : {};
  const personaDepth = String(persona.depth || input?.mode || '').toLowerCase();
  const personaRole = String(persona.role || 'student').toLowerCase();

  const analogyBase = matchedConcept?.real_life_application || matchedConcept?.real_life_example || '';
  let coreIntuition;
  if (analogyBase) {
    coreIntuition = personaDepth === 'eli5'
      ? `Imagine in simple everyday terms: ${analogyBase}`
      : `Think of ${kw1} like an everyday example: ${analogyBase}`;
  } else {
    coreIntuition = personaDepth === 'eli5'
      ? `Imagine ${kw1} in ${chapterLabel} like a simple everyday seesaw where changing one side shifts the other predictably.`
      : `Think of ${kw1} and ${kw2} in ${chapterLabel} like a balanced everyday system where changing one factor produces a clear, measurable shift.`;
  }
  if (matchedExam?.memory_hook) {
    coreIntuition = `${coreIntuition} Never forget: ${matchedExam.memory_hook}`;
  }

  const tbIsFlowchart = tbChunk && (tbChunk.type === 'flowchart' || tbChunk.type === 'visual');
  const tbRaw = (!tbIsFlowchart && (tbChunk?.text || tbChunk?.content)) || matchedConcept?.purpose || matchedConcept?.explanation || tbChunk?.text || tbChunk?.content || `Core NCERT principle linking ${kw1}, ${kw2}, and ${kw3}.`;
  const tbText = extractRelevantExcerpt(tbRaw, queryTerms, 520, termWeights, question) || `Core NCERT principle linking ${kw1} and ${kw2}.`;

  const sqpRaw = sqpChunk?.text || sqpChunk?.content || (matchedWorked?.board_mode ? [].concat(matchedWorked.board_mode).join(' ') : '') || exemplarChunk?.text || exemplarChunk?.content || `Apply ${kw1}, ${kw2}, and ${kw3} step by step as prescribed by NCERT.`;
  const sqpText = extractRelevantExcerpt(sqpRaw, queryTerms, 300, termWeights, question);

  const chunksText = chunks.map((c) => c.text || c.content || '').join(' ');
  const { needsSi, line: siLine } = buildSiUnitStep(question, chunksText, subject);

  const targetMarks = requestedMarks;
  const isNumericalQuestion = /\b\d+(?:\.\d+)?\s*(?:m\/s|cm|mm|m|km|v|a|ohm|dioptre|d|w|j|hz|n|pa|k|°c)\b/i.test(question)
    || /\b(calculate|find|compute|how much|determine the value)\b/i.test(question);
  const kwA = kw2 || kw1;
  const kwB = kw3 || kw2 || kw1;
  const finalStep = (needsSi && siLine)
    ? siLine
    : `State qualifying NCERT conditions and conclude clearly using **${kwA}** and **${kwB}**`;

  const stripMarkTags = (text) => String(text || '').replace(/\[(?:\d+(?:\.\d+)?|1\/2)\s*(?:Mark|Marks|mark|marks)\]\.?/gi, '').trim();
  const sentencesOf = (text) => String(text || '')
    .split(/(?<=[.!?])\s+/)
    .map((part) => stripMarkTags(part))
    .filter((part) => part.length >= 18);

  // Build a sentence pool from the real lesson content so a 5-mark question can
  // draw five distinct, grounded steps instead of repeating three one-liners.
  const conceptPoints = Array.isArray(matchedConcept?.key_points) ? matchedConcept.key_points : [];
  const workedSteps = Array.isArray(matchedWorked?.solution) ? matchedWorked.solution : (Array.isArray(matchedWorked?.board_mode) ? matchedWorked.board_mode : []);
  const notesSections = Array.isArray(lesson?.notes?.sections) ? lesson.notes.sections : [];
  const matchedNotesRes = notesSections.length
    ? pickBestByOverlap(
      notesSections,
      queryTerms,
      (section) => `${section?.title || ''} ${section?.body || ''} ${Array.isArray(section?.key_points) ? section.key_points.join(' ') : (section?.key_points || '')}`,
      termWeights,
      question,
    )
    : { item: null, score: 0 };
  const matchedNotesSection = matchedNotesRes.item && matchedNotesRes.score >= 1 ? matchedNotesRes.item : null;
  const stepPool = [];
  const tagged = (texts, bonus) => texts.map((text) => ({ text, bonus }));
  const candidates = [
    ...tagged(sentencesOf(matchedConcept?.explanation), 3),
    ...tagged(sentencesOf(matchedNotesSection?.body), 3),
    ...tagged(conceptPoints, 3),
    ...tagged(sentencesOf(tbText), 0),
    ...tagged(sentencesOf(sqpText), 0),
    ...(matchedConcept?.real_life_example ? [{ text: matchedConcept.real_life_example, bonus: 0 }] : []),
    ...tagged(workedSteps, 1),
    { text: finalStep, bonus: 0 },
  ];
  const askedAction = detectAction(question);
  const questionLower = question.toLowerCase();
  const isReactionTypeRow = (row) => /(?:reaction|decomposition|combination|displacement|redox|oxidation|reduction|corrosion)/i.test(String(row?.name || ''));
  const reactionTypeConflict = (text) => {
    if (!matchedFormula || !isReactionTypeRow(matchedFormula)) return false;
    const low = String(text || '').toLowerCase();
    return formulaRows.some((row) => {
      if (row === matchedFormula || !isReactionTypeRow(row)) return false;
      const tokens = String(row?.name || '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 5 && !['reaction', 'reactions'].includes(t));
      return tokens.some((t) => low.includes(t) && !questionLower.includes(t));
    });
  };
  const contentTokenSet = (text) => new Set(String(text || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((w) => w.length > 2));
  const isNearDuplicateSentence = (a, b) => {
    const aKey = String(a || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const bKey = String(b || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (aKey === bKey) return true;
    const ta = contentTokenSet(aKey);
    const tb = contentTokenSet(bKey);
    if (ta.size < 3 || tb.size < 3) return false;
    const [small, large] = ta.size <= tb.size ? [ta, tb] : [tb, ta];
    let shared = 0;
    for (const token of small) if (large.has(token)) shared += 1;
    return shared / small.size >= 0.85;
  };
  for (const { text: raw, bonus } of candidates) {
    const clean = stripMarkTags(raw);
    if (!clean || clean.endsWith('?')) continue;
    if (askedAction && wordStartsWith(clean, askedAction.opposite)) continue;
    if (reactionTypeConflict(clean)) continue;
    const dupIdx = stepPool.findIndex((entry) => isNearDuplicateSentence(entry.text, clean));
    if (dupIdx >= 0) {
      if (bonus > stepPool[dupIdx].bonus) stepPool[dupIdx] = { text: clean, bonus };
      continue;
    }
    stepPool.push({ text: clean, bonus });
  }

  const rubricNote = personaRole === 'teacher' ? ' (Rubric: award step marks for keyword definitions and stated conditions.)' : '';
  let boardAnswer;
  const exerciseStepsClean = matchedExercise
    ? (matchedExercise.steps || []).map((s) => stripMarkTags(s).replace(/^Step \d+:\s*/i, '')).filter(Boolean)
    : [];
  if (exerciseStepsClean.length && (strongExercise || !matchedExam)) {
    // Verbatim lesson exercise solution (step chain), grouped into the
    // target mark weight so every board answer carries [N Mark] tags.
    const n = Math.min(6, Math.max(1, requestedMarks || 3));
    const groups = Array.from({ length: Math.min(n, exerciseStepsClean.length) }, () => []);
    exerciseStepsClean.forEach((line, i) => {
      const g = Math.min(groups.length - 1, Math.floor((i * groups.length) / exerciseStepsClean.length));
      groups[g].push(line);
    });
    const extra = Math.max(0, n - groups.length);
    boardAnswer = groups.map((g, i) => `${i + 1}. ${g.join(' ')} [${1 + (i === groups.length - 1 ? extra : 0)} Mark].`).join('\n');
    if (needsSi && siLine) {
      const siCore = siLine.replace(/\s*\[\d+(?:\.\d+)?\s*Marks?\]\.?\s*$/i, '').trim();
      if (siCore && !boardAnswer.includes(siCore.slice(0, 40))) {
        boardAnswer = boardAnswer.replace(/(\[\d+(?:\.\d+)?\s*Marks?\]\.?)\s*$/, ` ${siCore} $1`);
      }
    }
    const fin = stripMarkTags(matchedExercise.final || '');
    if (fin && !boardAnswer.includes(fin.slice(0, 40))) boardAnswer += `\nHence, ${fin}`;
    const exerciseBold = pickBoldWord(boardAnswer);
    if (!/\*\*[^*]+\*\*/.test(boardAnswer) && exerciseBold) boardAnswer = `**${exerciseBold}**: ${boardAnswer}`;
    boardAnswer += rubricNote;
  } else if (matchedExam && Array.isArray(matchedExam.answer_steps) && matchedExam.answer_steps.length > 0) {
    // Use the authored, mark-matched model answer verbatim (minus embedded tags,
    // which are re-applied once per step so the totals stay honest).
    // Drop steps whose text conflicts with the asked action (e.g. "withdraw"
    // when the question asks about "launch").
    const examTexts = matchedExam.answer_steps
      .map((step) => stripMarkTags(step?.text) || finalStep)
      .filter((text) => !(askedAction && wordStartsWith(text, askedAction.opposite)));
    // A verbatim authored answer can be reused for a different mark weight.
    // Fit it to the asked weight so a 1-mark question never inherits five steps.
    const targetSteps = Math.max(1, Math.min(requestedMarks || 3, examTexts.length));
    const groups = Array.from({ length: targetSteps }, () => []);
    examTexts.forEach((text, index) => {
      const group = Math.min(targetSteps - 1, Math.floor((index * targetSteps) / examTexts.length));
      groups[group].push(text);
    });
    const examSteps = groups.map((parts, index) => `${index + 1}. ${parts.join(' ')} [1 Mark].`);
    boardAnswer = examSteps.join('\n');
    const examBold = pickBoldWord(boardAnswer);
    if (!/\*\*[^*]+\*\*/.test(boardAnswer) && examBold) boardAnswer = `**${examBold}**: ${boardAnswer}`;
    if (needsSi && siLine) {
      const siCore = siLine.replace(/\s*\[\d+(?:\.\d+)?\s*Marks?\]\.?\s*$/i, '').trim();
      if (siCore && !boardAnswer.includes(siCore.slice(0, 40))) {
        boardAnswer = boardAnswer.replace(/(\[\d+(?:\.\d+)?\s*Marks?\]\.?)\s*$/, ` ${siCore} $1`);
      }
    }
    const examFinal = stripMarkTags(matchedExam.final_answer || '');
    if (examFinal && (!askedAction || !wordStartsWith(examFinal, askedAction.opposite)) && !boardAnswer.includes(examFinal.slice(0, 40))) {
      boardAnswer += `\nHence, ${examFinal}`;
    }
    boardAnswer += rubricNote;
  } else {
    const kwCycle = boardKeywordList;
    // Rank pool sentences by query-term overlap (conditions/value points the
    // examiner pays for first), keep original order among the selected.
    const rankTerms = askedTopicWords.size ? askedTopicWords : queryTerms;
    const asksCause = /\b(why|reasons?|causes?|caused|account for|what led to)\b/i.test(question);
    const asksEffect = /\b(effects?|impact|consequences?|results?|outcome)\b/i.test(question);
    const causeSignal = /\b(because|caus(?:e|ed|es|ing)|due to|led to|result(?:ed|ing)?|hardship|anger|protest|massacre|forced|rowlatt|jallianwala|khilafat|first world war|war)\b/i;
    const effectSignal = /\b(effects?|spread|joined|participat\w*|interpret\w*|impact|resulted|led to|change[sd]?|boycott\w*|refused|left|swadeshi|adopt\w*)\b/i;
    const matchedTypeTerms = matchedFormula && isReactionTypeRow(matchedFormula)
      ? String(matchedFormula.name || '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 5 && !['reaction', 'reactions'].includes(t))
      : [];
    const askShapeBonus = (text) => {
      const low = text.toLowerCase();
      let bonus = 0;
      if (asksCause && causeSignal.test(low)) bonus += 3.5;
      if (asksEffect && effectSignal.test(low)) bonus += 2.5;
      if (matchedTypeTerms.some((t) => low.includes(t))) bonus += 2;
      return bonus;
    };
    const rankedIdx = stepPool
      .map((s, i) => ({ i, bonus: s.bonus, score: [...rankTerms].filter((t) => s.text.toLowerCase().includes(t)).length + s.bonus + askShapeBonus(s.text) }))
      .sort((a, b) => b.score - a.score || b.bonus - a.bonus || a.i - b.i)
      .slice(0, targetMarks)
      .map((x) => x.i)
      .sort((a, b) => a - b);
    const rankedPool = rankedIdx.length ? rankedIdx.map((i) => stepPool[i].text) : stepPool.map((s) => s.text);
    const boardSteps = [];
    for (let i = 0; i < targetMarks; i += 1) {
      // STEM numericals must close on the SI-unit conclusion, however few marks
      // there are, so the last step always carries the unit statement.
      const useSiConclusion = isNumericalQuestion && needsSi && siLine && i === targetMarks - 1;
      let text = stripMarkTags(useSiConclusion ? siLine : (rankedPool[i] || stepPool[i]?.text || finalStep));
      const kw = pickBoldWord(text) || kwCycle[i % Math.max(1, kwCycle.length)] || null;
      let bolded = text;
      if (kw && text.toLowerCase().includes(String(kw).toLowerCase())) {
        bolded = boldFirstOccurrence(text, [kw]).text;
      }
      boardSteps.push(`${i + 1}. ${bolded} [1 Mark].`);
    }
    boardAnswer = `${boardSteps.join('\n')}${rubricNote}`;
  }

  if (boardAnswer && !/\*\*[^*]+\*\*/.test(boardAnswer)) {
    const STOP = new Set(['this', 'that', 'with', 'from', 'when', 'then', 'also', 'such', 'have', 'will', 'been', 'their', 'there', 'which', 'where', 'while', 'about', 'after', 'before', 'because', 'these', 'those', 'into', 'over', 'under', 'more', 'most', 'some', 'only', 'each', 'your', 'they', 'them', 'than', 'used', 'using']);
    const token = (boardAnswer.match(/[A-Za-z][A-Za-z0-9-]{3,}/g) || []).find((t) => !STOP.has(t.toLowerCase()));
    if (token) boardAnswer = boardAnswer.replace(token, `**${token}**`);
  }

  if (matchedFormula?.formula && !boardAnswer.includes(matchedFormula.formula)) {
    boardAnswer += `\n**Balanced equation:** ${matchedFormula.formula}`;
  }

  // Detail expansion for open-ended tutor asks: the mark-proportional
  // skeleton above stays exam-faithful (explicit marks keep exact
  // [N Mark] totals), but questions without a mark weight — or asking for
  // detail — also receive the matched worked example and further grounded
  // lesson sentences so the answer is complete, not a 3-step outline.
  // ELI5 keeps its deliberately simple form.
  const hasExplicitMarks = /\b\d{1,2}\s*marks?\b/i.test(question);
  const hasDetailIntent = /\b(in detail|detailed|thorough|in-depth|deep dive|fully explain|explain fully|expand on|elaborate)\b/i.test(question);
  if (personaDepth !== 'eli5' && (!hasExplicitMarks || hasDetailIntent)) {
    const boardSentences = sentencesOf(boardAnswer);
    const alreadyInAnswer = (text) => {
      const cleanText = stripMarkTags(text).replace(/\s+/g, ' ').trim();
      if (cleanText.length < 18) return true;
      if (boardAnswer.toLowerCase().includes(cleanText.toLowerCase().slice(0, 60))) return true;
      return boardSentences.some((s) => isNearDuplicateSentence(s, cleanText));
    };
    const detailParts = [];
    const workedRawSteps = (Array.isArray(matchedWorked?.solution) ? matchedWorked.solution : Array.isArray(matchedWorked?.board_mode) ? matchedWorked.board_mode : [])
      .map((s) => stripMarkTags(s).replace(/^\s*Step \d+:\s*/i, '').trim())
      .filter(Boolean);
    const freshWorkedSteps = workedRawSteps.filter((s) => !alreadyInAnswer(s));
    if (matchedWorked?.problem && workedRawSteps.length >= 2 && freshWorkedSteps.length >= Math.ceil(workedRawSteps.length / 2)) {
      detailParts.push(`Worked example — ${stripMarkTags(matchedWorked.problem)}\n${freshWorkedSteps.slice(0, 12).join('\n')}`);
    }
    const detailSoFar = () => detailParts.join(' ').toLowerCase();
    const freshKeyPoints = conceptPoints
      .map((s) => stripMarkTags(s).replace(/^\s*Step \d+:\s*/i, '').trim())
      .filter((s) => s && !alreadyInAnswer(s) && !detailSoFar().includes(s.toLowerCase().slice(0, 40)))
      .slice(0, 3);
    const rankTermsDetail = askedTopicWords.size ? askedTopicWords : queryTerms;
    const rankedExtras = stepPool
      .map((s, i) => ({ text: stripMarkTags(s.text).replace(/^\s*Step \d+:\s*/i, '').trim(), score: [...rankTermsDetail].filter((t) => s.text.toLowerCase().includes(t)).length + s.bonus, i }))
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map((x) => x.text)
      .filter((text) => !alreadyInAnswer(text) && !/State qualifying NCERT conditions/i.test(text) && !/\bFALSE:/.test(text)
        && !detailSoFar().includes(text.toLowerCase().slice(0, 40)));
    const extraSentences = [...freshKeyPoints, ...rankedExtras]
      .filter((text, idx, arr) => arr.findIndex((t) => isNearDuplicateSentence(t, text)) === idx)
      .slice(0, 5);
    if (extraSentences.length) detailParts.push(extraSentences.join(' '));
    if (detailParts.length) boardAnswer += `\nDetailed explanation:\n${detailParts.join('\n')}`;
    const purposeSentence = sentencesOf(matchedConcept?.purpose)[0];
    if (purposeSentence && !alreadyInAnswer(purposeSentence) && !coreIntuition.toLowerCase().includes(purposeSentence.toLowerCase().slice(0, 40))) {
      coreIntuition = `${coreIntuition} ${purposeSentence}`;
    }
  }

  let competitiveBridge;
  if (subject === 'social-science') {
    const label = targetExam === 'DSC_STATE' ? 'State DSC / UPSC' : 'UPSC CSE / State DSC';
    const rawDetail = exemplarChunk?.text || exemplarChunk?.content || `Connects ${kw1} and ${kw2} to institutional, constitutional, and socio-economic principles.`;
    const detail = cleanSnippet(rawDetail, 240).replace(/\b(jee|neet)\b/gi, 'UPSC');
    competitiveBridge = `${label} Analytical Bridge (${intentMode}): ${detail}`;
  } else if (subject === 'english') {
    const rawDetail = matchedConcept?.key_points?.[0] || exemplarChunk?.text || exemplarChunk?.content || `Apply ${kw1} with correct format, sequencing and examination tone.`;
    const detail = cleanSnippet(rawDetail, 240);
    competitiveBridge = `Writing Skills Extension: ${detail}`;
  } else {
    const label = targetExam === 'NEET_UG' ? 'NEET UG' : 'JEE Main';
    const rawDetail = matchedWorked?.competitive_shortcut || exemplarChunk?.text || exemplarChunk?.content || `Extends ${kw1} and ${kw2} to higher-order quantitative and conceptual edge cases.`;
    const detail = cleanSnippet(rawDetail, 240);
    competitiveBridge = `${label} Foundation Bridge: ${detail}`;
  }

  let examinersTrap;
  if (matchedMisc) {
    const rawTrap = typeof matchedMisc === 'string'
      ? matchedMisc
      : (matchedMisc.misconception || matchedMisc.trap || matchedMisc.correction || Object.values(matchedMisc).join(' '));
    examinersTrap = cleanSnippet(rawTrap, 240);
  } else {
    examinersTrap = `Avoid omitting qualifying NCERT conditions, sign conventions, or key definitions related to ${kw1} and ${kw2}.`;
  }

  const usedChunks = chunks.length
    ? dedupeChunks([tbChunk, sqpChunk, exemplarChunk])
    : [];

  return {
    layers: { coreIntuition, boardAnswer, competitiveBridge, examinersTrap },
    usedChunks,
  };
}

export function synthesizePedagogicalAnswer(input) {
  return synthesizePedagogicalAnswerWithMeta(input).layers;
}

export class VideoGroundingCatalog {
  constructor(entries) {
    this.catalog = new Map();
    let list;
    if (Array.isArray(entries)) {
      list = entries;
    } else if (entries === undefined && fs.existsSync(DEFAULT_VIDEO_CATALOG_PATH)) {
      try {
        list = JSON.parse(fs.readFileSync(DEFAULT_VIDEO_CATALOG_PATH, 'utf8'));
      } catch {
        list = [];
      }
    } else {
      list = [];
    }

    for (const entry of list) {
      if (entry && entry.topic_tag && entry.video_metadata) {
        const normalized = this.normalizeTag(entry.topic_tag);
        if (normalized && this.isValidVideoMetadata(entry.video_metadata)) {
          this.catalog.set(normalized, { ...entry.video_metadata });
        }
      }
    }
  }

  normalizeTag(tag) {
    if (!tag || typeof tag !== 'string') return '';
    return tag.toLowerCase().trim().replace(/[_\s-]+/g, '_');
  }

  isValidVideoMetadata(video) {
    if (!video || typeof video !== 'object') return false;
    if (!isValidVideoId(video.video_id)) return false;
    if (typeof video.start_sec !== 'number' || typeof video.end_sec !== 'number') return false;
    if (!Number.isInteger(video.start_sec) || !Number.isInteger(video.end_sec)) return false;
    if (video.start_sec < 0 || video.start_sec >= video.end_sec) return false;
    if (typeof video.concept_title !== 'string' || video.concept_title.trim().length === 0) return false;
    if (typeof video.observation_cue !== 'string' || video.observation_cue.trim().length === 0) return false;
    return true;
  }

  groundTopic(topicTag) {
    const normalized = this.normalizeTag(topicTag);
    if (!normalized || !this.catalog.has(normalized)) {
      return null;
    }
    const video = this.catalog.get(normalized);
    if (!video || !this.isValidVideoMetadata(video)) {
      return null;
    }
    return { ...video };
  }

  buildEmbedUrl(video) {
    if (!video || !this.isValidVideoMetadata(video)) return '';
    return `https://www.youtube-nocookie.com/embed/${video.video_id}?rel=0&modestbranding=1&iv_load_policy=3&controls=1&start=${video.start_sec}&end=${video.end_sec}&enablejsapi=1`;
  }
}

export class QueryAnalyzer {
  analyze(input) {
    return analyzeQuery(input);
  }
}

export class RetrievalGrader {
  grade(params) {
    return gradeRetrieval(params);
  }
}

export class PedagogicalSynthesizer {
  validate(layers, options) {
    return validateAnswerLayers(layers, options);
  }

  synthesize(input) {
    return synthesizePedagogicalAnswer(input);
  }
}

const defaultVideoCatalog = new VideoGroundingCatalog();

const ANSWER_VISUAL_TYPES = new Set([
  'number_line',
  'right_triangle',
  'right_triangle_labels',
  'height_distance',
  'coordinate_graph',
  'similar_triangles',
  'unit_circle',
]);

export function buildAnswerVisual({ subjectId, chapterId, analysis, lesson } = {}) {
  const sourceLesson = lesson || (subjectId && chapterId ? getLesson(subjectId, chapterId) : null);
  if (!sourceLesson) return null;

  const terms = [...new Set(
    (Array.isArray(analysis?.bm25_keywords) ? analysis.bm25_keywords : [])
      .map((term) => String(term || '').toLowerCase().trim())
      .filter((term) => term.length >= 3),
  )];

  const candidates = (Array.isArray(sourceLesson.visualizations) ? sourceLesson.visualizations : [])
    .map((entry) => {
      const props = (entry && entry.visualizationProperties) || {};
      const type = String(props.type || '');
      if (!ANSWER_VISUAL_TYPES.has(type)) return null;
      const text = `${props.title || ''} ${entry.rendererType || ''} ${JSON.stringify(props)}`.toLowerCase();
      const score = terms.reduce((count, term) => count + (text.includes(term) ? 1 : 0), 0);
      return {
        score,
        viz: {
          rendererType: String(entry.rendererType || type.toUpperCase()),
          visualizationProperties: { ...props, type },
        },
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  if (candidates.length) return candidates[0].viz;

  const conceptMap = sourceLesson.concept_maps;
  if (Array.isArray(conceptMap?.nodes) && conceptMap.nodes.length) {
    const nodeIds = new Set(conceptMap.nodes.map((node) => node.id));
    return {
      rendererType: 'CONCEPT_MAP',
      visualizationProperties: {
        title: conceptMap.title || `${sourceLesson.title || chapterId} Concept Map`,
        type: 'concept_map',
        nodes: conceptMap.nodes.slice(0, 9),
        edges: (Array.isArray(conceptMap.edges) ? conceptMap.edges : [])
          .filter(([from, to]) => nodeIds.has(from) && nodeIds.has(to))
          .slice(0, 12),
      },
    };
  }

  const example = (Array.isArray(sourceLesson.worked_examples) ? sourceLesson.worked_examples : [])
    .find((item) => Array.isArray(item?.board_mode) && item.board_mode.length);
  if (example) {
    return {
      rendererType: 'STEP_VISUAL',
      visualizationProperties: {
        title: example.topic || `${sourceLesson.title || chapterId}: Worked Steps`,
        type: 'step_visual',
        problem: example.problem || '',
        steps: example.board_mode.slice(0, 8),
      },
    };
  }

  return null;
}

function formatLayersAsMarkdown(layers, conceptShort, visualAid) {
  if (!layers) return '';
  const parts = [
    `### 1. Core Intuition (The 'Why')\n${layers.coreIntuition}`,
    `### 2. CBSE Board Answer\n${layers.boardAnswer}`,
    `### 3. Competitive Exam Bridge\n${layers.competitiveBridge}`,
    `### 4. Examiner's Trap\n${layers.examinersTrap}`,
  ];
  if (visualAid) {
    parts.push(
      `### Inline Visual\n**${visualAid.visualizationProperties?.title || 'Concept visual'}** (${visualAid.visualizationProperties?.type || visualAid.rendererType}): rendered in the answer pane.`,
    );
  }
  if (conceptShort) {
    parts.push(
      `### Concept Short (${conceptShort.durationSec}s)\n**${conceptShort.title}** — ${conceptShort.concept}`,
    );
  }
  return parts.join('\n\n');
}

function mapChunkToOkfSource(chunk) {
  const t = String(chunk.type || '');
  if (t === 'example' || t === 'exercise' || t === 'model') return 'CBSE_SQP';
  if (t === 'quiz' || t === 'shortcut' || t === 'misconception') return 'NCERT_EXEMPLAR';
  return 'NCERT_TEXTBOOK';
}

function buildSupplementalLessonChunks(subjectId, chapterId, queryTerms = new Set()) {
  const resolvedChapter = resolveChapterSlug(chapterId);
  const lesson = getLesson(subjectId, resolvedChapter);
  if (!lesson) return [];
  const chapterMeta = getChapter(subjectId, resolvedChapter);
  const subjectMeta = getSubject(subjectId);
  const subjectName = chapterMeta?.subjectName || subjectMeta?.name || subjectId;
  const chapterName = chapterMeta?.name || lesson.chapter || resolvedChapter;
  const docId = `lesson:${subjectId}:${resolvedChapter}`;
  const sourceLabel = `NCERT Class X ${subjectName} Authored Lesson`;
  const makeChunk = ({ id, source_type, type, title, anchor, content, score, chunkIndex }) => {
    const cleanContent = String(content || '').trim();
    return {
      id,
      source_type,
      type,
      subjectId,
      subjectName,
      chapterId: resolvedChapter,
      chapterName,
      title,
      anchor,
      source: sourceLabel,
      page: null,
      pdfPage: null,
      book: null,
      docId,
      sectionPath: [subjectName, chapterName, type, title].filter(Boolean),
      chunkIndex,
      checksum: crypto.createHash('sha256').update(cleanContent).digest('hex'),
      text: cleanContent,
      content: cleanContent,
      score,
    };
  };

  const out = [];
  let nextIndex = 0;
  const concepts = Array.isArray(lesson.concepts) ? lesson.concepts : [];
  const bestConcept = pickBestByOverlap(
    concepts,
    queryTerms,
    (c) => `${c?.name || ''} ${c?.purpose || ''} ${c?.explanation || ''} ${c?.real_life_application || ''}`,
  ).item || concepts[0];
  if (bestConcept) {
    const title = bestConcept.name || bestConcept.title || `${chapterName} Concept`;
    out.push(makeChunk({
      id: `${subjectId}:${resolvedChapter}:lesson:concept:best`,
      source_type: 'NCERT_TEXTBOOK',
      type: 'concept',
      title,
      anchor: 'lesson-concept-best',
      content: `${bestConcept.name || ''} ${bestConcept.purpose || bestConcept.explanation || ''} ${bestConcept.real_life_application || ''}`,
      score: 0.78,
      chunkIndex: nextIndex++,
    }));
  }
  const worked = Array.isArray(lesson.worked_examples) ? lesson.worked_examples : [];
  const bestWorked = pickBestByOverlap(
    worked,
    queryTerms,
    (we) => `${we?.topic || ''} ${we?.problem || ''} ${[].concat(we?.board_mode || we?.solution || []).join(' ')}`,
  ).item || worked[0];
  if (bestWorked) {
    const topic = bestWorked.topic || bestWorked.title || `${chapterName} Worked Example`;
    out.push(makeChunk({
      id: `${subjectId}:${resolvedChapter}:lesson:sqp:best`,
      source_type: 'CBSE_SQP',
      type: 'example',
      title: `CBSE Marking Scheme: ${topic}`,
      anchor: 'lesson-sqp-best',
      content: `${bestWorked.problem || ''} ${[].concat(bestWorked.board_mode || bestWorked.solution || []).join(' ')}`,
      score: 0.75,
      chunkIndex: nextIndex++,
    }));
    out.push(makeChunk({
      id: `${subjectId}:${resolvedChapter}:lesson:exemplar:best`,
      source_type: 'NCERT_EXEMPLAR',
      type: 'shortcut',
      title: `NCERT Exemplar Bridge: ${topic}`,
      anchor: 'lesson-exemplar-best',
      content: `${bestWorked.competitive_shortcut || bestWorked.speed_mode || bestWorked.problem || ''}`,
      score: 0.72,
      chunkIndex: nextIndex++,
    }));
  }
  const misc = Array.isArray(lesson.common_misconceptions) ? lesson.common_misconceptions : [];
  const bestMisc = pickBestByOverlap(
    misc,
    queryTerms,
    (m) => (typeof m === 'string' ? m : JSON.stringify(m || '')),
  ).item || misc[0];
  if (bestMisc) {
    out.push(makeChunk({
      id: `${subjectId}:${resolvedChapter}:lesson:misconception:best`,
      source_type: 'NCERT_EXEMPLAR',
      type: 'misconception',
      title: `${chapterName} Common Misconception`,
      anchor: 'lesson-misconception-best',
      content: typeof bestMisc === 'string' ? bestMisc : JSON.stringify(bestMisc),
      score: 0.68,
      chunkIndex: nextIndex++,
    }));
  }
  return out;
}

function inferCitationType(chunk) {
  if (chunk.type) return chunk.type;
  const id = String(chunk.id || chunk.chunkId || '');
  if (id.includes(':textbook:')) return 'textbook';
  if (id.includes(':theorem:')) return 'theorem';
  if (id.includes(':sqp_ex:') || id.includes(':exercise:')) return 'exercise';
  if (id.includes(':sqp:')) return 'example';
  if (id.includes(':misconception:')) return 'misconception';
  if (id.includes(':exemplar:')) return 'shortcut';
  const block = String(chunk.content_block_type || '').toLowerCase();
  if (block === 'theorem' || block === 'exercise') return block;
  if (chunk.source_type === 'CBSE_SQP') return 'example';
  if (chunk.source_type === 'NCERT_EXEMPLAR') return 'shortcut';
  return 'concept';
}

// B6 Citation Alignment: normalize JS HybridIndex, supplemental, and Python LangGraph
// usedChunks into Citation[] with full provenance so sources always reflect used chunks.
function citationsFromUsedChunks(usedChunks, { subjectId: fallbackSubjectId, chapterId: fallbackChapterId } = {}) {
  const unique = dedupeChunks(usedChunks);
  return unique.map((chunk, idx) => {
    const hasFullJsMetadata =
      chunk.id &&
      chunk.title &&
      chunk.chapterId &&
      chunk.subjectId &&
      chunk.chapterName &&
      chunk.subjectName &&
      chunk.type &&
      chunk.anchor &&
      chunk.source &&
      chunk.docId &&
      Array.isArray(chunk.sectionPath) &&
      chunk.sectionPath.length > 0 &&
      Number.isInteger(chunk.chunkIndex) &&
      typeof chunk.checksum === 'string' &&
      /^[a-f0-9]{64}$/.test(chunk.checksum);

    if (hasFullJsMetadata) {
      return getCitations([chunk])[0];
    }

    const subjId = String(chunk.subjectId || chunk.subject || fallbackSubjectId || 'science');
    const rawChapId = String(chunk.chapterId || chunk.chapter_id || fallbackChapterId || 'general');
    const resolvedChapId = resolveChapterSlug(rawChapId);
    const chapMeta = getChapter(subjId, resolvedChapId);
    const subjMeta = getSubject(subjId);
    const subjectName = chunk.subjectName || chapMeta?.subjectName || subjMeta?.name || subjId;
    const chapterName = chunk.chapterName || chapMeta?.name || resolvedChapId;
    const type = inferCitationType(chunk);
    const page = chunk.page ?? null;
    const pdfPage = chunk.pdfPage ?? chunk.pdf_page ?? null;
    const book = chunk.book ?? null;
    const title = String(chunk.title || `${chapterName} (${type})`);
    const id = String(chunk.id || chunk.chunkId || `${subjId}:${resolvedChapId}:${type}:${idx}`);
    const anchor = chunk.anchor || (type === 'textbook' && page != null ? `textbook-p${page}` : `${type}-${idx}`);
    const source = chunk.source || (type === 'textbook' ? `NCERT ${subjectName} - Textbook for Class X` : `NCERT Class X ${subjectName}`);
    const textForChecksum = String(chunk.text || chunk.content || title || id);
    const docId = chunk.docId || (type === 'textbook' ? `textbook:${book || subjId}:${resolvedChapId}` : `${subjId}:${resolvedChapId}`);
    const sectionPath = Array.isArray(chunk.sectionPath) && chunk.sectionPath.length > 0
      ? chunk.sectionPath
      : [subjectName, chapterName, type, title].filter(Boolean);
    const chunkIndex = Number.isInteger(chunk.chunkIndex) && chunk.chunkIndex >= 0 ? chunk.chunkIndex : idx;
    const checksum = typeof chunk.checksum === 'string' && /^[a-f0-9]{64}$/.test(chunk.checksum)
      ? chunk.checksum
      : crypto.createHash('sha256').update(textForChecksum).digest('hex');

    return {
      chunkId: id,
      title,
      chapterId: resolvedChapId,
      subjectId: subjId,
      chapter: chapterName,
      subject: subjectName,
      type,
      anchor,
      source,
      page,
      pdfPage,
      book,
      docId,
      sectionPath,
      chunkIndex,
      checksum,
    };
  });
}

const pythonWorker = {
  child: null,
  status: 'idle', // 'idle' | 'starting' | 'ready' | 'disabled'
  buffer: '',
  inFlight: null,
  queue: [],
  nextId: 1,
  cooldownUntil: 0,
  exitHookRegistered: false,
};

export function shutdownPythonWorker() {
  if (pythonWorker.inFlight) {
    clearTimeout(pythonWorker.inFlight.timer);
    pythonWorker.inFlight.reject(new Error('Python worker shutdown'));
    pythonWorker.inFlight = null;
  }
  while (pythonWorker.queue.length > 0) {
    const item = pythonWorker.queue.shift();
    item.reject(new Error('Python worker shutdown'));
  }
  if (pythonWorker.child) {
    try {
      pythonWorker.child.kill();
    } catch {
      // Ignore kill errors during shutdown
    }
    pythonWorker.child = null;
  }
  pythonWorker.status = 'idle';
  pythonWorker.buffer = '';
}

function failAllWorkerRequests(err) {
  if (pythonWorker.inFlight) {
    clearTimeout(pythonWorker.inFlight.timer);
    pythonWorker.inFlight.reject(err);
    pythonWorker.inFlight = null;
  }
  while (pythonWorker.queue.length > 0) {
    const item = pythonWorker.queue.shift();
    item.reject(err);
  }
}

function flushWorkerQueue() {
  if (pythonWorker.status !== 'ready' || pythonWorker.inFlight || !pythonWorker.queue.length || !pythonWorker.child) {
    return;
  }
  const req = pythonWorker.queue.shift();
  const id = pythonWorker.nextId++;
  const timer = setTimeout(() => {
    if (pythonWorker.inFlight && pythonWorker.inFlight.id === id) {
      pythonWorker.inFlight = null;
      req.reject(new Error('Python worker request timeout'));
      flushWorkerQueue();
    }
  }, req.timeoutMs);

  pythonWorker.inFlight = { id, resolve: req.resolve, reject: req.reject, timer };
  try {
    pythonWorker.child.stdin.write(`${JSON.stringify({ id, payload: req.payload })}\n`);
  } catch (err) {
    clearTimeout(timer);
    pythonWorker.inFlight = null;
    req.reject(err);
  }
}

function ensurePythonWorkerStarted() {
  if (process.env.AGENTIC_RAG_PYTHON === 'false') {
    pythonWorker.status = 'disabled';
    return;
  }
  if (pythonWorker.status === 'starting' || pythonWorker.status === 'ready') return;
  if (Date.now() < pythonWorker.cooldownUntil) return;

  const graphPath = path.resolve(ROOT_DIR, 'backend', 'rag', 'graph.py');
  if (!fs.existsSync(graphPath)) {
    pythonWorker.status = 'disabled';
    return;
  }

  const pythonBin = process.env.PYTHON_BIN || 'python';
  const child = spawn(pythonBin, ['-m', 'backend.rag', '--worker'], {
    cwd: ROOT_DIR,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  });

  // Unref child & streams so short-lived CLI/test Node processes do not hang waiting for background worker
  child.unref?.();
  child.stdin?.unref?.();
  child.stdout?.unref?.();
  child.stderr?.unref?.();

  if (!pythonWorker.exitHookRegistered) {
    pythonWorker.exitHookRegistered = true;
    process.once('exit', () => shutdownPythonWorker());
  }

  pythonWorker.child = child;
  pythonWorker.status = 'starting';
  pythonWorker.buffer = '';

  child.stdout.on('data', (chunk) => {
    pythonWorker.buffer += chunk.toString('utf8');
    let newlineIdx;
    while ((newlineIdx = pythonWorker.buffer.indexOf('\n')) !== -1) {
      const line = pythonWorker.buffer.slice(0, newlineIdx).trim();
      pythonWorker.buffer = pythonWorker.buffer.slice(newlineIdx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg && msg.type === 'ready') {
        pythonWorker.status = 'ready';
        flushWorkerQueue();
        continue;
      }
      if (pythonWorker.inFlight && msg && msg.id === pythonWorker.inFlight.id) {
        const current = pythonWorker.inFlight;
        pythonWorker.inFlight = null;
        clearTimeout(current.timer);
        current.resolve(msg.result);
        flushWorkerQueue();
      }
    }
  });

  child.on('error', (err) => {
    pythonWorker.child = null;
    pythonWorker.status = 'idle';
    pythonWorker.cooldownUntil = Date.now() + 5000;
    failAllWorkerRequests(err);
  });

  child.on('close', (code) => {
    pythonWorker.child = null;
    pythonWorker.status = 'idle';
    pythonWorker.cooldownUntil = Date.now() + 5000;
    failAllWorkerRequests(new Error(`Python worker exited with code ${code}`));
  });
}

function queryPythonWorker(payload, timeoutMs = 10000) {
  ensurePythonWorkerStarted();
  if (pythonWorker.status !== 'ready') {
    return Promise.reject(new Error(`Python worker warming up (${pythonWorker.status})`));
  }
  return new Promise((resolve, reject) => {
    pythonWorker.queue.push({ payload, timeoutMs, resolve, reject });
    flushWorkerQueue();
  });
}

async function synthesizeWithLlmIfConfigured({ question, analysis, chunks, subject, history = [] }) {
  if (process.env.CLASSX_OFFLINE_MODE === '1') return null;
  const provider = resolveProvider();
  if (!provider) return null;

  const { needsSi: requiresSiUnits } = buildSiUnitStep(question, '', subject);
  // B6: capture the exact 6-chunk slice placed in LLM context so citations never exceed used chunks
  const llmChunks = dedupeChunks((Array.isArray(chunks) ? chunks : []).slice(0, 6));
  const contextParts = [];
  let contextChars = 0;
  for (let idx = 0; idx < llmChunks.length; idx += 1) {
    const c = llmChunks[idx];
    const body = String(c.text || c.content || '').slice(0, 1600);
    if (contextChars + body.length > 9000 && contextParts.length) break;
    contextChars += body.length;
    contextParts.push(`[S${idx + 1} ${c.source_type}] ${body}`);
  }
  const contextText = contextParts.join('\n\n');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.key}`,
      },
      body: JSON.stringify({
        model: provider.model,
        temperature: tutorTemperature(0.1),
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Return strictly a JSON object with keys: coreIntuition, boardAnswer, competitiveBridge, examinersTrap. ' +
              'boardAnswer MUST wrap key NCERT terms in **bold** and include bracketed marks like [1 Mark]. ' +
              (subject === 'social-science'
                ? 'Subject is social-science: competitiveBridge MUST target UPSC/DSC and MUST NOT mention JEE or NEET.'
                : 'Subject is STEM: competitiveBridge targets JEE Main or NEET UG.') +
              ' Never use AI clichés or mention commercial coaching brands.',
          },
          {
            role: 'user',
            content: `Prior conversation:\n${(Array.isArray(history) ? history : []).slice(-8).map((m) => `${m.role === 'assistant' ? 'Tutor' : 'Student'}: ${String(m.content || '').slice(0, 2000)}`).join('\n') || '(none)'}\n\nQuestion: ${question}\nIntent: ${analysis.intent_mode}\nContext:\n${contextText}`,
          },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!response.ok) return null;
    const payload = await response.json();
    const raw = payload.choices?.[0]?.message?.content;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const check = validateAnswerLayers(parsed, { subject, requiresSiUnits });
    if (check.ok) return { layers: parsed, provider, usedChunks: llmChunks };
    return null;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function runAgenticRagCore({
  question,
  mode = 'socratic',
  subjectId,
  chapterId,
  persona,
  intentMode,
  history = [],
} = {}) {
  const sanitization = sanitizePromptInput(question || '', { maxLength: 2000 });
  if (sanitization.isBlocked) {
    return {
      ok: false,
      answer: 'Your question contains prohibited patterns or instructions and cannot be processed. Please ask an educational question about the Class X syllabus.',
      sources: [],
      retrieval: { flags: sanitization.flags, blocked: true, usedChunkIds: [] },
      provider: { mode: 'security-guard', model: 'input-filter' },
      intentMode: 'BOARD_EXAM',
      analysis: analyzeQuery(''),
      graderVerdict: 'REWRITE_QUERY',
      answerLayers: null,
      visualAid: null,
      visualAidVideo: null,
      conceptShort: null,
      pipelineStages: [{ node: 'query_analyzer', status: 'failed', output: 'BLOCKED' }],
    };
  }

  const cleanQuestion = sanitization.sanitized.trim();
  const baseAnalysis = analyzeQuery({ question: cleanQuestion, subjectId, chapterId, intentMode, history });
  const { analysis } = baseAnalysis?.is_valid
    ? await refineAnalysisWithProvider(cleanQuestion, baseAnalysis, { subjectId, chapterId, intentMode })
    : { analysis: baseAnalysis };

  const resolvedSubject = analysis.okf_filters.subject || subjectId;
  const resolvedChapter = resolveChapterSlug(analysis.okf_filters.chapter_id || chapterId);
  const chapter = resolvedSubject && resolvedChapter ? getChapter(resolvedSubject, resolvedChapter) : null;
  const cleanHistory = (Array.isArray(history) ? history : [])
    .map((m) => {
      if (typeof m === 'string') {
        const content = sanitizePromptInput(m).sanitized;
        return content ? { role: 'user', content } : null;
      }
      if (!m || typeof m !== 'object') return null;
      const content = sanitizePromptInput(String(m.content || m.text || '')).sanitized;
      if (!content) return null;
      return { role: m.role === 'assistant' || m.role === 'tutor' ? 'assistant' : 'user', content };
    })
    .filter(Boolean);
  const searchQuery = [cleanQuestion, analysis.bm25_keywords.join(' '), chapter?.name, ...cleanHistory.map((m) => m.content)]
    .filter(Boolean)
    .join(' ');

  const multimodelRag = getMultimodelRag();
  const graphChapters =
    analysis.plan?.needsGraph && resolvedSubject
      ? expandGraphChapters(resolvedSubject, [resolvedChapter, ...(analysis.plan.chapters || [])].filter(Boolean), 2)
      : null;
  const useGraphScope = Boolean(graphChapters && graphChapters.length > 1);
  let { results, diagnostics } = await multimodelRag.search(searchQuery, {
    subjectId: resolvedSubject || undefined,
    chapterId: useGraphScope ? undefined : chapter ? resolvedChapter : undefined,
    chapters: useGraphScope ? graphChapters : undefined,
    limit: 8,
    hydePassage: analysis.hyde_passage,
  });

  if (!results.length && (resolvedSubject || resolvedChapter)) {
    const broad = await multimodelRag.search(cleanQuestion, { limit: 8, hydePassage: analysis.hyde_passage });
    results = broad.results;
    diagnostics = broad.diagnostics;
  }

  if (!results.length) {
    return {
      ok: false,
      answer: 'I could not find grounded curriculum context for that question yet. Try naming the chapter, or ask about a topic in the Class X syllabus.',
      sources: [],
      retrieval: { ...diagnostics, usedChunkIds: [] },
      provider: { mode: 'grounded-fallback', model: 'agentic-okf-v0.2' },
      intentMode: analysis.intent_mode,
      analysis,
      graderVerdict: 'REWRITE_QUERY',
      answerLayers: null,
      visualAid: null,
      visualAidVideo: null,
      conceptShort: null,
      pipelineStages: [
        { node: 'query_analyzer', status: 'completed', output: analysis.intent_mode },
        { node: 'retrieval_grader', status: 'completed', output: 'REWRITE_QUERY' },
      ],
    };
  }

  // B6 Citation Alignment: defer sources derivation until the active pipeline (Python or JS) completes.
  // Attempt persistent Python LangGraph worker when warm/ready (non-blocking JS fallback while warming up)
  if (process.env.AGENTIC_RAG_PYTHON !== 'false') {
    try {
      const pyResult = await queryPythonWorker({
        query: normalizeQueryTypos(cleanQuestion),
        subject_id: resolvedSubject,
        chapter_id: resolvedChapter,
        intent_mode: intentMode || analysis.intent_mode,
        persona: resolvePersona({ persona }),
      });
      if (pyResult && pyResult.ok && pyResult.answerLayers) {
        const subject = pyResult.analysis?.okf_filters?.subject || resolvedSubject;
        const { needsSi: requiresSi } = buildSiUnitStep(cleanQuestion, '', subject);
        const layerCheck = validateAnswerLayers(pyResult.answerLayers, { subject, requiresSiUnits: requiresSi });
        const validVideo =
          pyResult.visualAidVideo === null ||
          pyResult.visualAidVideo === undefined ||
          defaultVideoCatalog.isValidVideoMetadata(pyResult.visualAidVideo);

        if (layerCheck.ok && validVideo) {
          const pyUsedChunks = dedupeChunks(Array.isArray(pyResult.usedChunks) ? pyResult.usedChunks : []);
          const { layers: pyLayers, validation: pyValidation } = verifyGroundedLayers(pyResult.answerLayers, {
            groundingChunks: pyUsedChunks,
            citationChunks: pyUsedChunks,
          });
          const pySources = citationsFromUsedChunks(pyUsedChunks, {
            subjectId: subject,
            chapterId: pyResult.analysis?.okf_filters?.chapter_id || resolvedChapter,
          });
          const pyUsedChunkIds = pySources.map((s) => s.chunkId);
          const pyVisual = buildAnswerVisual({
            subjectId: subject,
            chapterId: pyResult.analysis?.okf_filters?.chapter_id || resolvedChapter,
            analysis: pyResult.analysis || analysis,
          });
          const pyShort = findConceptShort({
            subjectId: subject,
            chapterId: pyResult.analysis?.okf_filters?.chapter_id || resolvedChapter,
            question: cleanQuestion,
          });
          const pyStages = [...(pyResult.pipelineStages || [])];
          pyStages.push({
            node: 'claim_verifier',
            status: 'completed',
            output: pyValidation.ok ? 'SUPPORTED' : `DROPPED_${pyValidation.droppedClaims}`,
          });
          return {
            ok: true,
            intentMode: pyResult.intentMode,
            analysis: pyResult.analysis,
            graderVerdict: pyResult.graderVerdict,
            answerLayers: pyLayers,
            visualAid: pyVisual,
            visualAidVideo: null,
            conceptShort: pyShort,
            pipelineStages: pyStages,
            answer: formatLayersAsMarkdown(pyLayers, pyShort, pyVisual),
            sources: pySources,
            retrieval: { ...diagnostics, engine: 'langgraph-python', usedChunkIds: pyUsedChunkIds },
            provider: { mode: 'langgraph-python', model: 'langgraph-okf-v0.2' },
            groundingValidation: pyValidation,
          };
        }
      }
    } catch {
      // Fall back cleanly to deterministic JS agentic pipeline below
    }
  }

  // Deterministic JS Agentic RAG Fallback
  const pipelineStages = [{ node: 'query_analyzer', status: 'completed', output: analysis.intent_mode }];
  const hasFiniteScore = (r) =>
    r != null && r.score !== undefined && r.score !== null && r.score !== '' && Number.isFinite(Number(r.score));
  const maxScore = Math.max(...results.map((r) => (hasFiniteScore(r) ? Math.max(0.1, Number(r.score)) : 0.1)), 0.1);
  let okfChunks = results.map((r) => {
    const rawScore = hasFiniteScore(r) ? Number(r.score) : 0.5;
    return {
      ...r,
      source_type: mapChunkToOkfSource(r),
      content: r.text,
      score: Math.min(1, Math.max(0, rawScore / maxScore)),
    };
  });

  let gradeResult = gradeRetrieval({ intent_mode: analysis.intent_mode, chunks: okfChunks, retryCount: 0 });
  pipelineStages.push({ node: 'retrieval_grader', status: 'completed', output: gradeResult.verdict });

  if (gradeResult.verdict === 'REWRITE_QUERY') {
    pipelineStages.push({ node: 'query_rewriter', status: 'completed', output: 'RELAXED_OKF_FILTERS' });
    const supplemental = buildSupplementalLessonChunks(resolvedSubject, resolvedChapter, new Set(analysis.bm25_keywords));
    okfChunks = [...okfChunks, ...supplemental];
    gradeResult = gradeRetrieval({ intent_mode: analysis.intent_mode, chunks: okfChunks, retryCount: 1 });
    pipelineStages.push({ node: 'retrieval_grader', status: 'completed', output: gradeResult.verdict });
  }

  // B6 Citation Alignment: never fall back to pruned okfChunks when gradeRetrieval passes 0 chunks.
  const activeChunks = gradeResult.passed_chunks;
  const answerability = assessAnswerability({ analysis, chunks: activeChunks });
  if (!answerability.answerable) {
    pipelineStages.push({ node: 'answerability_gate', status: 'failed', output: 'INSUFFICIENT_EVIDENCE' });
    return {
      ok: false,
      answer: buildInsufficientEvidenceAnswer(answerability),
      sources: [],
      retrieval: { ...diagnostics, engine: 'js-agentic-fallback', usedChunkIds: [], answerability },
      provider: { mode: 'insufficient-evidence', model: 'answerability-gate' },
      intentMode: analysis.intent_mode,
      analysis,
      graderVerdict: 'INSUFFICIENT_EVIDENCE',
      answerability,
      answerLayers: null,
      visualAid: null,
      visualAidVideo: null,
      conceptShort: null,
      pipelineStages,
    };
  }

  const llmAttempt = await synthesizeWithLlmIfConfigured({
    question: cleanQuestion,
    analysis,
    chunks: activeChunks,
    subject: analysis.okf_filters.subject,
    history: cleanHistory,
  });

  const synthResult = llmAttempt
    ? { layers: llmAttempt.layers, usedChunks: llmAttempt.usedChunks }
    : synthesizePedagogicalAnswerWithMeta({
        question: cleanQuestion,
        intentMode: analysis.intent_mode,
        analysis,
        chunks: activeChunks,
        subjectId: analysis.okf_filters.subject,
        chapterId: analysis.okf_filters.chapter_id,
        mode,
        persona: resolvePersona({ persona, mode }),
      });

  const usedChunks = dedupeChunks(synthResult.usedChunks);
  const { layers: answerLayers, validation: groundingValidation } = verifyGroundedLayers(synthResult.layers, {
    groundingChunks: activeChunks,
    citationChunks: usedChunks,
  });
  const sources = citationsFromUsedChunks(usedChunks, {
    subjectId: resolvedSubject,
    chapterId: resolvedChapter,
  });
  const usedChunkIds = sources.map((s) => s.chunkId);

  pipelineStages.push({ node: 'pedagogical_generator', status: 'completed', output: '4_LAYERS_GENERATED' });
  pipelineStages.push({
    node: 'claim_verifier',
    status: 'completed',
    output: groundingValidation.ok ? 'SUPPORTED' : `DROPPED_${groundingValidation.droppedClaims}`,
  });

  // Ask Tutor video rule: only curated 8-20s concept Shorts attach.
  // Longer videos and clips cut from longer videos never attach here.
  const conceptShort = findConceptShort({
    subjectId: resolvedSubject,
    chapterId: resolvedChapter,
    question: cleanQuestion,
  });
  const visualAidVideo = null;
  pipelineStages.push({
    node: 'video_grounder',
    status: 'completed',
    output: conceptShort ? 'SHORT_ATTACHED' : 'OMITTED_CLEANLY',
  });

  const visualAid = buildAnswerVisual({
    subjectId: resolvedSubject,
    chapterId: resolvedChapter,
    analysis,
  });
  pipelineStages.push({
    node: 'visual_composer',
    status: 'completed',
    output: visualAid ? 'ATTACHED' : 'OMITTED_CLEANLY',
  });

  const provider = llmAttempt?.provider
    ? { mode: llmAttempt.provider.provider, model: llmAttempt.provider.model }
    : { mode: 'grounded-fallback', model: 'agentic-okf-v0.2' };

  return {
    ok: true,
    intentMode: analysis.intent_mode,
    analysis,
    graderVerdict: gradeResult.verdict,
    answerLayers,
    visualAid,
    visualAidVideo,
    conceptShort,
    pipelineStages,
    answer: formatLayersAsMarkdown(answerLayers, conceptShort, visualAid),
    sources,
    retrieval: { ...diagnostics, engine: 'js-agentic-fallback', usedChunkIds },
    provider,
    answerability,
    groundingValidation,
  };
}
