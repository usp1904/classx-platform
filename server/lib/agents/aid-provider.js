// Optional OpenAI-compatible provider path for the Learning Aids expert tutor.
// One request, structured JSON out, deterministic fallback on any failure.

import { resolveProvider, tutorTemperature } from '../ai.js';
import { sanitizePromptInput } from '../security.js';
import { verifyGroundedText } from '../grounding-verifier.js';

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const answerText = (value) => String(value ?? '').replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const REQUEST_TIMEOUT_MS = 18000;
const FAILURE_THRESHOLD = 2;
const COOLDOWN_MS = 30000;

let failureCount = 0;
let circuitOpenUntil = 0;

export function resetAidProviderCircuit() {
  failureCount = 0;
  circuitOpenUntil = 0;
}

function fallbackProvider(extra = {}) {
  return { mode: 'grounded-fallback', model: 'curriculum-ranker', ...extra };
}

function errorText(error) {
  const message = clean(error?.message || 'provider request failed');
  const code = clean(error?.code || error?.cause?.code || '');
  if (code && !message.toLowerCase().includes(code.toLowerCase())) return `${message} (${code})`;
  return message;
}

function recordFailure() {
  failureCount += 1;
  if (failureCount >= FAILURE_THRESHOLD) circuitOpenUntil = Date.now() + COOLDOWN_MS;
}

function recordSuccess() {
  failureCount = 0;
  circuitOpenUntil = 0;
}

function signalText(value) {
  return clean(value).toLowerCase();
}

function personaHeadingGuidance(persona) {
  if (persona === 'teacher') {
    return 'Write for a teacher: Teaching objective; Board-ready explanation; Reasoning and marking points; Misconception clinic; Lesson flow; Classroom check.';
  }
  if (persona === 'parent') {
    return 'Write for a parent: What your child is learning; Why it matters; Simple example; How to help at home; What to ask; Watch for. Use plain language and no exam jargon without an explanation.';
  }
  return 'Write for a student: Big idea; Why it works; How to use it; Worked example; Common mistake; Exam framing; Check yourself. Be direct, warm and concrete.';
}

function depthGuidance(depth) {
  if (depth === 'eli5') return 'Use very simple words, short sentences and a concrete everyday comparison. Avoid unexplained jargon.';
  if (depth === 'competitive') return 'Add an efficient shortcut, cancellation or ratio insight useful for competitive exams, while keeping the board method correct.';
  if (depth === 'simple') return 'Slow down and explain each step in plain language before using technical terms.';
  if (depth === 'board') return 'Match the CBSE marking scheme: visible formula/definition, substitution or reasoning, and a clear final answer.';
  return 'Keep the depth standard Class X: precise, complete and exam-ready.';
}

