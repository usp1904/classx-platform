import dotenv from 'dotenv';
dotenv.config({ path: ['.env', '.secrets'] });

import express from 'express';
import compression from 'compression';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import session from 'express-session';
import { curriculum, subjects, getChapter, getLesson, getPlan, getStats, getSubject, sources, getQuestions } from './lib/data.js';
import { getConceptGraph, getIndex, ragStats } from './lib/rag.js';
import { getMultimodelRag } from './lib/rag-multimodel.js';
import { qdrantStatus } from './lib/qdrant-store.js';
import { okfIndex, OKF_VERSION } from './lib/okf-metadata.js';
import { getLearningAids, getAllAidIds, getAidLabel, getAidGroups, getAidGroup, getAgentSpecs, AID_LABELS } from './lib/learning-aids.js';
import { answerLearningAidQuestion, streamLearningAidAnswer } from './lib/agents/aid-answer.js';
import { checkpointSnapshotAsync, listCheckpointsAsync, checkpointStoreStats } from './lib/agents/checkpoint-store.js';
import { askTutor } from './lib/ai.js';
import { analyzeQuery, runAgenticRag, synthesizePedagogicalAnswer, summarizeTutorAlignment } from './lib/agentic-rag.js';
import { getPersonaEval, personaEvalSnapshot } from './lib/persona-eval.js';
import { getOutcomeEval, outcomeEvalSnapshot } from './lib/agents/outcome-eval.js';
import { ragMetricsSnapshot, recordRagTrace, ragTracesSnapshot } from './lib/rag-telemetry.js';
import { startPractice, startExam, submitSession, getExamKey } from './lib/practice.js';
import { getProgressAsync as getProgress, updateProgressAsync as updateProgress, awardXpAsync as awardXp, getBadges, getLeaderboard, getParentView, linkParent } from './lib/progress.js';
import { sessionSet, sessionGet, sessionStoreKind, initRedis, getRedis, isRedisReady } from './lib/session-store.js';
import { getVideoEntry, catalogStats } from './lib/video-catalog.js';
import { buildKnowledgeHub } from './lib/knowledge-hub.js';
import { getPlayerConfig, searchVideos, validateVideo } from './lib/youtube.js';
import { findConceptShort } from './lib/youtube-shorts.js';
import { resolveCommit } from './lib/runtime-info.js';
import { resolveRole, canAccess, identityKey, createQuota, moderateText, createAuditLog } from './lib/control-plane.js';
import { applyValidationGate, createTutorCache, createHybridTutorCache, tutorCacheKey } from './lib/response-guard.js';
import { itsAsk, itsAttempt, itsQuiz, itsSubmitQuiz, itsState, itsRevision, itsExamples, itsFlashcards, itsSkillMap, itsEval, itsCacheSnapshot } from './lib/its/service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 8787);
const startedAt = Date.now();
const searchCache = new Map();

// Express 4 does not forward rejected promises from async handlers. Wrap every
// route so a thrown error reaches the JSON error middleware instead of killing
// the process. Middleware with (req, res, next) is left untouched.
for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
  const register = app[method].bind(app);
  app[method] = (routePath, ...handlers) => register(routePath, ...handlers.map((handler) => {
    if (typeof handler !== 'function' || handler.length >= 3) return handler;
    return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
  }));
}


// ============================================================================
// SERVICES COMMENTED OUT — NOT AVAILABLE ON RENDER FREE TIER
// Uncomment when Redis/Qdrant services are provisioned on Render
// ============================================================================

// ---- Redis client (commented out — Redis not available on Render free) ----
/*
let redisClient = null;
let redisReady = false;
try {
  redisClient = createRedisClient({ url: process.env.REDIS_URL || 'redis://127.0.0.1:6379' });
  redisClient.on('error', (err) => { redisReady = false; console.error('[redis] error:', err.message); });
  redisClient.on('connect', () => { redisReady = true; });
  redisClient.connect().then(() => { redisReady = true; }).catch(() => { redisReady = false; });
} catch (err) {
  console.warn('[redis] not available:', err.message);
}
*/

// ---- Qdrant client (commented out — Qdrant not available on Render free) ----
/*
let qdrant = null;
export function getQdrant() { return qdrant; }
try {
  qdrant = new QdrantClient({ url: process.env.QDRANT_URL || 'http://127.0.0.1:6333' });
  qdrant.getCollections().then(() => { console.log('[qdrant] connected'); }).catch(() => { qdrant = null; console.warn('[qdrant] not available, falling back to local RAG'); });
} catch (err) {
  console.warn('[qdrant] not available:', err.message);
}
*/

// Session store: MemoryStore only (Redis commented out)
let RedisStoreInstance;
try {
  const MemoryStore = session.MemoryStore;
  RedisStoreInstance = new MemoryStore();
  console.warn('[session] using MemoryStore — sessions not persistent across restarts');
} catch (err) {
  console.error('[session] MemoryStore init failed:', err.message);
}
// End of commented-out services block
// ============================================================================

// Cross-origin is opt-in. The bundled SPA is same-origin, so the safe default
// is "no cross-origin" instead of reflecting any origin with credentials.
const CORS_ORIGIN = (process.env.CORS_ORIGIN || '').trim();
const corsOrigin = !CORS_ORIGIN || CORS_ORIGIN === 'false'
  ? false
  : CORS_ORIGIN === 'true'
    ? true
    : CORS_ORIGIN.split(',').map((value) => value.trim()).filter(Boolean);

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.youtube.com https://www.youtube-nocookie.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https://i.ytimg.com; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; frame-src https://www.youtube.com https://www.youtube-nocookie.com https://youtubeeducation.com https://*.youtubeeducation.com; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
  );
  if (process.env.COOKIE_SECURE === 'true') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json({ limit: '256kb' }));
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH'].includes(req.method) && !req.is('application/json')) {
    return res.status(415).json({ ok: false, error: 'Content-Type must be application/json' });
  }
  return next();
});

// Process-local rate limiting. The app runs as a single fork, so a Map is
// sufficient; clear it if it grows unexpectedly large.
function makeRateLimiter({ windowMs, max, message, skip }) {
  const attempts = new Map();
  return function rateLimiter(req, res, next) {
    if (skip && skip(req)) return next();
    const ip = req.ip || 'unknown';
    const now = Date.now();
    if (attempts.size > 10000) attempts.clear();
    const entry = attempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      attempts.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({ ok: false, error: message });
    }
    return next();
  };
}

const apiRateLimit = makeRateLimiter({
  windowMs: 60 * 1000,
  max: 180,
  message: 'Too many requests. Try again shortly.',
  skip: (req) => req.path === '/health',
});
const tutorRateLimit = makeRateLimiter({
  windowMs: 60 * 1000,
  max: 24,
  message: 'Tutor rate limit reached. Try again in a minute.',
});
const learningAidsAskRateLimit = makeRateLimiter({
  windowMs: 60 * 1000,
  max: 24,
  message: 'Learning aid ask rate limit reached. Try again in a minute.',
});
const ragAnalyzeRateLimit = makeRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'RAG analysis rate limit reached. Try again in a minute.',
});
app.use('/api', apiRateLimit);

