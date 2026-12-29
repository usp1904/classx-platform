import { getChapter, getLesson, subjects } from '../data.js';
import { okfIndex } from '../okf-metadata.js';
import { getMultimodelRag } from '../rag-multimodel.js';
import { getAgentSpec } from './registry.js';
import { composeAidAnswer, makeHydePassage, tokens, normalizeHistory, historyText, summarizeTraceability } from './aid-compose.js';
import { analyzeTutorQuestion } from './tutor-understanding.js';
import { askAidProvider, mergeAidProviderAnswer, fallbackAidProviderAnswer } from './aid-provider.js';
import { alignSyllabusContent } from './syllabus-align.js';
import { runStore, hashQuestion } from './checkpoint-store.js';
import { applyLearningAidValidationGate } from '../response-guard.js';

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

function resolveChapter(subjectId, chapterId) {
  let chapter = getChapter(subjectId, chapterId);
  if (!chapter) {
    const sub = subjects.find((s) => s.id === subjectId) || subjects[0];
    if (sub && sub.chapters.length) {
      chapter = sub.chapters.find((c) => c.id === chapterId || c.id.includes(chapterId) || chapterId.includes(c.id)) || sub.chapters[0];
    }
  }
  if (!chapter) {
    const id = clean(chapterId) || 'chapter';
    chapter = {
      id,
      name: id.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
      subjectId: subjectId || 'mathematics',
      subjectName: subjectId ? subjectId.replace(/-/g, ' ').toUpperCase() : 'Mathematics',
      summary: `Master the foundational concepts and questions for ${id}.`,
      topics: [],
    };
  }
  return chapter;
}