export function buildAidProviderMessages({
  question,
  persona = 'student',
  baseAnswer = {},
  analysis = {},
  chapterName = '',
  evidence = [],
} = {}) {
  const safeQuestion = sanitizePromptInput(question || '').sanitized || clean(question);
  const focusLabel = clean(baseAnswer.focusConcept || analysis.focus?.focusName || chapterName || 'this topic');
  const formula = analysis.focus?.formula;
  const formulaParts = Array.isArray(analysis.focus?.formulaParts) ? analysis.focus.formulaParts : [];
  const worked = analysis.focus?.worked;
  const misconception = analysis.focus?.misconception;
  const system = [
    'You are ClassX Expert Tutor, an Indian CBSE Class X teacher with deep Indian pedagogy and board-exam experience.',
    'Teach for understanding: answer the exact question, explain why it works, show a usable method, include a specific worked example or everyday anchor, name a common mistake, and match the requested marks.',
    'Ground every curriculum claim in the provided authored facts and evidence passages. Never invent textbook page numbers, school names, board circulars, statistics, citations, or formulas. If evidence is thin, stay with the verified formula/concept and say what the notes support.',
    'Adapt the depth and structure for the persona: student, teacher, or parent. Keep the learner-facing answer polished; do not paste raw passages, source labels like [S1], or internal analysis into the answer.',
    personaHeadingGuidance(persona),
    depthGuidance(analysis.depth),
    'Keep the main answer strictly within the CBSE Class X syllabus for the named chapter; do not use higher-class methods there.',
    'The additionalNotes field must briefly state why the focus is required in the Class X syllabus, how it builds beyond-the-textbook thinking for students or teachers, and how it prepares a strong +1/+2 (intermediate) foundation. Mark the forward link as foundation only, not an extra Class X exam requirement.',
    'Return ONLY a JSON object with keys: answer, additionalNotes, simpleExplanation, stepByStep (array of strings), keyPoints (array of strings), example, whyItMatters, followUps (array of up to 3 strings). Put any Additional Notes section only in additionalNotes, not inside answer. No markdown fences around the JSON.',
  ].join(' ');

  const factLines = [
    `Chapter: ${clean(chapterName) || 'Class X chapter'}`,
    `Focus: ${focusLabel}`,
    `Intent: ${clean(analysis.intent || 'explain')}; depth: ${clean(analysis.depth || 'standard')}${analysis.marks ? `; requested marks: ${analysis.marks}` : ''}`,
    formula ? `Formula row: ${clean(formula.name)}: ${clean(formula.formula)}${formula.note ? ` | condition: ${clean(formula.note)}` : ''}` : '',
    formulaParts.length ? `Relevant formula parts: ${formulaParts.map(clean).join('; ')}` : '',
    worked ? `Matched worked example: ${clean(worked.problem)}${worked.finalAnswer ? ` | final answer: ${clean(worked.finalAnswer)}` : ''}` : '',
    misconception ? `Common misconception: ${clean(typeof misconception === 'string' ? misconception : misconception.misconception || misconception.statement || misconception.correction || '')}` : '',
  ].filter(Boolean);

  // Bound the prompt token budget: dedupe identical passages and cap each
  // passage plus the total evidence block (was 6 x 1800 = 10.8k chars max).
  const seenPassages = new Set();
  const passageLines = [];
  let evidenceChars = 0;
  for (const item of (Array.isArray(evidence) ? evidence : [])) {
    if (passageLines.length >= 6) break;
    const text = clean(item?.text);
    if (!text) continue;
    const clipped = text.slice(0, 1200);
    if (seenPassages.has(clipped)) continue;
    if (evidenceChars + clipped.length > 6000 && passageLines.length) break;
    seenPassages.add(clipped);
    evidenceChars += clipped.length;
    passageLines.push(`[S${passageLines.length + 1}] ${clean(item.title) || 'Source passage'} (${clean(item.type) || 'source'}${item.page != null ? `, page ${item.page}` : ''}): ${clipped}`);
  }

  const user = [
    `Student question: ${safeQuestion}`,
    `Persona: ${clean(persona) || 'student'}`,
    '',
    'Verified lesson facts:',
    ...factLines.map((line) => `- ${line}`),
    baseAnswer.formulaAnchor ? `- Formula anchor: ${clean(baseAnswer.formulaAnchor)}` : '',
    '',
    'Grounded evidence passages:',
    ...(passageLines.length ? passageLines : ['[S1] Authored lesson focus only; no retrieved passage was available.']),
    '',
    'Answer the persona-specific question directly using these facts. Keep the response specific to this focus, not the neighbouring chapter. If this is a follow-up, build on the earlier exchange.',
  ].filter((line) => line !== '' || true).join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function parseProviderJson(content) {
  const raw = String(content ?? '').trim();
  if (!raw) throw new Error('empty provider response');
  const unfenced = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(unfenced.slice(start, end + 1));
    throw new Error('provider returned invalid JSON');
  }
}

function stringList(value, fallback = []) {
  const source = Array.isArray(value) ? value : [];
  const list = source.map(clean).filter(Boolean);
  return list.length ? list : fallback;
}

function providerGroundingChunks({ evidence = [], baseAnswer = {} } = {}) {
  const chunks = (Array.isArray(evidence) ? evidence : [])
    .filter((item) => clean(item?.text))
    .map((item, index) => ({
      id: item.chunkId || `evidence-${index + 1}`,
      title: clean(item.title),
      text: clean(item.text),
    }));
  const baseText = [
    baseAnswer.answer,
    baseAnswer.additionalNotes,
    baseAnswer.simpleExplanation,
    ...(Array.isArray(baseAnswer.stepByStep) ? baseAnswer.stepByStep : []),
    ...(Array.isArray(baseAnswer.keyPoints) ? baseAnswer.keyPoints : []),
    baseAnswer.example,
    baseAnswer.whyItMatters,
  ].map(clean).filter(Boolean).join('\n');
  if (baseText) chunks.push({ id: 'deterministic-grounded-answer', title: 'Authored grounded answer', text: baseText });
  return chunks;
}

function aggregateProviderValidation(parts) {
  return {
    ok: parts.every((part) => part.droppedClaims === 0),
    checkedClaims: parts.reduce((sum, part) => sum + part.checkedClaims, 0),
    supportedClaims: parts.reduce((sum, part) => sum + part.supportedClaims, 0),
    droppedClaims: parts.reduce((sum, part) => sum + part.droppedClaims, 0),
    invalidCitations: [...new Set(parts.flatMap((part) => part.invalidCitations || []))],
    droppedByReason: parts.reduce((counts, part) => {
      for (const [reason, count] of Object.entries(part.droppedByReason || {})) {
        counts[reason] = (counts[reason] || 0) + count;
      }
      return counts;
    }, {}),
    fields: parts.map((part) => ({ field: part.field, droppedClaims: part.droppedClaims })),
  };
}

