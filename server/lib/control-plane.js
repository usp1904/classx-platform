/**
 * Phase 7 control plane (INSTRUCTIONS.md §10): identity-scoped quotas,
 * roles, moderation and audit retention for the single-deployment app.
 *
 * Tenant model: one deployment tenant; identities are guest (hashed IP),
 * authenticated users, and admins. Authenticated users stay pinned to their
 * own session identity (existing guest-first routes already enforce this);
 * the controls here add per-identity quota, role-gated admin actions,
 * input moderation, and a capped audit trail. SaaS multi-tenancy, KMS and
 * external moderation providers are out of scope for this deployment.
 */
import { createHash } from 'node:crypto';

export const ROLES = ['guest', 'user', 'admin'];

function adminIdsFromEnv(env) {
  const raw = env?.ADMIN_USER_IDS || '';
  return new Set(String(raw).split(',').map((s) => s.trim()).filter(Boolean));
}

export function resolveRole(userId, env = process.env, storedRole) {
  if (!userId) return 'guest';
  if (storedRole === 'admin') return 'admin';
  if (adminIdsFromEnv(env).has(userId)) return 'admin';
  return 'user';
}

const ACCESS_MATRIX = {
  tutor: ['guest', 'user', 'admin'],
  'admin:status': ['admin'],
  'admin:audit': ['admin'],
  'admin:traces': ['admin'],
};

export function canAccess(role, action) {
  const allowed = ACCESS_MATRIX[action];
  return Boolean(allowed && allowed.includes(role));
}

function hash(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 16);
}

export function identityKey(req) {
  const userId = req?.session?.userId;
  if (userId) return `user:${userId}`;
  return `guest:${hash(req?.ip || 'unknown')}`;
}

export function createQuota({ limit, windowMs }) {
  const buckets = new Map();
  return {
    consume(key, now = Date.now()) {
      if (buckets.size > 10000) buckets.clear();
      let entry = buckets.get(key);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        buckets.set(key, entry);
      }
      if (entry.count >= limit) {
        return { allowed: false, remaining: 0, resetAt: entry.resetAt };
      }
      entry.count += 1;
      return { allowed: true, remaining: limit - entry.count, resetAt: entry.resetAt };
    },
    snapshot() {
      return { limit, windowMs, activeIdentities: buckets.size };
    },
  };
}

// Narrow profanity/obscene list: explicit swear and pornography terms only.
// Curriculum vocabulary (sexual reproduction, sex organs, fertilisation)
// must never match, so plain "sex" is deliberately not listed.
const MODERATION_PATTERNS = [
  { reason: 'profanity', pattern: /\b(fuck|fucker|fucking|motherfucker|shit|shitty|bitch|bastard|whore|asshole)\b/i },
  { reason: 'profanity', pattern: /\b(porn|pornography|pornographic|xxx)\b/i },
];

export function moderateText(text) {
  const reasons = [];
  if (typeof text === 'string' && text) {
    for (const { reason, pattern } of MODERATION_PATTERNS) {
      if (pattern.test(text) && !reasons.includes(reason)) reasons.push(reason);
    }
  }
  return { blocked: reasons.length > 0, reasons };
}

export function createAuditLog({ maxEntries = 500 } = {}) {
  const cap = Math.max(1, Math.floor(maxEntries) || 500);
  const entries = [];
  return {
    record({ action, identity, outcome, role }) {
      entries.push({
        at: new Date().toISOString(),
        action: String(action || ''),
        identity: String(identity || ''),
        outcome: String(outcome || ''),
        role: String(role || ''),
      });
      while (entries.length > cap) entries.shift();
    },
    list({ limit } = {}) {
      const slice = Number(limit) > 0 ? entries.slice(-Number(limit)) : entries;
      return slice.map((e) => ({ ...e }));
    },
    snapshot() {
      return { size: entries.length, maxEntries: cap };
    },
  };
}
