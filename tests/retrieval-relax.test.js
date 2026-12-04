import test from 'node:test';
import assert from 'node:assert/strict';
import { getIndex } from '../server/lib/rag.js';

const LIGHT = { subjectId: 'science', chapterId: 'light-reflection-and-refraction' };
const countChapter = (results, chapterId, { textbook = false } = {}) => results.filter((result) => (
  result.chapterId === chapterId && (textbook ? result.type === 'textbook' : result.type !== 'textbook')
)).length;

test('B5 retrieval: synonym paraphrase reaches the expected chapter', () => {
  const { results } = getIndex().search('steepness of a line', { limit: 5 });
  assert.equal(results[0]?.chapterName, 'Coordinate Geometry');
});

test('B5 retrieval: per-chapter caps are parameterised', () => {
  const query = 'reflection refraction mirror lens';
  const defaultResults = getIndex().search(query, { ...LIGHT, limit: 20 }).results;
  const relaxedResults = getIndex().search(query, {
    ...LIGHT,
    limit: 20,
    maxPerChapter: 10,
    maxTextbookPerChapter: 5,
  }).results;

  const defaultNonTextbook = countChapter(defaultResults, LIGHT.chapterId);
  const relaxedNonTextbook = countChapter(relaxedResults, LIGHT.chapterId);
  assert.ok(defaultNonTextbook <= 3, `default cap should stay at 3, got ${defaultNonTextbook}`);
  assert.ok(relaxedNonTextbook > defaultNonTextbook, 'raising maxPerChapter should admit more chunks');
  assert.ok(countChapter(relaxedResults, LIGHT.chapterId, { textbook: true }) >= 1);
});
