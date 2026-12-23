import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://app.test';

function loadServiceWorker() {
  const source = fs.readFileSync(path.join(ROOT, 'web', 'public', 'sw.js'), 'utf8');
  const listeners = new Map();
  const cacheStore = new Map();

  const cacheFor = (name) => {
    if (!cacheStore.has(name)) cacheStore.set(name, new Map());
    const entries = cacheStore.get(name);
    return {
      async addAll(urls) {
        for (const url of urls) entries.set(new URL(url, `${ORIGIN}/`).href, new Response('ok'));
      },
      async put(request, response) {
        entries.set(typeof request === 'string' ? new URL(request, `${ORIGIN}/`).href : request.url, response);
      },
      async match(request) {
        return entries.get(typeof request === 'string' ? new URL(request, `${ORIGIN}/`).href : request.url);
      },
    };
  };

  const caches = {
    async open(name) {
      return cacheFor(name);
    },
    async keys() {
      return [...cacheStore.keys()];
    },
    async delete(name) {
      return cacheStore.delete(name);
    },
    async match(request) {
      for (const entries of cacheStore.values()) {
        const hit = entries.get(request.url);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  const self = {
    location: { origin: ORIGIN, href: `${ORIGIN}/` },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };

  const context = vm.createContext({
    self,
    caches,
    URL,
    Response,
    fetch: async () => { throw new Error('offline'); },
    Promise,
  });
  vm.runInContext(source, context, { filename: 'sw.js' });

  async function dispatch(type, event = {}) {
    const waits = [];
    const full = {
      waitUntil(promise) { waits.push(promise); },
      ...event,
    };
    for (const fn of listeners.get(type) || []) fn(full);
    await Promise.all(waits);
    return full;
  }

  return { cacheStore, cacheFor, context, dispatch };
}

test('offline/PWA: service worker installs current cache and invalidates stale caches on activate', async () => {
  const sw = loadServiceWorker();
  sw.cacheStore.set('classx-v3', new Map([[`${ORIGIN}/old.js`, new Response('old')]]));

  await sw.dispatch('install');
  assert.ok(sw.cacheStore.has('classx-v4'), 'install must populate the current cache');
  assert.ok(sw.cacheStore.get('classx-v4').has(`${ORIGIN}/`), 'root shell cached');
  assert.ok(sw.cacheStore.get('classx-v4').has(`${ORIGIN}/manifest.json`), 'manifest cached');

  await sw.dispatch('activate');
  assert.ok(!sw.cacheStore.has('classx-v3'), 'stale cache must be deleted on activate');
  assert.ok(sw.cacheStore.has('classx-v4'), 'current cache survives activation');
});

test('offline/PWA: uncached API GET returns structured offline payload and navigations fall back to cached index', async () => {
  const sw = loadServiceWorker();
  await sw.dispatch('install');
  await sw.dispatch('activate');

  const apiEvent = { request: new Request(`${ORIGIN}/api/unknown`, { method: 'GET' }) };
  let apiResponse;
  apiEvent.respondWith = (promise) => { apiResponse = promise; };
  await sw.dispatch('fetch', apiEvent);
  const payload = await (await apiResponse).json();
  assert.deepEqual(payload, { ok: false, error: 'offline' });

  await sw.cacheFor('classx-v4').put(`${ORIGIN}/courses`, new Response('cached page'));
  const navEvent = { request: { url: `${ORIGIN}/courses`, method: 'GET', mode: 'navigate' } };
  let navResponse;
  navEvent.respondWith = (promise) => { navResponse = promise; };
  sw.context.fetch = async () => { throw new Error('network down'); };
  await sw.dispatch('fetch', navEvent);
  assert.equal(await (await navResponse).text(), 'cached page');
});
