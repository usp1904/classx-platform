import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('D1: service worker busts stale shells (bumped cache, network-first navigations)', () => {
  const sw = read('web/public/sw.js');
  assert.ok(!sw.includes("const CACHE = 'classx-v1'"), 'stale v1 cache must not be served');
  assert.ok(!sw.includes("const CACHE = 'classx-v3'"), 'UI bundle cache must be busted to v4');
  assert.match(sw, /request\.mode === 'navigate'/);
  assert.match(sw, /network-first/i);
});

test('D1: navigation contains no OKF/RAG links', () => {
  const layout = read('web/src/components/Layout.tsx');
  assert.ok(!layout.includes("to: '/okf-metadata'"), 'OKF Metadata nav entry must stay hidden');
  assert.ok(!layout.includes("to: '/rag-search'"), 'RAG Search nav entry must stay hidden');
});

test('D3: learning aids show real preview content and auto-expand TL;DR', () => {
  const screen = read('web/src/screens/LearningAids.tsx');
  assert.match(screen, /aidPreview/);
  assert.match(screen, /setExpandedAid\('tldr'\)/);
  assert.match(screen, /line-clamp-2/);
});

test('D4: tutor prompts are chapter-aware with textbook context', () => {
  const ws = read('web/src/components/StudyWorkspace.tsx');
  assert.match(ws, /Explain \$\{t\} from/);
  assert.match(ws, /NCERT Class X/);
  assert.match(ws, /Suggested questions for this chapter/);
});

test('D5: dashboard carries the simple how-to-use guide', () => {
  const dash = read('web/src/screens/Dashboard.tsx');
  assert.match(dash, /How to use ClassX/);
  assert.match(dash, /Notes tab/);
  assert.match(dash, /Ask the tutor|Ask the tutor/);
});

test('D2: chapter Notes tab is always in the tab list', () => {
  const chapter = read('web/src/screens/Chapter.tsx');
  assert.match(chapter, /id: 'notes' as const, label: 'Notes'/);
  assert.match(chapter, /tab === 'notes' && <Notes/);
});
