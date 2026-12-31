import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('mock ITS questions subset matches generated questions.json real-numbers filter', () => {
  const all = JSON.parse(fs.readFileSync(path.join(root, 'server/data/questions.json'), 'utf8'));
  const expected = all.filter((q) => q.subjectId === 'mathematics' && q.chapterId === 'real-numbers');
  const subset = JSON.parse(fs.readFileSync(path.join(root, 'web/src/data/its-real-numbers-questions.json'), 'utf8'));
  assert.deepEqual(subset, expected);
  assert.ok(JSON.stringify(subset).length < 200 * 1024, 'subset must stay far smaller than the full question bank');
});