// In-memory auth throttle. Resets after a minute; process-local is enough
// because the app runs as a single fork (see ecosystem.config.js).
const authAttempts = new Map();
const AUTH_WINDOW_MS = 60 * 1000;
const AUTH_MAX_ATTEMPTS = 20;
function authRateLimit(req, res, next) {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  if (authAttempts.size > 5000) authAttempts.clear();
  const entry = authAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS });
    return next();
  }
  entry.count += 1;
  if (entry.count > AUTH_MAX_ATTEMPTS) {
    res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
    return res.status(429).json({ ok: false, error: 'Too many attempts. Try again shortly.' });
  }
  return next();
}


// ---- Phase 7 control plane: roles, quota, moderation, audit ----
// Single-deployment tenant model (see server/lib/control-plane.js):
// guest < user < admin (ADMIN_USER_IDS env allowlist or stored role).
// Quota is per identity (user id, or hashed IP for guests) over a rolling
// window; audit keeps the newest AUDIT_LOG_MAX entries (retention cap).
function positiveIntEnv(name, fallback) {
  const n = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
const tutorQuota = createQuota({ limit: positiveIntEnv('TUTOR_QUOTA_PER_DAY', 500), windowMs: 24 * 60 * 60 * 1000 });
// Repeat-question cache (60s TTL, history-free requests only): repeat hits
// skip retrieval/synthesis entirely; only validated ok responses are stored.
const tutorCache = createHybridTutorCache({
  memory: createTutorCache({ ttlMs: 5 * 60 * 1000, maxEntries: 200 }),
  getClient: () => getRedis(),
  isReady: () => isRedisReady(),
  ttlMs: 5 * 60 * 1000,
});
const auditLog = createAuditLog({ maxEntries: positiveIntEnv('AUDIT_LOG_MAX', 500) });

function recordAudit(req, action, outcome) {
  const userId = req.session?.userId || null;
  auditLog.record({ action, identity: identityKey(req), outcome, role: resolveRole(userId) });
}

async function roleForRequest(req) {
  const userId = req.session?.userId || null;
  if (!userId) return 'guest';
  let storedRole;
  try { storedRole = (await sessionGet(`user:${userId}`))?.role; } catch { storedRole = undefined; }
  return resolveRole(userId, process.env, storedRole);
}

function requireAdmin(action) {
  return async (req, res, next) => {
    const role = await roleForRequest(req);
    req.controlRole = role;
    if (!canAccess(role, action)) {
      auditLog.record({ action, identity: identityKey(req), outcome: 'denied', role });
      if (!req.session?.userId) return res.status(401).json({ ok: false, error: 'Authentication required' });
      return res.status(403).json({ ok: false, error: 'Admin access required' });
    }
    return next();
  };
}

// Cookie security is explicit: HTTPS deployments set COOKIE_SECURE=true.
// Local Docker (http://localhost) keeps cookies working even with NODE_ENV=production.
const COOKIE_SECURE = process.env.COOKIE_SECURE
  ? process.env.COOKIE_SECURE === 'true'
  : process.env.NODE_ENV === 'production';

// ---- Session middleware ----
const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET) {
  console.warn('[session] SESSION_SECRET unset — using an insecure development default. Set it in production.');
}
app.use(session({
  store: RedisStoreInstance,
  secret: SESSION_SECRET || 'classx-dev-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: COOKIE_SECURE ? 'lax' : false,
    maxAge: 3 * 60 * 60 * 1000, // 3 hours
  },
  name: 'classx_sid',
}));

app.use(compression());

// ---- Auth routes ----
app.post('/api/auth/register', authRateLimit, async (req, res) => {
  const { userId, password } = req.body || {};
  if (!userId || !password) return res.status(400).json({ ok: false, error: 'userId and password required' });
  if (userId.length < 3 || userId.length > 32) return res.status(400).json({ ok: false, error: 'userId must be 3-32 chars' });
  if (password.length < 6) return res.status(400).json({ ok: false, error: 'password must be 6+ chars' });

  const existing = await sessionGet(`user:${userId}`);
  if (existing) {
    recordAudit(req, 'auth:register', 'denied');
    return res.status(409).json({ ok: false, error: 'userId already exists' });
  }

  const { hashSync } = (await import('bcryptjs')).default;
  const hash = hashSync(password, 10);
  const role = resolveRole(userId);
  await sessionSet(`user:${userId}`, { userId, passwordHash: hash, role: 'user', createdAt: Date.now() }, 0); // no TTL for user accounts
  req.session.userId = userId;
  recordAudit(req, 'auth:register', 'allowed');
  req.session.save(() => res.json({ ok: true, userId, role }));
});

app.post('/api/auth/login', authRateLimit, async (req, res) => {
  const { userId, password } = req.body || {};
  if (!userId || !password) return res.status(400).json({ ok: false, error: 'userId and password required' });

  const user = await sessionGet(`user:${userId}`);
  if (!user) {
    recordAudit(req, 'auth:login', 'denied');
    return res.status(401).json({ ok: false, error: 'Invalid credentials' });
  }

  const { compareSync } = (await import('bcryptjs')).default;
  if (!compareSync(password, user.passwordHash)) {
    recordAudit(req, 'auth:login', 'denied');
    return res.status(401).json({ ok: false, error: 'Invalid credentials' });
  }

  const role = resolveRole(userId, process.env, user.role);
  req.session.userId = userId;
  recordAudit(req, 'auth:login', 'allowed');
  req.session.save(() => res.json({ ok: true, userId, role }));
});

app.post('/api/auth/logout', (req, res) => {
  const userId = req.session.userId;
  recordAudit(req, 'auth:logout', userId ? 'allowed' : 'denied');
  req.session.destroy(() => {
    res.clearCookie('classx_sid');
    res.json({ ok: true, loggedOut: true, userId });
  });
});

app.get('/api/auth/me', async (req, res) => {
  const role = await roleForRequest(req);
  res.json({ ok: true, userId: req.session.userId || null, authenticated: Boolean(req.session.userId), role });
});

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'ClassX Platform API',
    version: process.env.APP_VERSION || '1.0.0',
    commit: resolveCommit(),
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    curriculum: getStats(),
    rag: ragStats(),
    qdrant: qdrantStatus(),
    sessionStore: sessionStoreKind(),
    videos: catalogStats(),
    aiProvider: Boolean(process.env.OPENAI_API_KEY || process.env.openAI_API_KEY || process.env.OPENROUTER_API_KEY),
    personaEval: personaEvalSnapshot(),
    outcomeEval: outcomeEvalSnapshot(),
    checkpointStore: checkpointStoreStats(),
    ragTelemetry: ragMetricsSnapshot(),
  });
});

