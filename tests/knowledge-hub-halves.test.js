import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..');
const readHalf = (name) => JSON.parse(fs.readFileSync(path.join(root, 'web/src/data', name), 'utf8'));

test('knowledge hub halves: union covers all 67 chapters with no loss or duplication', () => {
  const curriculum = JSON.parse(fs.readFileSync(path.join(root, 'server/data/curriculum.json'), 'utf8'));
  const expected = new Set();
  for (const subject of curriculum.subjects) {
    for (const chapter of subject.chapters) expected.add(`${subject.id}:${chapter.id}`);
  }
  assert.equal(expected.size, 67);

  const a = readHalf('knowledge-hub-a.json');
  const b = readHalf('knowledge-hub-b.json');
  const keysA = Object.keys(a.hubs);
  const keysB = Object.keys(b.hubs);
  const overlap = keysA.filter((k) => keysB.includes(k));
  assert.deepEqual(overlap, [], 'hub halves must not duplicate chapter data');
  assert.deepEqual(new Set([...keysA, ...keysB]), expected);
});

test('knowledge hub halves: shared manifest overlap is identical in both halves', () => {
  const a = readHalf('knowledge-hub-a.json');
  const b = readHalf('knowledge-hub-b.json');
  assert.equal(a.count, 67);
  assert.equal(b.count, 67);
  assert.equal(a.generatedAt, b.generatedAt);
  assert.deepEqual(a.subjects, b.subjects);
  const listed = Object.values(a.subjects).flat();
  assert.equal(listed.length, 67);
});

test('knowledge hub halves: each half stays under the 500 kB chunk warning line', () => {
  for (const name of ['knowledge-hub-a.json', 'knowledge-hub-b.json']) {
    const half = readHalf(name);
    const minified = JSON.stringify(half).length;
    assert.ok(minified < 500_000, `${name} minified JSON is ${minified} bytes`);
  }
});
