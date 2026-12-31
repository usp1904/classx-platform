function normalized(value) {
  let out = String(value || '');
  if (!out) return '';
  if (out.includes("'") || out.includes('\u2019')) out = out.replace(/['\u2019]/g, '');
  out = out.trim();
  return out === out.toLowerCase() ? out : out.toLowerCase();
}

export function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[b.length];
}

export function isFuzzyTermMatch(left, right) {
  const a = normalized(left);
  const b = normalized(right);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length < 4 || b.length < 4 || a[0] !== b[0]) return false;
  const limit = Math.max(a.length, b.length) >= 7 ? 2 : 1;
  if (Math.abs(a.length - b.length) > limit) return false;
  return levenshteinDistance(a, b) <= limit;
}

export function findClosestVocabularyTerm(term, vocabulary) {
  const value = normalized(term);
  if (!value || !vocabulary) return null;
  if (typeof vocabulary.has === 'function' && vocabulary.has(value)) return value;
  let best = null;
  let bestDistance = Infinity;
  const candidates = vocabulary instanceof Map ? vocabulary.keys() : vocabulary;
  for (const raw of candidates) {
    const candidate = normalized(raw);
    if (!candidate) continue;
    // Require a shared 2-letter prefix: distance-only neighbours sharing a
    // single first letter are usually different words (steepness ->
    // sleepiness, beaker -> breaker), not misspellings of the query term.
    if (candidate[0] !== value[0] || candidate[1] !== value[1]) continue;
    if (!isFuzzyTermMatch(value, candidate)) continue;
    const distance = levenshteinDistance(value, candidate);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}