app.get('/api/admin/status', requireAdmin('admin:status'), (req, res) => {
  recordAudit(req, 'admin:status', 'allowed');
  res.json({
    ok: true,
    role: req.controlRole,
    quota: tutorQuota.snapshot(),
    tutorCache: tutorCache.snapshot(),
    itsCache: itsCacheSnapshot(),
    traces: { window: 100, retained: ragTracesSnapshot().traces.length },
    audit: auditLog.snapshot(),
    checkpointStore: checkpointStoreStats(),
    sessionStore: sessionStoreKind(),
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
  });
});

app.get('/api/admin/audit', requireAdmin('admin:audit'), (req, res) => {
  recordAudit(req, 'admin:audit', 'allowed');
  const limit = Number.parseInt(String(req.query.limit || ''), 10);
  res.json({ ok: true, entries: auditLog.list({ limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : undefined }) });
});

app.get('/api/admin/traces', requireAdmin('admin:traces'), (req, res) => {
  recordAudit(req, 'admin:traces', 'allowed');
  const limit = Number.parseInt(String(req.query.limit || ''), 10);
  const snap = ragTracesSnapshot({ limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : undefined });
  res.json({ ok: true, status: snap.status, window: snap.window, traces: snap.traces });
});

app.get('/api/eval/persona', async (req, res) => {
  const metrics = await getPersonaEval({ refresh: req.query.refresh === '1' });
  res.json({ ok: metrics.ok, metrics });
});

app.get('/api/eval/outcome', async (req, res) => {
  const metrics = await getOutcomeEval({ refresh: req.query.refresh === '1' });
  res.json({ ok: metrics.ok, metrics });
});

app.get('/api/curriculum', (req, res) => {
  res.json({ ok: true, meta: curriculum.meta, subjects });
});

app.get('/api/subjects/:subjectId', (req, res) => {
  const subject = getSubject(req.params.subjectId);
  if (!subject) return res.status(404).json({ ok: false, error: 'Subject not found' });
  res.json({ ok: true, subject });
});

app.get('/api/chapters/:subjectId/:chapterId', (req, res) => {
  const { subjectId, chapterId } = req.params;
  const chapter = getChapter(subjectId, chapterId);
  if (!chapter) return res.status(404).json({ ok: false, error: 'Chapter not found' });
  const lesson = getLesson(subjectId, chapterId);
  const graph = getConceptGraph(subjectId, chapterId);
  // Related chapters from curriculum neighbours (same unit first, then
  // nearest by chapter order). Deliberately NOT getIndex().similar(): that
  // built the full RAG index synchronously (~20s) on a cold chapter GET.
  const related = (() => {
    const list = subjects.find((s) => s.id === subjectId)?.chapters || [];
    const idx = list.findIndex((c) => c.id === chapterId);
    if (idx < 0) return [];
    const byDistance = (a, b) => Math.abs(a.order - list[idx].order) - Math.abs(b.order - list[idx].order) || a.order - b.order;
    const sameUnit = list.filter((c) => c.id !== chapterId && c.unitId === chapter.unitId).sort(byDistance);
    const others = list.filter((c) => c.id !== chapterId && c.unitId !== chapter.unitId).sort(byDistance);
    return [...sameUnit, ...others].slice(0, 4).map((c) => ({
      subjectId,
      chapterId: c.id,
      chapterName: c.name,
      title: c.name,
      type: 'concept',
    }));
  })();
  res.json({ ok: true, chapter, lesson, graph, related, available: { practice: (chapter.stats?.quizzes || 0) > 0, notes: Boolean(lesson?.notes || lesson?.exam_questions?.length), mock: (chapter.stats?.exercises || 0) > 0 } });
});

app.get('/api/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ ok: true, query: '', results: [], diagnostics: null });
  const key = `${q}|${req.query.subjectId || ''}|${req.query.chapterId || ''}|${req.query.limit || ''}`;
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.at < 60_000) return res.json(cached.payload);
  const { results, diagnostics } = getIndex().search(q, {
    subjectId: req.query.subjectId,
    chapterId: req.query.chapterId,
    limit: Number(req.query.limit) || 10,
  });
  const payload = {
    ok: true,
    query: q,
    results: results.map((r) => ({
      id: r.id,
      title: r.title,
      text: r.text.slice(0, 900),
      type: r.type,
      subjectId: r.subjectId,
      subjectName: r.subjectName,
      chapterId: r.chapterId,
      chapterName: r.chapterName,
      anchor: r.anchor,
      page: r.page ?? null,
      pdfPage: r.pdfPage ?? null,
      source: r.source,
      docId: r.docId,
      sectionPath: r.sectionPath,
      chunkIndex: r.chunkIndex,
      checksum: r.checksum,
      score: Math.round(r.score * 10000) / 10000,
    })),
    diagnostics,
  };
  searchCache.set(key, { at: Date.now(), payload });
  if (searchCache.size > 300) searchCache.delete(searchCache.keys().next().value);
  res.json(payload);
});

app.post('/api/tutor/stream', tutorRateLimit, async (req, res) => {
  const { question, mode, subjectId, chapterId, history, intentMode, persona } = req.body || {};
  if (!question || typeof question !== 'string') return res.status(400).json({ ok: false, error: 'question is required' });
  if (question.length > 2000) return res.status(413).json({ ok: false, error: 'question too long' });
  const moderation = moderateText(question);
  if (moderation.blocked) {
    recordAudit(req, 'tutor:moderation', 'blocked');
    return res.status(400).json({ ok: false, blocked: true, moderation, error: 'Message blocked by moderation. Please rephrase as a study question.' });
  }
  const safeMode = ['socratic', 'board', 'competitive', 'eli5'].includes(mode) ? mode : 'socratic';
  const cacheKey = tutorCacheKey({ question, mode: safeMode, subjectId, chapterId, persona });
  const cacheable = !Array.isArray(history) || history.length === 0;
  let cachedAnswer = cacheable ? await tutorCache.get(cacheKey) : null;
  if (!cachedAnswer) {
    const quota = tutorQuota.consume(identityKey(req));
    if (!quota.allowed) {
      recordAudit(req, 'tutor:quota', 'denied');
      res.setHeader('Retry-After', Math.ceil((quota.resetAt - Date.now()) / 1000));
      return res.status(429).json({
        ok: false,
        error: 'Daily tutor quota reached. Try again later.',
        quota: { limit: tutorQuota.snapshot().limit, remaining: 0, resetAt: new Date(quota.resetAt).toISOString() },
      });
    }
  }
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  try {
    if (cachedAnswer) {
      recordAudit(req, 'tutor:ask', 'cache-hit');
      send('stage', { name: 'cache', status: 'completed', detail: { cached: true } });
      send('answer', cachedAnswer);
      send('done', { ok: Boolean(cachedAnswer.ok), checkpointId: cachedAnswer.checkpointId || null, cached: true });
      res.end();
      return;
    }
    send('stage', { name: 'query_analyzer', status: 'running' });
    const result = await runAgenticRag({
      question: question.trim(),
      mode: safeMode,
      persona,
      subjectId,
      chapterId,
      intentMode,
      history: Array.isArray(history) ? history : [],
    });
    const gated = applyValidationGate(result);
    for (const stage of Array.isArray(gated.pipelineStages) ? gated.pipelineStages : []) {
      send('stage', { name: stage.node || stage.name || 'stage', status: stage.status || 'completed', output: stage.output ?? null });
    }
    if (!gated.validation.passed) recordAudit(req, 'tutor:validation', 'denied');
    else if (cacheable && gated.ok) await tutorCache.set(cacheKey, gated);
    recordAudit(req, 'tutor:ask', gated.validation.passed ? 'allowed' : 'validation-denied');
    send('answer', gated);
    send('done', { ok: Boolean(gated.ok), checkpointId: gated.checkpointId || null });
    res.end();
  } catch {
    recordAudit(req, 'tutor:ask', 'error');
    send('error', { ok: false, error: 'Tutor failed' });
    send('done', { ok: false });
    res.end();
  }
});

