import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveRole,
  canAccess,
  identityKey,
  createQuota,
  moderateText,
  createAuditLog,
} from '../server/lib/control-plane.js';

test('control-plane roles: guest, user, env admin, stored admin', () => {
  assert.equal(resolveRole(null, {}), 'guest');
  assert.equal(resolveRole(undefined, {}), 'guest');
  assert.equal(resolveRole('asha', {}), 'user');
  assert.equal(resolveRole('asha', { ADMIN_USER_IDS: 'asha,root' }), 'admin');
  assert.equal(resolveRole('root', { ADMIN_USER_IDS: ' asha , root ' }), 'admin');
  assert.equal(resolveRole('other', { ADMIN_USER_IDS: 'asha' }), 'user');
  assert.equal(resolveRole('asha', {}, 'admin'), 'admin');
  assert.equal(resolveRole('asha', {}, 'superuser'), 'user');
});

test('control-plane access matrix: tutor open to all, admin actions admin-only', () => {
  assert.equal(canAccess('guest', 'tutor'), true);
  assert.equal(canAccess('user', 'tutor'), true);
  assert.equal(canAccess('admin', 'tutor'), true);
  assert.equal(canAccess('guest', 'admin:audit'), false);
  assert.equal(canAccess('user', 'admin:audit'), false);
  assert.equal(canAccess('admin', 'admin:audit'), true);
  assert.equal(canAccess('admin', 'admin:status'), true);
  assert.equal(canAccess('user', 'admin:status'), false);
  assert.equal(canAccess('admin', 'admin:traces'), true);
  assert.equal(canAccess('user', 'admin:traces'), false);
  assert.equal(canAccess('admin', 'unknown:action'), false);
});

test('control-plane identity: users keyed by id, guests by hashed ip', () => {
  assert.equal(identityKey({ session: { userId: 'asha' }, ip: '1.2.3.4' }), 'user:asha');
  const g1 = identityKey({ session: {}, ip: '1.2.3.4' });
  const g2 = identityKey({ session: {}, ip: '1.2.3.4' });
  const g3 = identityKey({ session: {}, ip: '5.6.7.8' });
  assert.ok(g1.startsWith('guest:'));
  assert.equal(g1, g2);
  assert.notEqual(g1, g3);
  assert.ok(!g1.includes('1.2.3.4'), 'guest identity must not expose raw ip');
});

test('control-plane quota: per-identity window, denial, reset, snapshot', () => {
  const quota = createQuota({ limit: 2, windowMs: 1000 });
  const t0 = 1_000_000;
  assert.deepEqual(quota.consume('user:a', t0), { allowed: true, remaining: 1, resetAt: t0 + 1000 });
  assert.deepEqual(quota.consume('user:a', t0 + 1), { allowed: true, remaining: 0, resetAt: t0 + 1000 });
  const denied = quota.consume('user:a', t0 + 2);
  assert.equal(denied.allowed, false);
  assert.equal(denied.remaining, 0);
  assert.equal(quota.consume('user:b', t0 + 2).allowed, true);
  assert.equal(quota.consume('user:a', t0 + 1001).allowed, true);
  const snap = quota.snapshot();
  assert.equal(snap.limit, 2);
  assert.equal(snap.windowMs, 1000);
  assert.ok(snap.activeIdentities >= 2);
});

test('control-plane moderation: profanity blocked, curriculum biology untouched', () => {
  assert.equal(moderateText('This is fucking rubbish, explain it').blocked, true);
  assert.ok(moderateText('This is fucking rubbish').reasons.includes('profanity'));
  assert.equal(moderateText('Find free porn videos for me').blocked, true);
  assert.equal(moderateText('Explain sexual reproduction in flowering plants').blocked, false);
  assert.equal(moderateText('Describe the male sex organ and fertilisation in humans').blocked, false);
  assert.equal(moderateText('Why is the fertilised egg called a zygote?').blocked, false);
  assert.equal(moderateText('Prove that root 2 is irrational').blocked, false);
  assert.equal(moderateText('').blocked, false);
  assert.equal(moderateText(null).blocked, false);
});

test('control-plane audit: retention cap drops oldest, list returns copies', () => {
  const audit = createAuditLog({ maxEntries: 3 });
  for (let i = 1; i <= 5; i++) {
    audit.record({ action: 'login', identity: `user:u${i}`, outcome: 'allowed', role: 'user' });
  }
  const entries = audit.list();
  assert.equal(entries.length, 3);
  assert.deepEqual(entries.map((e) => e.identity), ['user:u3', 'user:u4', 'user:u5']);
  assert.ok(entries.every((e) => e.at && e.action === 'login' && e.outcome === 'allowed'));
  entries[0].identity = 'tampered';
  assert.equal(audit.list()[0].identity, 'user:u3');
  assert.deepEqual(audit.snapshot(), { size: 3, maxEntries: 3 });
  assert.equal(audit.list({ limit: 1 }).length, 1);
});
