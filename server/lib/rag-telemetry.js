const MAX_SAMPLES = 200;
const samples = [];

function numberOrZero(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index] * 100) / 100;
}

function average(values) {
  if (!values.length) return 0;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100;
}

export function recordRagMetric({
  latencyMs = 0,
  candidates = 0,
  topScore = 0,
  engine = 'unknown',
  answerable = true,
  claimDrops = 0,
  alignmentCoverage = null,
} = {}) {
  const coverage = Number(alignmentCoverage);
  const sample = {
    latencyMs: Math.max(0, numberOrZero(latencyMs)),
    candidates: Math.max(0, numberOrZero(candidates)),
    topScore: Math.min(1, Math.max(0, numberOrZero(topScore))),
    engine: String(engine || 'unknown').slice(0, 64),
    answerable: answerable !== false,
    claimDrops: Math.max(0, numberOrZero(claimDrops)),
    alignmentCoverage: alignmentCoverage === null || alignmentCoverage === undefined || !Number.isFinite(coverage)
      ? null
      : Math.min(1, Math.max(0, coverage)),
    at: Date.now(),
  };
  samples.push(sample);
  if (samples.length > MAX_SAMPLES) samples.splice(0, samples.length - MAX_SAMPLES);
  return sample;
}

export function ragMetricsSnapshot() {
  if (!samples.length) {
    return {
      status: 'not-run',
      window: MAX_SAMPLES,
      samples: 0,
      endpoint: '/api/health',
    };
  }

  const latencies = samples.map((sample) => sample.latencyMs);
  const candidates = samples.map((sample) => sample.candidates);
  const scores = samples.map((sample) => sample.topScore);
  const engines = samples.reduce((counts, sample) => {
    counts[sample.engine] = (counts[sample.engine] || 0) + 1;
    return counts;
  }, {});
  const alignments = samples.map((sample) => sample.alignmentCoverage).filter((value) => value !== null && value !== undefined);

  return {
    status: 'ok',
    window: MAX_SAMPLES,
    samples: samples.length,
    avgLatencyMs: average(latencies),
    p95LatencyMs: percentile(latencies, 95),
    avgCandidates: average(candidates),
    avgTopScore: average(scores),
    answerRate: Math.round((samples.filter((sample) => sample.answerable).length / samples.length) * 1000) / 1000,
    claimDrops: samples.reduce((sum, sample) => sum + sample.claimDrops, 0),
    avgAlignmentCoverage: average(alignments),
    alignmentSamples: alignments.length,
    engines,
    lastSampleAt: new Date(samples[samples.length - 1].at).toISOString(),
    endpoint: '/api/health',
  };
}

export function resetRagMetrics() {
  samples.length = 0;
}

// Per-query trace ring (admin-only surface): whitelisted fields only —
// caller passes a hashed question key, never raw text or IPs.
const MAX_TRACES = 100;
const traces = [];

export function recordRagTrace({
  questionHash = '',
  latencyMs = 0,
  candidates = 0,
  topScore = 0,
  engine = 'unknown',
  outcome = '',
  validationPassed = null,
  sourceCount = 0,
} = {}) {
  const entry = {
    at: new Date().toISOString(),
    questionHash: String(questionHash || '').slice(0, 32),
    latencyMs: Math.max(0, numberOrZero(latencyMs)),
    candidates: Math.max(0, numberOrZero(candidates)),
    topScore: Math.min(1, Math.max(0, numberOrZero(topScore))),
    engine: String(engine || 'unknown').slice(0, 64),
    outcome: String(outcome || '').slice(0, 32),
    validationPassed: validationPassed === null || validationPassed === undefined ? null : Boolean(validationPassed),
    sourceCount: Math.max(0, numberOrZero(sourceCount)),
  };
  traces.push(entry);
  if (traces.length > MAX_TRACES) traces.splice(0, traces.length - MAX_TRACES);
  return { ...entry };
}

export function ragTracesSnapshot({ limit } = {}) {
  if (!traces.length) {
    return { status: 'not-run', window: MAX_TRACES, traces: [] };
  }
  const n = Number(limit);
  const slice = Number.isFinite(n) && n > 0 ? traces.slice(-Math.floor(n)) : traces;
  return { status: 'ok', window: MAX_TRACES, traces: slice.map((t) => ({ ...t })) };
}

export function resetRagTraces() {
  traces.length = 0;
}