app.post('/api/tutor', tutorRateLimit, async (req, res) => {
  const traceStart = Date.now();
  const { question, mode, subjectId, chapterId, history, intentMode, persona } = req.body || {};
  if (!question || typeof question !== 'string') return res.status(400).json({ ok: false, error: 'question is required' });
  if (question.length > 2000) return res.status(413).json({ ok: false, error: 'question too long' });
  const safeModeEarly = ['socratic', 'board', 'competitive', 'eli5'].includes(mode) ? mode : 'socratic';
  const cacheKey = tutorCacheKey({ question, mode: safeModeEarly, subjectId, chapterId, persona });
  const trace = (outcome, validationPassed, result) => recordRagTrace({
    questionHash: cacheKey,
    latencyMs: Date.now() - traceStart,
    candidates: result?.retrieval?.diagnostics?.candidateCount ?? result?.sources?.length ?? 0,
    topScore: result?.retrieval?.diagnostics?.topScore ?? 0,
    engine: result?.provider?.mode || 'unknown',
    outcome,
    validationPassed,
    sourceCount: result?.sources?.length ?? 0,
  });
  const moderation = moderateText(question);
  if (moderation.blocked) {
    recordAudit(req, 'tutor:moderation', 'blocked');
    trace('moderation', false);
    return res.status(400).json({ ok: false, blocked: true, moderation, error: 'Message blocked by moderation. Please rephrase as a study question.' });
  }
  const cacheable = !Array.isArray(history) || history.length === 0;
  if (cacheable) {
    const hit = await tutorCache.get(cacheKey);
    if (hit) { trace('cache-hit', true, hit); return res.json(hit); }
  }
  const quota = tutorQuota.consume(identityKey(req));
  if (!quota.allowed) {
    recordAudit(req, 'tutor:quota', 'denied');
    trace('quota', false);
    res.setHeader('Retry-After', Math.ceil((quota.resetAt - Date.now()) / 1000));
    return res.status(429).json({
      ok: false,
      error: 'Daily tutor quota reached. Try again later.',
      quota: { limit: tutorQuota.snapshot().limit, remaining: 0, resetAt: new Date(quota.resetAt).toISOString() },
    });
  }
  const safeMode = ['socratic', 'board', 'competitive', 'eli5'].includes(mode) ? mode : 'socratic';
  try {
    const result = await runAgenticRag({
      question: question.trim(),
      mode: safeMode,
      persona,
      subjectId,
      chapterId,
      intentMode,
      history: Array.isArray(history) ? history : [],
    });
    const gated = applyValidationGate(result);
    if (!gated.validation.passed) recordAudit(req, 'tutor:validation', 'denied');
    else if (cacheable && gated.ok) await tutorCache.set(cacheKey, gated);
    trace(gated.validation.passed ? 'ok' : 'validation-denied', gated.validation.passed, gated);
    res.json(gated);
  } catch (error) {
    const fallbackAnalysis = analyzeQuery({
      question: question.trim(),
      subjectId,
      chapterId,
      intentMode,
    });
    try {
      const fallback = await askTutor({
        question: question.trim(),
        mode: safeMode,
        subjectId,
        chapterId,
        persona,
        history: Array.isArray(history) ? history : [],
      });
      const fallbackOk = Boolean(fallback?.ok && fallbackAnalysis.is_valid);
      const answerLayers = fallbackOk
        ? synthesizePedagogicalAnswer({
            question: question.trim(),
            intentMode: fallbackAnalysis.intent_mode,
            analysis: fallbackAnalysis,
            chunks: fallback.answer ? [{ source_type: 'NCERT_TEXTBOOK', content: String(fallback.answer) }] : [],
            subjectId: fallbackAnalysis.okf_filters.subject,
            chapterId: fallbackAnalysis.okf_filters.chapter_id,
            mode: safeMode,
            persona,
          })
        : null;
      const alignedSources = fallbackOk && Array.isArray(fallback?.sources) ? fallback.sources : [];
      const alignedUsedChunkIds = fallbackOk
        ? (Array.isArray(fallback?.retrieval?.usedChunkIds)
            ? fallback.retrieval.usedChunkIds
            : alignedSources.map((s) => s.chunkId).filter(Boolean))
        : [];
      const gatedFallback = applyValidationGate({
        ...fallback,
        ok: fallbackOk,
        sources: alignedSources,
        alignment: summarizeTutorAlignment({
          subjectId: fallbackAnalysis.okf_filters.subject,
          chapterId: fallbackAnalysis.okf_filters.chapter_id,
          sources: alignedSources,
        }),
        retrieval: { ...(fallback?.retrieval || {}), usedChunkIds: alignedUsedChunkIds },
        intentMode: fallbackAnalysis.intent_mode,
        analysis: fallbackAnalysis,
        graderVerdict: fallbackOk ? 'PASS' : 'REWRITE_QUERY',
        answerLayers,
        visualAidVideo: null,
        conceptShort: findConceptShort({
          subjectId: fallbackAnalysis.okf_filters?.subject,
          chapterId: fallbackAnalysis.okf_filters?.chapter_id,
          question: question.trim(),
        }),
        pipelineStages: [
          { node: 'query_analyzer', status: fallbackAnalysis.is_valid ? 'completed' : 'failed', output: fallbackAnalysis.is_valid ? fallbackAnalysis.intent_mode : 'BLOCKED' },
          { node: 'retrieval_grader', status: 'completed', output: fallbackOk ? 'PASS' : 'REWRITE_QUERY' },
          { node: 'pedagogical_generator', status: fallbackOk ? 'completed' : 'failed', output: fallbackOk ? 'FALLBACK_LAYERS' : 'OMITTED' },
        ],
      });
      if (!gatedFallback.validation.passed) recordAudit(req, 'tutor:validation', 'denied');
      else if (cacheable && gatedFallback.ok) await tutorCache.set(cacheKey, gatedFallback);
      trace(gatedFallback.validation.passed ? 'ok' : 'validation-denied', gatedFallback.validation.passed, gatedFallback);
      return res.json(gatedFallback);
    } catch {
      const payload = {
        ok: false,
        error: 'Tutor failed',
        intentMode: fallbackAnalysis.intent_mode,
        analysis: fallbackAnalysis,
        alignment: summarizeTutorAlignment({
          subjectId: fallbackAnalysis.okf_filters.subject,
          chapterId: fallbackAnalysis.okf_filters.chapter_id,
          sources: [],
        }),
        graderVerdict: 'REWRITE_QUERY',
        answerLayers: null,
        visualAidVideo: null,
        conceptShort: null,
        pipelineStages: [{ node: 'query_analyzer', status: 'failed', output: 'ERROR' }],
      };
      if (process.env.NODE_ENV !== 'production') payload.detail = error.message;
      trace('error', false);
      return res.status(500).json(payload);
    }
  }
});

