import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.AGENTIC_RAG_PYTHON = 'false';
process.env.CLASSX_OFFLINE_MODE = '1';
delete process.env.OPENAI_API_KEY;
delete process.env.OPENROUTER_API_KEY;
delete process.env.OPENAI_BASE_URL;

const { SHORTS_CATALOG, SHORT_MAX_SECONDS, findConceptShort } = await import('../server/lib/youtube-shorts.js');
const { isValidVideoId } = await import('../server/lib/youtube.js');
const { getChapter } = await import('../server/lib/data.js');
const { runAgenticRag, shutdownPythonWorker } = await import('../server/lib/agentic-rag.js');

test.after(() => { try { shutdownPythonWorker(); } catch {} });

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('shorts catalog invariant: every entry is a valid 8-20s concept short for a real chapter', () => {
  assert.ok(SHORTS_CATALOG.length >= 2, 'curated shorts catalog must exist');
  for (const entry of SHORTS_CATALOG) {
    assert.ok(isValidVideoId(entry.videoId), `invalid video id ${entry.videoId}`);
    assert.ok(entry.durationSec >= 8 && entry.durationSec <= SHORT_MAX_SECONDS && entry.durationSec <= 20,
      `${entry.videoId} duration ${entry.durationSec}s outside 8-20s band`);
    assert.ok(getChapter(entry.subjectId, entry.chapterId), `unknown chapter ${entry.subjectId}/${entry.chapterId}`);
    assert.ok(entry.title && entry.concept, `missing title/concept for ${entry.videoId}`);
  }
});

test('findConceptShort picks the relevant qualifying short per chapter/topic', () => {
  assert.equal(findConceptShort({ subjectId: 'science', chapterId: 'life-processes', question: 'Explain photosynthesis in detail' })?.videoId, 've6gh3Djt3M');
  assert.equal(findConceptShort({ subjectId: 'science', chapterId: 'life-processes', question: 'How does double circulation work in the human heart?' })?.videoId, 'kub-X-yWMxE');
  assert.equal(findConceptShort({ subjectId: 'mathematics', chapterId: 'surface-areas-and-volumes', question: 'What is the surface area of a cone formula?' })?.videoId, 'udoMqITkQz0');
  assert.equal(findConceptShort({ subjectId: 'mathematics', chapterId: 'surface-areas-and-volumes', question: 'List volume formulas of cylinder and sphere' })?.videoId, 'ZQpysSEdbhw');
});

test('findConceptShort returns null instead of a longer video when nothing qualifies', () => {
  assert.equal(findConceptShort({ subjectId: 'science', chapterId: 'electricity', question: "Explain Ohm's law" }), null);
  assert.equal(findConceptShort({ subjectId: 'mathematics', chapterId: 'real-numbers', question: 'Prove that sqrt 2 is irrational' }), null);
});

test('Ask Tutor attaches only the qualifying short and never a longer video', async () => {
  const photo = await runAgenticRag({ question: 'Explain photosynthesis in detail', mode: 'board', subjectId: 'science', chapterId: 'life-processes' });
  assert.equal(photo.ok, true);
  assert.equal(photo.visualAidVideo, null, 'longer tutor video clips must not be attached');
  assert.equal(photo.conceptShort?.videoId, 've6gh3Djt3M');
  assert.ok(photo.conceptShort.durationSec <= 20);

  const ohm = await runAgenticRag({ question: "Explain Ohm's law", mode: 'board', subjectId: 'science', chapterId: 'electricity' });
  assert.equal(ohm.visualAidVideo, null, 'longer tutor video clips must not be attached');
  assert.equal(ohm.conceptShort, null, 'no qualifying short -> no video block at all');
});

test('player enforces the hard duration gate at runtime before playback', () => {
  const player = fs.readFileSync(path.join(ROOT, 'web/src/components/YouTubePlayer.tsx'), 'utf8');
  assert.match(player, /maxDurationSec/, 'YouTubePlayer must accept a max duration');
  assert.match(player, /getDuration\(\)/, 'YouTubePlayer must read runtime duration');
  const workspace = fs.readFileSync(path.join(ROOT, 'web/src/components/StudyWorkspace.tsx'), 'utf8');
  assert.match(workspace, /conceptShort/, 'StudyWorkspace must render conceptShort');
  assert.match(workspace, /maxDurationSec=\{20\}/, 'StudyWorkspace must cap shorts at 20s');
});
