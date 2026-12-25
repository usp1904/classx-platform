import { subjects } from './data.js';

const DEFAULT_TIMEOUT_MS = 4000;
const cleanBaseUrl = (url) => String(url || '').trim().replace(/\/+$/, '');
const positiveInt = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};
const errorMessage = (error) => String(error?.message || error || 'unknown error');

function resolvePlannerConfig(overrides = {}) {
  const provider = String(overrides.provider ?? process.env.RAG_PLANNER_PROVIDER ?? 'none').toLowerCase();
  const baseUrl = cleanBaseUrl(
    overrides.baseUrl
    ?? process.env.RAG_PLANNER_BASE_URL
    ?? process.env.OPENAI_BASE_URL
    ?? (provider === 'openai' ? 'https://api.openai.com/v1' : '')
  );
  const apiKey = overrides.apiKey
    ?? process.env.RAG_PLANNER_API_KEY
    ?? process.env.OPENAI_API_KEY
    ?? process.env.OPENROUTER_API_KEY
    ?? '';
  const model = overrides.model
    ?? process.env.RAG_PLANNER_MODEL
    ?? process.env.TUTOR_MODEL
    ?? process.env.OPENAI_MODEL
    ?? 'gpt-4o-mini';
  return {
    provider,
    baseUrl,
    apiKey,
    model,
    timeoutMs: positiveInt(overrides.timeoutMs ?? process.env.RAG_PLANNER_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    enabled: !['none', 'local', ''].includes(provider) && Boolean(baseUrl && apiKey),
  };
}

function buildCatalog({ subjectId, chapterId } = {}) {
  const catalog = [];
  for (const subject of subjects) {
    if (subjectId && subject.id !== subjectId) continue;
    for (const chapter of subject.chapters) {
      if (chapterId && chapter.id !== chapterId) continue;
      catalog.push({ subjectId: subject.id, chapter });
    }
  }
  return catalog;
}

function buildMessages(question, analysis, catalog) {
  const chapterList = catalog
    .map(({ subjectId, chapter }) => `- ${subjectId}/${chapter.id}: ${chapter.name}`)
    .join('\n');
  return [
    {
      role: 'system',
      content: 'You are a retrieval query planner for CBSE Class X. Return strict JSON only with keys intent, chapters, needsGraph, keywords. intent must be BOARD_EXAM or COMPETITIVE_BRIDGE. chapters must be 0-4 chapter ids copied only from the supplied list. needsGraph is true only for cross-chapter comparisons or links. keywords are 3-8 lower-case content terms. Do not answer the question.',
    },
    {
      role: 'user',
      content: `<student_question>\n${question}\n</student_question>\nLocal plan: intent=${analysis.intent_mode}, chapter=${analysis.okf_filters?.chapter_id || 'general'}\nAllowed chapters:\n${chapterList}`,
    },
  ];
}

function parsePlannerJson(content) {
  const text = String(content || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('planner returned no JSON object');
  return JSON.parse(text.slice(start, end + 1));
}

function normalizePlan(raw, catalog) {
  const byId = new Map(catalog.map((entry) => [entry.chapter.id, entry]));
  const validChapters = [];
  const seen = new Set();
  if (Array.isArray(raw?.chapters)) {
    for (const value of raw.chapters) {
      const id = String(value || '').trim().toLowerCase();
      const entry = byId.get(id);
      if (!entry || seen.has(id)) continue;
      seen.add(id);
      validChapters.push(entry);
    }
  }
  const intent = ['BOARD_EXAM', 'COMPETITIVE_BRIDGE'].includes(raw?.intent) ? raw.intent : null;
  const keywords = [];
  if (Array.isArray(raw?.keywords)) {
    for (const value of raw.keywords) {
      const keyword = String(value || '').trim().toLowerCase().replace(/[^a-z0-9'-]+/g, ' ').trim();
      if (!keyword || keyword.length < 2 || keyword.length > 40 || keywords.includes(keyword)) continue;
      keywords.push(keyword);
      if (keywords.length >= 8) break;
    }
  }
  const needsGraph = typeof raw?.needsGraph === 'boolean' ? raw.needsGraph : null;
  const applied = Boolean(intent || validChapters.length || keywords.length || needsGraph !== null);
  if (!applied) throw new Error('planner returned no usable fields');
  return { intent, chapters: validChapters, keywords, needsGraph };
}

function applyPlan(analysis, plan) {
  const next = {
    ...analysis,
    okf_filters: { ...analysis.okf_filters },
    bm25_keywords: [...(analysis.bm25_keywords || [])],
    plan: {
      ...(analysis.plan || {}),
      chapters: [...(analysis.plan?.chapters || [])],
      needsGraph: Boolean(analysis.plan?.needsGraph),
    },
  };
  if (plan.intent) {
    next.intent_mode = plan.intent;
    next.okf_filters.source_type = plan.intent === 'COMPETITIVE_BRIDGE' ? 'NCERT_EXEMPLAR' : 'NCERT_TEXTBOOK';
  }
  if (plan.chapters.length) {
    const primary = plan.chapters[0];
    next.okf_filters.subject = primary.subjectId;
    next.okf_filters.chapter_id = primary.chapter.id;
    next.plan.chapters = plan.chapters.map((entry) => entry.chapter.id).slice(0, 4);
  }
  if (plan.needsGraph !== null || plan.chapters.length > 1) {
    next.plan.needsGraph = Boolean(plan.needsGraph) || plan.chapters.length > 1;
  }
  if (plan.keywords.length) {
    next.bm25_keywords = [...new Set([...plan.keywords, ...next.bm25_keywords])].slice(0, 10);
  }
  next.plan.intent = next.intent_mode;
  return next;
}

export async function refineAnalysisWithProvider(question, analysis, options = {}) {
  const config = resolvePlannerConfig(options);
  const started = Date.now();
  if (!config.enabled) {
    const planner = { mode: 'local', provider: config.provider, applied: false };
    return { analysis: { ...analysis, planner }, planner };
  }
  const catalog = buildCatalog(options);
  if (!catalog.length) {
    const planner = { mode: 'local-fallback', provider: config.provider, applied: false, fallbackReason: 'no allowed chapters' };
    return { analysis: { ...analysis, planner }, planner };
  }
  const notProvider = config.provider !== 'openai';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    if (notProvider) throw new Error(`unsupported planner provider: ${config.provider}`);
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: buildMessages(String(question || ''), analysis, catalog),
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`planner provider HTTP ${response.status}`);
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const normalized = normalizePlan(parsePlannerJson(content), catalog);
    if (['BOARD_EXAM', 'COMPETITIVE_BRIDGE'].includes(options.intentMode)) {
      normalized.intent = options.intentMode;
    }
    const next = applyPlan(analysis, normalized);
    const planner = {
      mode: 'provider',
      provider: config.provider,
      model: config.model,
      applied: true,
      chapters: normalized.chapters.map((entry) => entry.chapter.id),
      needsGraph: next.plan.needsGraph,
      keywords: normalized.keywords,
      latencyMs: Date.now() - started,
    };
    return { analysis: { ...next, planner }, planner };
  } catch (error) {
    const planner = {
      mode: 'local-fallback',
      provider: config.provider,
      model: config.model,
      applied: false,
      fallbackReason: errorMessage(error),
      latencyMs: Date.now() - started,
    };
    return { analysis: { ...analysis, planner }, planner };
  } finally {
    clearTimeout(timeout);
  }
}
