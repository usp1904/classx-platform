/**
 * Fast pre-share validation for tutor responses (Phase 7 follow-up):
 * a response is only shared with the client when it passes BOTH checks —
 * (1) every cited source is among the chunks the pipeline actually used
 * (sources ⊆ retrieval.usedChunkIds), and (2) an ok response carries
 * answer layers and does not claim success while blocked. All checks are
 * synchronous set membership tests (microseconds); failures are withheld
 * (ok:false, sources filtered to the verified subset, layers dropped)
 * instead of being shared. Honest refusals (ok:false) pass unchanged.
 */
import { createHash } from 'node:crypto';

export function validateTutorResponse(result) {
  const reasons = [];
  if (!result || typeof result !== 'object') {
    return { passed: false, reasons: ['invalid_result'], filteredSources: [] };
  }
  const sources = Array.isArray(result.sources) ? result.sources : [];
  const used = result.retrieval?.usedChunkIds;
  let filteredSources = sources;
  if (sources.length) {
    if (!Array.isArray(used)) {
      reasons.push('citation_mismatch');
      filteredSources = [];
    } else {
      const usedSet = new Set(used);
      filteredSources = sources.filter((s) => s && typeof s.chunkId === 'string' && usedSet.has(s.chunkId));
      if (filteredSources.length !== sources.length) reasons.push('citation_mismatch');
    }
  }
  if (result.ok) {
    const layers = result.answerLayers;
    const hasLayers = layers && typeof layers === 'object' && Object.keys(layers).length > 0;
    if (!hasLayers) reasons.push('missing_layers');
    if (result.retrieval?.blocked === true || result.provider?.mode === 'security-guard') {
      reasons.push('blocked_claims_ok');
    }
  }
  return { passed: reasons.length === 0, reasons, filteredSources };
}

export function applyValidationGate(result) {
  const validation = validateTutorResponse(result);
  if (validation.passed) {
    return { ...result, validation: { passed: true, checks: ['citation_subset', 'layers_present', 'blocked_coherent'] } };
  }
  return {
    ...result,
    ok: false,
    error: result?.error || 'Response failed validation and was withheld. Please rephrase your question.',
    answerLayers: null,
    sources: validation.filteredSources,
    validation: { passed: false, reasons: validation.reasons },
  };
}

function clone(value) {
  return value === undefined ? value : structuredClone(value);
}

export function createTutorCache({ ttlMs = 60000, maxEntries = 200 } = {}) {
  const entries = new Map();
  return {
    get(key, now = Date.now()) {
      const entry = entries.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= now) {
        entries.delete(key);
        return null;
      }
      return clone(entry.value);
    },
    set(key, value, now = Date.now()) {
      entries.set(key, { value: clone(value), expiresAt: now + ttlMs });
      while (entries.size > maxEntries) {
        entries.delete(entries.keys().next().value);
      }
    },
    snapshot() {
      return { size: entries.size, ttlMs, maxEntries };
    },
  };
}

export function tutorCacheKey({ question, mode, subjectId, chapterId, persona }) {
  const normalized = String(question || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const payload = JSON.stringify([normalized, mode || '', subjectId || '', chapterId || '', persona ? JSON.stringify(persona) : '']);
  return createHash('sha256').update(payload).digest('hex');
}
