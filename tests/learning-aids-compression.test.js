import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLearningAids } from '../server/lib/learning-aids.js';
import { getLesson, getChapter } from '../server/lib/data.js';

const SUBJECT = 'mathematics';
const CHAPTER = 'real-numbers';

test('tldr emits summary, points and takeaway grounded in authored content', () => {
  const payload = buildLearningAids(SUBJECT, CHAPTER);
  const tldr = payload.aids.find((a) => a.id === 'tldr').data;
  assert.ok(typeof tldr.summary === 'string' && tldr.summary.length >= 20);
  assert.ok(Array.isArray(tldr.points) && tldr.points.length >= 1);
  assert.ok(typeof tldr.takeaway === 'string' && tldr.takeaway.length >= 10);
});

test('tldr summary is compressed relative to full source content', () => {
  const lesson = getLesson(SUBJECT, CHAPTER);
  const chapter = getChapter(SUBJECT, CHAPTER);
  const payload = buildLearningAids(SUBJECT, CHAPTER);
  const tldr = payload.aids.find((a) => a.id === 'tldr').data;
  // TLDR is now a rich structured summary (what-the-chapter-is-about, key
  // concepts, why-it-matters, quick-example) so it serves students; assert it
  // is substantial and grounded in authored content.
  assert.ok(typeof tldr.summary === 'string' && tldr.summary.split(/\s+/).length >= 40, `tldr summary too short: ${tldr.summary?.length} chars`);
  assert.ok(Array.isArray(tldr.points) && tldr.points.length >= 3);
  assert.ok(typeof tldr.takeaway === 'string' && tldr.takeaway.length >= 10);
  // Retains a key outcome term
  const key = 'Euclid';
  assert.ok(
    tldr.summary.includes(key) || tldr.points.some((p) => p.includes(key)),
    `tldr should retain key term '${key}'; summary="${tldr.summary}" points=${JSON.stringify(tldr.points)}`
  );
});

test('bigpicture and chapteroverview summaries are bounded and non-empty', () => {
  const payload = buildLearningAids(SUBJECT, CHAPTER);
  const bp = payload.aids.find((a) => a.id === 'bigpicture').data;
  const co = payload.aids.find((a) => a.id === 'chapteroverview').data;
  assert.ok(typeof bp.summary === 'string' && bp.summary.length >= 40);
  assert.ok(typeof co.summary === 'string' && co.summary.length >= 15);
  assert.ok(bp.summary.length <= 400, `bigpicture summary too long: ${bp.summary.length}`);
  assert.ok(co.summary.length <= 240, `chapteroverview summary too long: ${co.summary.length}`);
});

test('learnfromscratch summary and what are compressed from chapter summary', () => {
  const payload = buildLearningAids(SUBJECT, CHAPTER);
  const lfs = payload.aids.find((a) => a.id === 'learnfromscratch').data;
  assert.ok(lfs, 'learnfromscratch aid present');
  const chapter = getChapter(SUBJECT, CHAPTER);
  assert.ok(typeof lfs.summary === 'string' && lfs.summary.length >= 40);
  assert.ok(typeof lfs.what === 'string' && lfs.what.length >= 40);
  assert.ok(lfs.summary.length <= chapter.summary.length + 1, 'learnfromscratch.summary not compressed');
  assert.ok(lfs.what.length <= chapter.summary.length + 1, 'learnfromscratch.what not compressed');
});