app.post('/api/rag/analyze', ragAnalyzeRateLimit, async (req, res) => {
  const { question, mode, subjectId, chapterId, intentMode, history, persona } = req.body || {};
  if (!question || typeof question !== 'string') return res.status(400).json({ ok: false, error: 'question is required' });
  if (question.length > 2000) return res.status(413).json({ ok: false, error: 'question too long' });
  const moderation = moderateText(question);
  if (moderation.blocked) {
    recordAudit(req, 'rag:moderation', 'blocked');
    return res.status(400).json({ ok: false, blocked: true, moderation, error: 'Message blocked by moderation. Please rephrase as a study question.' });
  }
  try {
    const safeMode = ['socratic', 'board', 'competitive', 'eli5'].includes(mode) ? mode : 'board';
    const result = await runAgenticRag({
      question: question.trim(),
      mode: safeMode,
      persona,
      subjectId,
      chapterId,
      intentMode,
      history: Array.isArray(history) ? history : [],
    });
    const gated = applyValidationGate(result);
    if (!gated.validation.passed) recordAudit(req, 'rag:validation', 'denied');
    res.json(gated);
  } catch (error) {
    const safeIntent = intentMode === 'COMPETITIVE_BRIDGE' ? 'COMPETITIVE_BRIDGE' : 'BOARD_EXAM';
    const payload = {
      ok: false,
      error: 'RAG analysis failed',
      intentMode: safeIntent,
      analysis: null,
      graderVerdict: 'REWRITE_QUERY',
      answerLayers: null,
      visualAidVideo: null,
      pipelineStages: [{ node: 'query_analyzer', status: 'failed', output: 'ERROR' }],
    };
    if (process.env.NODE_ENV !== 'production') payload.detail = error.message;
    res.status(500).json(payload);
  }
});

// The product is guest-first (the SPA defaults to userId "guest"). Authenticated
// sessions may only touch their own progress; anonymous callers are limited to
// the shared guest bucket instead of arbitrary user ids.
function resolveUserId(req, requested) {
  if (req.session?.userId) return req.session.userId;
  if (!requested || requested === 'guest') return 'guest';
  return null;
}

app.post('/api/practice/start', (req, res) => {
  const { subjectId, chapterId, count, difficulty } = req.body || {};
  const result = startPractice({ subjectId: subjectId || 'mathematics', chapterId, count, difficulty });
  if (!result.ok) return res.status(422).json(result);
  res.json(result);
});

app.post('/api/practice/submit', async (req, res) => {
  const { sessionId, answers } = req.body || {};
  if (!sessionId) return res.status(400).json({ ok: false, error: 'sessionId is required' });
  const result = await submitSession({ sessionId, answers: answers || {} });
  if (!result.ok) return res.status(410).json(result);
  res.json(result);
});

app.post('/api/exam/generate', (req, res) => {
  const { subjectId, chapterIds, counts } = req.body || {};
  const result = startExam({ subjectId: subjectId || 'mathematics', chapterIds, counts });
  if (!result.ok) return res.status(422).json(result);
  res.json(result);
});

app.get('/api/exam/:paperId/key', async (req, res) => {
  const result = await getExamKey(String(req.params.paperId || ''));
  if (!result.ok) return res.status(410).json(result);
  res.json(result);
});

app.post('/api/exam/submit', async (req, res) => {
  const { paperId, answers, subjectiveMarks } = req.body || {};
  if (!paperId) return res.status(400).json({ ok: false, error: 'paperId is required' });
  const result = await submitSession({ sessionId: paperId, answers: answers || {}, subjectiveMarks: subjectiveMarks || {} });
  if (!result.ok) return res.status(410).json(result);
  res.json(result);
});

app.get('/api/plan', (req, res) => {
  res.json({ ok: true, plan: getPlan() });
});

app.get('/api/progress', async (req, res) => {
  const userId = resolveUserId(req, String(req.query.userId || ''));
  if (!userId) return res.status(403).json({ ok: false, error: 'Not allowed' });
  const progress = await getProgress(userId);
  res.json({ ok: true, progress });
});

app.put('/api/progress', async (req, res) => {
  const { userId: requestedUserId, ...patch } = req.body || {};
  const userId = resolveUserId(req, requestedUserId);
  if (!userId) return res.status(403).json({ ok: false, error: 'Not allowed' });
  const progress = await updateProgress(userId, patch);
  res.json({ ok: true, progress });
});

app.get('/api/sources', (req, res) => {
  res.json({ ok: true, sources });
});

/* ---- SPEC-16 Video lessons + Student Knowledge Hub for India ---- */

function publicVideo(pick, chapterId, chapter) {
  return {
    id: pick.id,
    provider: 'youtube',
    videoId: pick.id,
    title: pick.title || pick.validatedTitle || chapter.name,
    durationSec: Number(pick.durationSec) || 0,
    chapterId,
    channel: pick.channel || pick.validatedAuthor || 'Educational publisher',
    safe: true,
    verified: true,
    verifiedAt: pick.validatedAt || null,
    rating: null,
    summary: chapter.summary || '',
    validityScore: 1,
    url: pick.url || `https://www.youtube.com/watch?v=${pick.id}`,
  };
}

function buildVideoPayload(subjectId, chapterId) {
  const chapter = getChapter(subjectId, chapterId);
  if (!chapter) return null;
  const entry = getVideoEntry(subjectId, chapterId);
  const videos = (entry?.picks || []).map((pick) => publicVideo(pick, chapterId, chapter));
  return {
    chapter,
    entry,
    videos,
    video: videos[0] || null,
    validation: entry?.validation || null,
    hub: buildKnowledgeHub(subjectId, chapterId),
  };
}

app.get('/api/video/:subjectId/:chapterId', (req, res) => {
  const { subjectId, chapterId } = req.params;
  const payload = buildVideoPayload(subjectId, chapterId);
  if (!payload) return res.status(404).json({ ok: false, error: 'Chapter not found' });
  if (!payload.video) {
    return res.status(503).json({
      ok: false,
      error: 'No validated educational video is available for this chapter yet.',
      chapterId,
      subjectId,
      hub: payload.hub,
    });
  }
  res.json({
    ok: true,
    video: payload.video,
    videos: payload.videos,
    chapterId,
    subjectId,
    validation: payload.validation,
    gating: { requiredMastery: 80 },
    hub: payload.hub,
  });
});