function chapterOkfTopics(subjectId, chapter) {
  const topics = okfIndex.topicsForChapter(subjectId, chapter);
  if (topics.length) return topics;
  return (chapter.topics || [])
    .map((topic) => (typeof topic === 'string'
      ? { id: `syllabus:${clean(topic).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: topic }
      : { id: topic?.id || `syllabus:${clean(topic?.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: topic?.name || topic?.topic }))
    .filter((topic) => topic.id && topic.name);
}

// Metadata-driven correlation: HyDE passage + syllabus/textbook semantic keysearch.
export async function answerLearningAidQuestion({
  subjectId = 'mathematics',
  chapterId = 'real-numbers',
  aidId = 'tutormode',
  question = '',
  persona = 'student',
  history = [],
  onStage = null,
} = {}) {
  const q = clean(question);
  const prior = normalizeHistory(history);
  const priorText = historyText(prior);
  const resolvedSubjectId = clean(subjectId) || 'mathematics';
  const chapter = resolveChapter(resolvedSubjectId, clean(chapterId) || 'real-numbers');
  const effectiveChapterId = chapter.id || chapterId;
  const lesson = getLesson(resolvedSubjectId, effectiveChapterId);
  const okfTopics = chapterOkfTopics(resolvedSubjectId, chapter);
  const aidSpec = getAgentSpec(aidId) || getAgentSpec('tutormode');

  const run = runStore.start({
    kind: 'learning-aid-ask',
    subjectId: resolvedSubjectId,
    chapterId: effectiveChapterId,
    aidId,
    questionHash: hashQuestion([priorText, q].filter(Boolean).join(' ')),
    metadata: { persona: clean(persona) || 'student', followUp: prior.some((m) => m.role === 'user') },
  });
  const stage = (name, status = 'completed', detail = null) => {
    const entry = runStore.stage(run.id, name, status, detail);
    if (typeof onStage === 'function' && entry) {
      try { onStage(entry); } catch { /* listener errors must not break the answer */ }
    }
    return entry;
  };
  stage('received', 'completed', { hasQuestion: Boolean(q), aidId, priorTurns: prior.length, followUp: prior.some((m) => m.role === 'user') });

  const hydePassage = makeHydePassage({
    question: q,
    subjectId: resolvedSubjectId,
    chapter,
    lesson,
    okfTopics,
    aidSpec,
    history: prior,
  });
  stage('metadata_aligned', 'completed', {
    okfTopics: okfTopics.length,
    concepts: (lesson?.concepts || []).length,
    hyde: Boolean(hydePassage),
  });

  const keyTerms = [
    ...okfTopics.map((t) => t.name),
    ...((lesson?.concepts || []).map((c) => clean(c?.name || c?.title))),
    chapter.name,
    aidSpec?.label || '',
  ].filter(Boolean).slice(0, 14);
  const semanticQuery = [...prior.map((m) => m.content), q, ...keyTerms].filter(Boolean).join(' ');

  let chunks = [];
  let diagnostics = { strategy: 'metadata-lesson-fallback', hyde: Boolean(hydePassage) };
  try {
    const rag = getMultimodelRag();
    let response = await rag.search(semanticQuery, {
      subjectId: resolvedSubjectId,
      chapterId: effectiveChapterId,
      limit: 8,
      hydePassage,
    });
    if (!response.results?.length) {
      response = await rag.search(semanticQuery, { limit: 8, hydePassage });
    }
    chunks = (response.results || []).map((result) => ({
      ...result,
      matchedTerms: [...new Set(tokens(`${q} ${result.text || ''}`))].slice(0, 24),
    }));
    diagnostics = response.diagnostics || diagnostics;
  } catch (error) {
    diagnostics = { ...diagnostics, error: clean(error?.message || error) };
  }
  stage('retrieved', 'completed', {
    chunks: chunks.length,
    textbookChunks: chunks.filter((c) => c.type === 'textbook').length,
    strategy: diagnostics.strategy || 'multimodel-okf',
  });

  const analysis = analyzeTutorQuestion({
    question: q,
    persona,
    prior,
    chapter,
    lesson,
    okfTopics,
    aidSpec,
  });
  const baseComposed = composeAidAnswer({
    question: q,
    subjectId: resolvedSubjectId,
    chapterId: effectiveChapterId,
    chapter,
    lesson,
    aidId,
    aidLabel: aidSpec?.label || 'Tutor Mode',
    aidSpec,
    okfTopics,
    chunks,
    hydePassage,
    persona,
    history: prior,
    analysis,
  });
  const alignment = baseComposed.alignment || alignSyllabusContent({
    subjectId: resolvedSubjectId,
    chapter,
    lesson,
    okfTopics,
    chunks,
  });
  const traceabilitySummary = summarizeTraceability(baseComposed.traceability);
  stage('composed', 'completed', {
    sources: baseComposed.sources?.length || 0,
    alignedTopics: alignment.coverage?.alignedTopics ?? 0,
    textbookPages: alignment.coverage?.textbookPages ?? 0,
    traceability: traceabilitySummary,
  });

  const providerResult = await askAidProvider({
    question: q,
    persona: analysis.persona,
    baseAnswer: baseComposed,
    analysis,
    chapterName: chapter.name,
    evidence: baseComposed.evidence,
    trace: baseComposed.agentTrace,
  });
  const composed = providerResult.ok
    ? mergeAidProviderAnswer(baseComposed, providerResult)
    : fallbackAidProviderAnswer(baseComposed, providerResult);

  const usedChunkIds = [...new Set((composed.sources || []).map((s) => s?.chunkId).filter(Boolean))];
  const result = applyLearningAidValidationGate({
    ...composed,
    alignment,
    checkpointId: run.id,
    subjectId: resolvedSubjectId,
    chapterId: effectiveChapterId,
    chapterName: chapter.name,
    retrieval: {
      strategy: diagnostics.strategy || 'multimodel-okf',
      hyde: Boolean(hydePassage),
      candidateCount: chunks.length,
      topScore: diagnostics.topScore ?? null,
      embedding: diagnostics.embedding || null,
      rerank: diagnostics.rerank ?? null,
      usedChunkIds,
      ...(diagnostics.error ? { error: diagnostics.error } : {}),
    },
    textbook: {
      chunks: chunks.filter((c) => c.type === 'textbook').length,
      aligned: chunks.some((c) => c.type === 'textbook' && c.okf?.topic?.id),
    },
  });
  stage('completed', result.ok ? 'completed' : 'failed', {
    mode: result.ok ? result.mode || 'grounded-metadata' : 'validation-denied',
    traceability: summarizeTraceability(result.traceability),
  });
  runStore.finish(run.id, result.ok ? 'completed' : 'failed', {
    sources: composed.sources?.length || 0,
    alignment: alignment.coverage || null,
    traceability: summarizeTraceability(result.traceability),
    textbook: {
      chunks: chunks.filter((c) => c.type === 'textbook').length,
      aligned: chunks.some((c) => c.type === 'textbook' && c.okf?.topic?.id),
    },
  });
  return result;
}

// Server-sent-events wrapper: stages stream while the grounded answer is built.
export async function streamLearningAidAnswer({ res, body = {}, cachedAnswer = null } = {}) {
  const question = clean(body.question);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  if (!question) {
    send('error', { ok: false, error: 'question is required' });
    send('done', { ok: false });
    res.end();
    return null;
  }
  try {
    if (cachedAnswer && typeof cachedAnswer === 'object') {
      send('stage', { name: 'cache', status: 'completed', detail: { cached: true }, at: new Date().toISOString(), elapsedMs: 0 });
      send('answer', cachedAnswer);
      send('done', { ok: Boolean(cachedAnswer.ok), checkpointId: cachedAnswer.checkpointId || null, cached: true });
      res.end();
      return cachedAnswer;
    }
    const answer = await answerLearningAidQuestion({
      subjectId: String(body.subjectId || 'mathematics'),
      chapterId: String(body.chapterId || 'real-numbers'),
      aidId: String(body.aidId || 'tutormode'),
      question,
      persona: String(body.persona || 'student'),
      history: Array.isArray(body.history) ? body.history : [],
      onStage: (entry) => send('stage', entry),
    });
    send('answer', answer);
    send('done', { ok: Boolean(answer.ok), checkpointId: answer.checkpointId });
    res.end();
    return answer;
  } catch (error) {
    send('error', { ok: false, error: 'Unable to answer this question right now.' });
    send('done', { ok: false });
    res.end();
    return null;
  }
}
