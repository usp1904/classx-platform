import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildLearningAids } from '../server/lib/learning-aids.js';

const curriculum = JSON.parse(fs.readFileSync(new URL('../server/data/curriculum.json', import.meta.url), 'utf8'));
const mapAidIds = ['mindmap', 'conceptmap', 'flowchart', 'diagram', 'processbreakdown'];

const mermaidOf = (subjectId, chapterId, aidId) => {
  const payload = buildLearningAids(subjectId, chapterId);
  const aid = payload.aids.find((entry) => entry.id === aidId);
  return aid?.data?.mermaid || '';
};

test('visual maps: every generated Mermaid source has real labels and no placeholders', () => {
  let checked = 0;
  for (const subject of curriculum.subjects) {
    for (const chapter of subject.chapters) {
      const payload = buildLearningAids(subject.id, chapter.id);
      for (const aidId of mapAidIds) {
        const source = payload.aids.find((entry) => entry.id === aidId)?.data?.mermaid || '';
        assert.ok(source, `${subject.id}/${chapter.id}/${aidId} emits Mermaid`);
        checked += 1;
        assert.doesNotMatch(source, /\b(undefined|null|NaN)\b/, `${subject.id}/${chapter.id}/${aidId} has a missing value`);
        assert.doesNotMatch(source, /(\[|\()\s*(""|'')\s*(\]|\))/, `${subject.id}/${chapter.id}/${aidId} has a blank label`);
        if (aidId === 'mindmap') {
          assert.match(source, /^\s*mindmap/m, `${subject.id}/${chapter.id}/mindmap uses a mindmap`);
          assert.match(source, /^\s{4}\S/m, `${subject.id}/${chapter.id}/mindmap has branches`);
        } else {
          assert.match(source, /-->/, `${subject.id}/${chapter.id}/${aidId} has visible links`);
        }
      }
    }
  }
  assert.equal(checked, curriculum.subjects.reduce((n, s) => n + s.chapters.length, 0) * mapAidIds.length);
});

test('visual maps: diagram uses authored visualization data, not placeholder boxes', () => {
  const numberLine = mermaidOf('mathematics', 'real-numbers', 'diagram');
  assert.match(numberLine, /-8 Integer/);
  assert.match(numberLine, /√2 Irrational/);
  assert.match(numberLine, /D0 --> D1/);

  const triangle = mermaidOf('mathematics', 'introduction-to-trigonometry', 'diagram');
  assert.match(triangle, /Angle 30/);
  assert.match(triangle, /Angle 90/);
  assert.match(triangle, /Side 1 = 1/);

  const height = mermaidOf('mathematics', 'applications-of-trigonometry', 'diagram');
  assert.match(height, /Object height: 173\.2 m/);
  assert.match(height, /Observer distance: 100 m/);
  assert.match(height, /Angle of elevation: 60/);
});

test('visual maps: process breakdown and flowchart use authored step actions', () => {
  const process = mermaidOf('mathematics', 'real-numbers', 'processbreakdown');
  assert.match(process, /Use prime factorization method/);
  assert.match(process, /Is r = 0\?/);
  assert.doesNotMatch(process, /S\d+\["Step \d+"\]/);

  const flow = mermaidOf('mathematics', 'real-numbers', 'flowchart');
  assert.match(flow, /F1\{"Are both numbers small/);
  assert.match(flow, /F1 -->\|Yes\| F2/);
  assert.match(flow, /F1 -->\|No\| F4/);
});