app.get('/api/knowledge-hub/:subjectId/:chapterId', (req, res) => {
  const { subjectId, chapterId } = req.params;
  const payload = buildVideoPayload(subjectId, chapterId);
  if (!payload) return res.status(404).json({ ok: false, error: 'Chapter not found' });
  res.json({
    ok: true,
    hub: payload.hub,
    videos: payload.videos,
    video: payload.video,
    validation: payload.validation,
  });
});

app.get('/api/youtube/player-config', (req, res) => {
  res.json(getPlayerConfig());
});

app.get('/api/youtube/validate/:videoId', async (req, res) => {
  const result = await validateVideo(req.params.videoId);
  if (result.reason === 'invalid-id') {
    return res.status(400).json({ ...result, error: 'Invalid YouTube video id' });
  }
  res.json(result);
});

app.get('/api/youtube/search', async (req, res) => {
  const result = await searchVideos(req.query.q, { maxResults: req.query.limit });
  if (result.reason === 'invalid-query') {
    return res.status(400).json({ ...result, error: 'Query must be 2-120 characters' });
  }
  res.json(result);
});

app.post('/api/video/progress', async (req, res) => {
  const { userId: requestedUserId, chapterId, positionSec, durationSec, bookmarked } = req.body || {};
  const userId = resolveUserId(req, requestedUserId);
  if (!userId || !chapterId) return res.status(400).json({ ok: false, error: 'userId and chapterId required' });
  const current = await getProgress(userId);
  await updateProgress(userId, { videoProgress: { ...(current.videoProgress || {}), [chapterId]: { positionSec, durationSec, bookmarked: Boolean(bookmarked), updatedAt: new Date().toISOString() } } });
  res.json({ ok: true, saved: true });
});

/* ---- SPEC-18 Gamification (Engagement layer) ---- */
app.get('/api/gamify/badges', (req, res) => res.json({ ok: true, badges: getBadges() }));
app.get('/api/gamify/leaderboard', async (req, res) => res.json({ ok: true, leaderboard: await getLeaderboard(Number(req.query.limit) || 20) }));
app.post('/api/gamify/xp', async (req, res) => {
  const { userId: requestedUserId = 'guest', amount, reason } = req.body || {};
  const userId = resolveUserId(req, requestedUserId);
  if (!userId) return res.status(403).json({ ok: false, error: 'Not allowed' });
  if (!amount) return res.status(400).json({ ok: false, error: 'amount required' });
  const result = await awardXp(userId, Number(amount), reason || 'activity');
  res.json({ ok: true, ...result });
});

/* ---- SPEC-19 Parent dashboard (Engagement layer) ---- */
app.get('/api/parent/:childUserId', (req, res) => res.json({ ok: true, parent: getParentView(req.params.childUserId) }));
app.post('/api/parent/link', (req, res) => res.json({ ok: true, ...linkParent(req.body.childUserId) }));

/* ---- SPEC-17 Adaptive practice (Engagement layer) - difficulty hint ---- */
app.post('/api/practice/adaptive', (req, res) => {
  const { subjectId = 'mathematics', chapterId, count = 10, currentDifficulty = 'simple', accuracy } = req.body || {};
  let difficulty = currentDifficulty;
  if (accuracy !== undefined) {
    if (accuracy >= 0.8 && currentDifficulty === 'simple') difficulty = 'medium';
    else if (accuracy >= 0.8 && currentDifficulty === 'medium') difficulty = 'complex';
    else if (accuracy < 0.5 && currentDifficulty === 'medium') difficulty = 'simple';
    else if (accuracy < 0.5 && currentDifficulty === 'complex') difficulty = 'medium';
  }
  const result = startPractice({ subjectId, chapterId, count, difficulty });
  if (!result.ok) return res.status(422).json(result);
  res.json({ ok: true, ...result, adaptive: { difficulty, accuracy } });
});

/* ---- SPEC-32 Deterministic ITS slice (Mathematics -> Real Numbers only) ---- */
function itsRequestUserId(req) {
  const requested = req.body?.userId ?? req.query?.userId;
  return resolveUserId(req, requested ? String(requested) : '') || 'guest';
}

app.get('/api/its/state', async (req, res) => {
  res.json(await itsState({ userId: itsRequestUserId(req) }));
});

app.post('/api/its/ask', async (req, res) => {
  const body = req.body || {};
  const question = String(body.question || '').trim();
  if (!question) return res.status(400).json({ ok: false, error: 'question is required' });
  if (question.length > 2000) return res.status(413).json({ ok: false, error: 'question too long' });
  const moderation = moderateText(question);
  if (moderation.blocked) return res.status(400).json({ ok: false, blocked: true, moderation, error: 'Message blocked by moderation. Please rephrase as a study question.' });
  const history = Array.isArray(body.history) ? body.history.slice(-12) : [];
  const startedAt = performance.now();
  const response = await itsAsk({
    userId: itsRequestUserId(req),
    question,
    history,
    conceptId: body.conceptId ? String(body.conceptId) : null,
    questionId: body.questionId ? String(body.questionId) : null,
    selected: Number.isInteger(body.selected) ? body.selected : null,
    hintLevel: Number(body.hintLevel) || 1,
  });
  res.setHeader('X-Cache', response.cache?.hit ? 'HIT' : 'MISS');
  res.setHeader('X-ITS-Cache-Backend', response.cache?.backend || 'unknown');
  res.setHeader('X-Response-Time', `${Math.max(0, Math.round(performance.now() - startedAt))}ms`);
  res.json(response);
});

app.post('/api/its/attempt', async (req, res) => {
  const body = req.body || {};
  if (!body.conceptId) return res.status(400).json({ ok: false, error: 'conceptId is required' });
  const response = await itsAttempt({
    userId: itsRequestUserId(req),
    conceptId: String(body.conceptId),
    questionId: body.questionId ? String(body.questionId) : null,
    correct: Boolean(body.correct),
    hintUsed: Boolean(body.hintUsed),
    misconception: body.misconception ? String(body.misconception) : '',
    question: body.question ? String(body.question) : '',
    selected: Number.isInteger(body.selected) ? body.selected : null,
    correctIndex: Number.isInteger(body.correctIndex) ? body.correctIndex : null,
    explanation: body.explanation ? String(body.explanation) : '',
    wrongExplanation: body.wrongExplanation ? String(body.wrongExplanation) : '',
  });
  res.json(response);
});

app.get('/api/its/quiz', async (req, res) => {
  const count = Math.min(Math.max(Number(req.query.count) || 5, 1), 20);
  res.json(await itsQuiz({ userId: itsRequestUserId(req), count }));
});

app.post('/api/its/quiz/submit', async (req, res) => {
  const body = req.body || {};
  const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
  const questionIds = Array.isArray(body.questionIds) ? body.questionIds.map(String) : [];
  res.json(await itsSubmitQuiz({ userId: itsRequestUserId(req), answers, questionIds }));
});