function verifyProviderParsed(parsed = {}, { evidence = [], baseAnswer = {} } = {}) {
  const groundingChunks = providerGroundingChunks({ evidence, baseAnswer });
  const parts = [];
  const field = (name, value, preserve = false) => {
    const input = preserve ? answerText(value) : clean(value);
    const result = verifyGroundedText(input, { groundingChunks, minMatchedTerms: 2 });
    parts.push({ field: name, ...result.validation });
    return result.text;
  };
  const listField = (name, value) => {
    const input = Array.isArray(value) ? value : [];
    return input
      .map((item, index) => field(`${name}[${index}]`, item))
      .filter(Boolean);
  };

  const answer = field('answer', parsed.answer, true);
  const additionalNotes = field('additionalNotes', parsed.additionalNotes, true);
  const simpleExplanation = field('simpleExplanation', parsed.simpleExplanation);
  const example = field('example', parsed.example);
  const whyItMatters = field('whyItMatters', parsed.whyItMatters);
  const stepByStep = listField('stepByStep', parsed.stepByStep);
  const keyPoints = listField('keyPoints', parsed.keyPoints);
  const validation = aggregateProviderValidation(parts);
  return {
    parsed: {
      ...parsed,
      answer,
      additionalNotes,
      simpleExplanation,
      example,
      whyItMatters,
      stepByStep,
      keyPoints,
    },
    validation,
  };
}

export async function askAidProvider({
  question,
  persona = 'student',
  baseAnswer = {},
  analysis = {},
  chapterName = '',
  evidence = [],
  trace = null,
} = {}) {
  const provider = resolveProvider();
  if (!provider) {
    return {
      ok: false,
      attempted: false,
      error: 'no provider configured',
      provider: fallbackProvider({ error: 'no provider configured' }),
      trace,
    };
  }
  if (circuitOpenUntil > Date.now()) {
    return {
      ok: false,
      attempted: false,
      error: 'provider circuit open after recent failures',
      provider: fallbackProvider({ error: 'provider circuit open after recent failures' }),
      trace,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const messages = buildAidProviderMessages({
      question,
      persona,
      baseAnswer,
      analysis,
      chapterName,
      evidence,
    });
    const response = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.key}`,
      },
      body: JSON.stringify({
        model: provider.model,
        temperature: tutorTemperature(0.1),
        messages,
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`provider ${response.status}`);
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = parseProviderJson(content);
    if (!clean(parsed?.answer)) throw new Error('provider response missing answer');
    const grounded = verifyProviderParsed(parsed, { evidence, baseAnswer });
    if (!clean(grounded.parsed.answer)) {
      throw new Error('provider answer failed grounding verification: no supported claims remained');
    }
    clearTimeout(timeout);
    recordSuccess();
    return {
      ok: true,
      attempted: true,
      parsed: grounded.parsed,
      validation: grounded.validation,
      provider: { mode: provider.provider, model: provider.model, validation: grounded.validation },
      trace,
    };
  } catch (error) {
    clearTimeout(timeout);
    recordFailure();
    const message = errorText(error);
    return {
      ok: false,
      attempted: true,
      error: message,
      provider: fallbackProvider({ error: message }),
      trace,
    };
  }
}

function stripAdditionalNotes(value) {
  return answerText(value).replace(/\n+##\s+Additional notes\b[\s\S]*$/i, '').trim();
}

function appendAdditionalNotes(value, notes) {
  const core = stripAdditionalNotes(value);
  const body = answerText(notes);
  if (!body) return core;
  return core ? `${core}\n\n## Additional notes\n\n${body}` : `## Additional notes\n\n${body}`;
}

export function mergeAidProviderAnswer(baseAnswer = {}, providerResult = {}) {
  const parsed = providerResult?.parsed || {};
  const coreAnswer = stripAdditionalNotes(parsed.answer) || stripAdditionalNotes(baseAnswer.answer);
  const additionalNotes = answerText(parsed.additionalNotes) || answerText(baseAnswer.additionalNotes);
  const merged = {
    ...baseAnswer,
    mode: 'provider-expert',
    answer: appendAdditionalNotes(coreAnswer, additionalNotes),
    additionalNotes,
    simpleExplanation: clean(parsed.simpleExplanation) || baseAnswer.simpleExplanation,
    stepByStep: stringList(parsed.stepByStep, baseAnswer.stepByStep || []),
    keyPoints: stringList(parsed.keyPoints, baseAnswer.keyPoints || []),
    example: clean(parsed.example) || baseAnswer.example,
    whyItMatters: clean(parsed.whyItMatters) || baseAnswer.whyItMatters,
    followUps: stringList(parsed.followUps, baseAnswer.followUps || []),
    provider: providerResult.provider || fallbackProvider(),
  };
  if (baseAnswer.agentTrace) {
    merged.agentTrace = {
      ...baseAnswer.agentTrace,
      act: [
        ...(baseAnswer.agentTrace.act || []),
        'Adopted the provider-expert answer after validating structured fields.',
      ],
    };
  }
  return merged;
}

export function fallbackAidProviderAnswer(baseAnswer = {}, providerResult = {}) {
  return {
    ...baseAnswer,
    mode: 'grounded-metadata',
    provider: providerResult.provider || fallbackProvider(),
  };
}

export const __test = { parseProviderJson, errorText, personaHeadingGuidance, signalText };
