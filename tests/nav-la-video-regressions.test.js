import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getAllAidIds, getAidGroups } from '../server/lib/learning-aids.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function setupBrowserEnv() {
  if (!globalThis.localStorage) {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    };
  }
  if (!globalThis.window) {
    globalThis.window = { localStorage: globalThis.localStorage, dispatchEvent: () => true, addEventListener: () => {} };
  }
}
setupBrowserEnv();

async function withServer(fn) {
  const port = 18000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), NODE_ENV: 'production', RAG_WARMUP: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    const deadline = Date.now() + 30000;
    for (;;) {
      try {
        const r = await fetch(`${base}/api/health`);
        if (r.ok) break;
      } catch { /* not up yet */ }
      if (Date.now() > deadline) throw new Error('server did not start');
      await new Promise((r) => setTimeout(r, 250));
    }
    return await fn(base);
  } finally {
    child.kill();
  }
}

test('regressions: learning-aids group endpoint is not shadowed by chapter route', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/learning-aids/group/quickrevise`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.group, 'quickrevise');
    assert.deepEqual(body.aids, getAidGroups().quickrevise);
  });
});

test('regressions: missing static chunk returns 404, not SPA HTML', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/assets/definitely-missing-chunk-000.js`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') || '', /json/);
    const page = await fetch(`${base}/learning-aids/mathematics/real-numbers`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type') || '', /html/);
  });
});

test('regressions: index.html is not long-cached in production', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/`);
    const cc = res.headers.get('cache-control') || '';
    assert.ok(!cc.includes('604800'), `index must not be cached 7d, got: ${cc}`);
    assert.match(cc, /no-cache|max-age=0/);
  });
});

test('regressions: mock learning-aids serves the real 32-aid catalog', async () => {
  const { handleMockRequest } = await import('../web/src/services/mockApi.ts');
  const ids = await handleMockRequest('/api/learning-aids/ids');
  assert.deepEqual(ids.aidIds, getAllAidIds());
  const payload = await handleMockRequest('/api/learning-aids/mathematics/real-numbers');
  assert.equal(payload.aids.length, 32);
  assert.ok(payload.aids.some((a) => a.id === 'tldr' && a.hasContent));
  const group = await handleMockRequest('/api/learning-aids/group/quickrevise');
  assert.deepEqual(group.aids, getAidGroups().quickrevise);
});

test('regressions: auto-mock fallback stays session-only (no sticky localStorage)', () => {
  const api = read('web/src/api.ts');
  assert.ok(!api.includes("localStorage.setItem('classx_mock_mode', 'true')"), 'transient failure must not persist mock mode');
});

test('regressions: lazy route failure has a recovery boundary (stale chunk on back-nav)', () => {
  const app = read('web/src/App.tsx');
  assert.match(app, /getDerivedStateFromError|componentDidCatch/);
  assert.match(app, /dynamically imported module|ChunkLoadError|Failed to fetch/i);
  assert.match(app, /location\.reload/);
});

test('regressions: service worker offline fallback is scope-relative, not root-absolute', () => {
  const sw = read('web/public/sw.js');
  assert.ok(!sw.includes("fetch('/index.html')"), 'SW fallback must respect sub-path deploys (e.g. GitHub Pages base)');
});

test('regressions: mockApi glob loaders survive the Vite build (no typeof guard)', () => {
  // `typeof import.meta.glob === 'function'` survives into the bundle, so the
  // glob map is discarded in-browser and every lazy JSON load MIME-fails.
  const mock = read('web/src/services/mockApi.ts');
  assert.ok(!mock.includes("typeof import.meta.glob === 'function'"));
  assert.match(mock, /import\.meta\.glob\('\.\.\/\.\.\/\.\.\/server\/data\/lessons\/\*\*\/\*\.json'\)/);
  assert.match(mock, /import\.meta\.glob\('\.\.\/\.\.\/\.\.\/server\/data\/learning-aids\/\*\*\/\*\.json'\)/);
});

test('regressions: YouTube facade is not gated behind the validation round-trip', () => {
  const player = read('web/src/components/YouTubePlayer.tsx');
  assert.ok(!player.includes('Checking video safety'), 'facade must render immediately; validation runs in background');
  assert.match(player, /IntersectionObserver/, 'warm the IFrame API when the facade scrolls into view');
});

test('regressions: video lesson practice buttons use the /practice query route', () => {
  const app = read('web/src/App.tsx');
  assert.ok(!app.includes('path="practice/:'), 'practice is a query-driven route, not a chapter path');
  const video = read('web/src/screens/VideoLesson.tsx');
  const targets = [...video.matchAll(/navigate\(`([^`]+)`\)/g)].map((match) => match[1]).filter((target) => target.startsWith('/practice'));
  assert.equal(targets.length, 2, 'both practice buttons must navigate');
  for (const target of targets) {
    assert.match(target, /^\/practice\?subject=\$\{[^}]+\}&chapter=\$\{[^}]+\}/, `bad practice target: ${target}`);
  }
  assert.match(targets[1], /&count=\$\{[^}]+\}/, 'hub practice button must preserve the suggested question count');
});