app.get('/api/its/revision', async (req, res) => {
  res.json(await itsRevision({ userId: itsRequestUserId(req) }));
});

app.get('/api/its/examples', (req, res) => {
  res.json(itsExamples({ conceptId: req.query.conceptId ? String(req.query.conceptId) : '', query: req.query.q ? String(req.query.q) : '' }));
});

app.get('/api/its/flashcards', async (req, res) => {
  res.json(await itsFlashcards({ userId: itsRequestUserId(req) }));
});

app.get('/api/its/skill-map', async (req, res) => {
  res.json(await itsSkillMap({ userId: itsRequestUserId(req) }));
});

app.get('/api/its/eval', (req, res) => {
  res.json(itsEval());
});

/* ---- OKF metadata alignment ---- */
app.get('/api/okf/stats', (req, res) => {
  const mm = getMultimodelRag();
  const stats = mm.stats();
  const okfStats = okfIndex.stats();
  res.json({ ok: true, ...stats, ...okfStats, okf: stats.okf });
});
app.get('/api/okf/topics', (req, res) => {
  const { tags } = req.query;
  const tagList = tags ? String(tags).split(',').filter(Boolean) : [];
  const topics = tagList.length ? okfIndex.topicsForTags(tagList) : [...okfIndex.topics.values()];
  const okfStats = okfIndex.stats();
  res.json({
    ok: true,
    okfVersion: OKF_VERSION,
    syllabusOkfFormat: okfStats.syllabusFormat,
    textbookOkfVersion: okfStats.textbookOkfVersion,
    textbookChapters: okfStats.textbookChapters,
    topics,
  });
});

/* ---- Multimodel RAG search ---- */
app.get('/api/search/multimodel', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ ok: true, query: '', results: [], diagnostics: null });
  const mm = getMultimodelRag();
  const out = await mm.search(q, {
    subjectId: req.query.subjectId,
    chapterId: req.query.chapterId,
    limit: Number(req.query.limit) || 10,
    difficulty: req.query.difficulty || undefined,
    tags: req.query.tags ? String(req.query.tags).split(',') : undefined,
    board: req.query.board || 'CBSE',
    class: req.query.class || 'X',
    academicYear: req.query.academicYear || '2026-27',
  });
  res.json(out);
});

/* ---- SPEC-23 Learning Aids ---- */
// Static segments must be registered before :subjectId/:chapterId, otherwise
// /group/:group is swallowed as subjectId='group'.
app.get('/api/learning-aids/ids', (req, res) => {
  res.json({ ok: true, aidIds: getAllAidIds(), aidLabels: AID_LABELS, aidGroups: getAidGroups(), agentSpecs: getAgentSpecs() });
});
app.get('/api/learning-aids/group/:group', (req, res) => {
  const { group } = req.params;
  const aids = getAllAidIds().filter((id) => getAidGroup(id) === group);
  res.json({ ok: true, group, aids });
});
app.post('/api/learning-aids/ask', learningAidsAskRateLimit, async (req, res) => {
  const body = req.body || {};
  const question = String(body.question || '').trim();
  if (!question) return res.status(400).json({ ok: false, error: 'question is required' });
  if (question.length > 2000) return res.status(413).json({ ok: false, error: 'question too long' });
  const moderation = moderateText(question);
  if (moderation.blocked) {
    recordAudit(req, 'learning-aid:ask:moderation', 'blocked');
    return res.status(400).json({ ok: false, blocked: true, moderation, error: 'Message blocked by moderation. Please rephrase as a study question.' });
  }
  const history = Array.isArray(body.history) ? body.history : [];
  const cacheable = history.length === 0;
  const cacheKey = tutorCacheKey({
    question,
    mode: `learning-aid:${String(body.aidId || 'tutormode')}`,
    subjectId: String(body.subjectId || 'mathematics'),
    chapterId: String(body.chapterId || 'real-numbers'),
    persona: String(body.persona || 'student'),
  });
  if (cacheable) {
    const hit = await tutorCache.get(cacheKey);
    if (hit) {
      recordAudit(req, 'learning-aid:ask', 'cache-hit');
      return res.json(hit);
    }
  }
  const quota = tutorQuota.consume(identityKey(req));
  if (!quota.allowed) {
    recordAudit(req, 'learning-aid:ask:quota', 'denied');
    res.setHeader('Retry-After', Math.ceil((quota.resetAt - Date.now()) / 1000));
    return res.status(429).json({
      ok: false,
      error: 'Daily tutor quota reached. Try again later.',
      quota: { limit: tutorQuota.snapshot().limit, remaining: 0, resetAt: new Date(quota.resetAt).toISOString() },
    });
  }
  try {
    const answer = await answerLearningAidQuestion({
      subjectId: String(body.subjectId || 'mathematics'),
      chapterId: String(body.chapterId || 'real-numbers'),
      aidId: String(body.aidId || 'tutormode'),
      question,
      persona: String(body.persona || 'student'),
      history,
    });
    if (!answer.ok) recordAudit(req, 'learning-aid:ask:validation', 'denied');
    else {
      recordAudit(req, 'learning-aid:ask', 'allowed');
      if (cacheable) await tutorCache.set(cacheKey, answer);
    }
    return res.json(answer);
  } catch {
    recordAudit(req, 'learning-aid:ask', 'error');
    return res.status(500).json({ ok: false, error: 'Unable to answer this question right now.' });
  }
});
app.post('/api/learning-aids/ask/stream', learningAidsAskRateLimit, async (req, res) => {
  const body = req.body || {};
  const question = String(body.question || '').trim();
  if (!question) return res.status(400).json({ ok: false, error: 'question is required' });
  if (question.length > 2000) return res.status(413).json({ ok: false, error: 'question too long' });
  const moderation = moderateText(question);
  if (moderation.blocked) {
    recordAudit(req, 'learning-aid:ask:moderation', 'blocked');
    return res.status(400).json({ ok: false, blocked: true, moderation, error: 'Message blocked by moderation. Please rephrase as a study question.' });
  }
  const history = Array.isArray(body.history) ? body.history : [];
  const cacheable = history.length === 0;
  const cacheKey = tutorCacheKey({
    question,
    mode: `learning-aid:${String(body.aidId || 'tutormode')}`,
    subjectId: String(body.subjectId || 'mathematics'),
    chapterId: String(body.chapterId || 'real-numbers'),
    persona: String(body.persona || 'student'),
  });
  let cachedAnswer = null;
  if (cacheable) {
    cachedAnswer = await tutorCache.get(cacheKey);
    if (cachedAnswer) recordAudit(req, 'learning-aid:ask', 'cache-hit');
  }
  if (!cachedAnswer) {
    const quota = tutorQuota.consume(identityKey(req));
    if (!quota.allowed) {
      recordAudit(req, 'learning-aid:ask:quota', 'denied');
      res.setHeader('Retry-After', Math.ceil((quota.resetAt - Date.now()) / 1000));
      return res.status(429).json({
        ok: false,
        error: 'Daily tutor quota reached. Try again later.',
        quota: { limit: tutorQuota.snapshot().limit, remaining: 0, resetAt: new Date(quota.resetAt).toISOString() },
      });
    }
  }
  try {
    const answer = await streamLearningAidAnswer({ res, body: { ...body, question, history }, cachedAnswer });
    if (answer) {
      if (!answer.ok) recordAudit(req, 'learning-aid:ask:validation', 'denied');
      else if (!cachedAnswer) {
        recordAudit(req, 'learning-aid:ask', 'allowed');
        if (cacheable) await tutorCache.set(cacheKey, answer);
      }
    }
    return answer;
  } catch {
    recordAudit(req, 'learning-aid:ask', 'error');
    if (!res.headersSent) return res.status(500).json({ ok: false, error: 'Unable to answer this question right now.' });
    return res.end();
  }
});
app.get('/api/learning-aids/checkpoints', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  try {
    const checkpoints = await listCheckpointsAsync({ kind: req.query.kind ? String(req.query.kind) : undefined, limit });
    res.json({ ok: true, checkpoints });
  } catch {
    res.status(500).json({ ok: false, error: 'Unable to list checkpoints' });
  }
});
app.get('/api/learning-aids/checkpoints/:id', async (req, res) => {
  try {
    const checkpoint = await checkpointSnapshotAsync(req.params.id);
    if (!checkpoint) return res.status(404).json({ ok: false, error: 'Checkpoint not found' });
    return res.json({ ok: true, checkpoint });
  } catch {
    return res.status(500).json({ ok: false, error: 'Unable to load checkpoint' });
  }
});

