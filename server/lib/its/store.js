// Learner-state persistence for the deterministic ITS slice.
// Reuses session-store (Redis when configured, in-process memory otherwise).
import { sessionGet, sessionSet } from '../session-store.js';
import { emptyLearnerState } from './mastery.js';

function itsKey(userId) {
  return `classx:its:${userId || 'guest'}`;
}

export async function getItsLearnerState(userId = 'guest') {
  const id = String(userId || 'guest').slice(0, 80);
  const stored = await sessionGet(itsKey(id));
  if (stored && typeof stored === 'object') return { ...emptyLearnerState(id), ...stored, userId: id };
  return emptyLearnerState(id);
}

export async function saveItsLearnerState(userId = 'guest', state) {
  const id = String(userId || 'guest').slice(0, 80);
  const next = { ...emptyLearnerState(id), ...(state || {}), userId: id };
  await sessionSet(itsKey(id), next, 0);
  return next;
}

export function itsLearnerKey(userId = 'guest') {
  return itsKey(userId);
}