app.get('/api/learning-aids/:subjectId/:chapterId', async (req, res) => {
  const { subjectId, chapterId } = req.params;
  // Shared context: proficiency + history personalize ELI default level,
  // QuizMe adaptive target and LearningPath completion. Guests get defaults.
  // persona/topic/mode select the learning-aid lens and focus.
  let progress = null;
  try {
    const userId = resolveUserId(req, String(req.query.userId || '')) || 'guest';
    progress = await getProgress(userId);
  } catch { progress = null; }
  const aids = getLearningAids(subjectId, chapterId, {
    progress,
    persona: String(req.query.persona || ''),
    topic: String(req.query.topic || ''),
    mode: String(req.query.mode || ''),
  });
  res.json({ ok: true, ...aids });
});

app.get('/api/graph/:subjectId/:chapterId', (req, res) => {
  const chapter = getChapter(req.params.subjectId, req.params.chapterId);
  if (!chapter) return res.status(404).json({ ok: false, error: 'Chapter not found' });
  res.json({ ok: true, graph: getConceptGraph(req.params.subjectId, req.params.chapterId) });
});

app.get('/api/library', (req, res) => {
  const formulas = [];
  const shortcuts = [];
  const flashcards = [];
  for (const subject of subjects) {
    for (const chapter of subject.chapters) {
      const lesson = getLesson(subject.id, chapter.id);
      if (!lesson) continue;
      for (const theorem of lesson.theorems || []) {
        if (!theorem.statement) continue;
        formulas.push({ id: `${subject.id}:${chapter.id}:${theorem.name}`, subjectId: subject.id, subjectName: subject.name, chapterId: chapter.id, chapterName: chapter.name, name: theorem.name, statement: theorem.statement, example: theorem.examples?.[0]?.problem || '' });
      }
      for (const shortcut of lesson.vedic_math_shortcuts || []) {
        shortcuts.push({ id: `${subject.id}:${chapter.id}:shortcut:${shortcuts.length}`, subjectId: subject.id, chapterId: chapter.id, chapterName: chapter.name, ...shortcut });
      }
      for (const [difficulty, list] of Object.entries(lesson.quizzes || {})) {
        if (!Array.isArray(list)) continue;
        list.slice(0, 4).forEach((q) => flashcards.push({ id: q.id || `${chapter.id}-${flashcards.length}`, subjectId: subject.id, chapterId: chapter.id, chapterName: chapter.name, difficulty, front: q.question, back: q.explanation?.correct || '', options: q.options, correct: q.correct }));
      }
    }
  }
  res.json({ ok: true, formulas, shortcuts, flashcards });
});

const PUBLIC = path.join(__dirname, 'public');
if (fs.existsSync(PUBLIC)) {
  app.use(express.static(PUBLIC, {
    maxAge: process.env.NODE_ENV === 'production' ? '7d' : 0,
    etag: true,
    // index.html must never be long-cached: a stale shell references hashed
    // chunks that no longer exist after a deploy (blank page on back-nav).
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    // Asset-like misses are real 404s. Serving index.html for a missing .js
    // chunk makes dynamic import() fail with a MIME error instead of a
    // recoverable load error.
    if (path.extname(req.path)) return res.status(404).json({ ok: false, error: 'Asset not found' });
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(PUBLIC, 'index.html'));
  });
}

app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'API route not found' }));

app.use((err, req, res, next) => {
  console.error('[api]', err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ ok: false, error: err.message || 'Internal server error' });
});

// Redis is opt-in via REDIS_URL (local Docker stack / paid Render KV):
// fire-and-forget so the lazy redis import (~seconds on Windows) never
// blocks boot; the hybrid cache falls back to memory until connected.
// Render free tier has no Redis service — unset REDIS_URL keeps memory.
if (process.env.REDIS_URL) {
  void initRedis({ url: process.env.REDIS_URL })
    .then(() => console.log('[redis] connected for session store + tutor cache (L2)'))
    .catch((err) => console.warn('[redis] unavailable, memory fallback:', err.message));
}

app.listen(PORT, () => {
  console.log(`ClassX Platform API on http://0.0.0.0:${PORT}`);
  console.log(`curriculum: ${getStats().chapters} chapters � ${getStats().questions} questions � ${ragStats().chunks} RAG chunks`);
  // Background RAG warmup (opt out with RAG_WARMUP=false): build the index
  // once shortly after boot so the first student search/tutor does not pay
  // the ~15s cold build. Health stays lazy/fast until the build finishes;
  // the build itself is synchronous CPU work, hence the post-listen delay.
  if (process.env.RAG_WARMUP !== 'false') {
    const timer = setTimeout(() => {
      try {
        getIndex().search('real numbers');
        console.log('[rag] index warmed in background');
        if (process.env.QDRANT_URL) {
          const mm = getMultimodelRag();
          void mm.scheduleQdrantSync().then((out) => {
            if (out) console.log(`[qdrant] ${out.skipped ? 'collection in sync' : 'synced'} (${out.points} chunks)`);
            else if (mm.qdrantSyncError) console.warn('[qdrant] unavailable, using in-memory RAG:', mm.qdrantSyncError);
          });
        }
      } catch (err) {
        console.warn('[rag] background warmup failed:', err.message);
      }
    }, 2000);
    timer.unref?.();
  }
});
