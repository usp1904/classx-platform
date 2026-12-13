// Learning-aids grounding harness: runs every one of the 32 agent skills
// across every chapter of every subject, evaluates each against its declared
// purpose (agents/aid-eval.js), and writes a machine-readable outcome report
// to artifacts/learning-aids-harness.json. Exits non-zero if any skill fails
// so it can gate CI. Deterministic and offline: no model provider required.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLearningAids, getAllAidIds } from '../server/lib/learning-aids.js';
import { evaluateAids } from '../server/lib/agents/aid-eval.js';
import { subjects } from '../server/lib/data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'artifacts', 'learning-aids-harness.json');

const ids = getAllAidIds();
const perSkill = Object.fromEntries(ids.map((id) => [id, { total: 0, pass: 0, fail: 0, failed: [] }]));
const perSubject = {};

for (const subject of subjects) {
  perSubject[subject.id] = { chapters: subject.chapters.length, checks: 0, pass: 0, fail: 0 };
  for (const chapter of subject.chapters) {
    const aids = buildLearningAids(subject.id, chapter.id);
    for (const result of evaluateAids(aids)) {
      perSkill[result.id].total += 1;
      perSubject[subject.id].checks += 1;
      if (result.ok) {
        perSkill[result.id].pass += 1;
        perSubject[subject.id].pass += 1;
      } else {
        perSkill[result.id].fail += 1;
        perSubject[subject.id].fail += 1;
        if (perSkill[result.id].failed.length < 5) {
          perSkill[result.id].failed.push(`${subject.id}/${chapter.id}${result.reason ? ` (${result.reason})` : ''}`);
        }
      }
    }
  }
}

const totalChecks = Object.values(perSkill).reduce((sum, s) => sum + s.total, 0);
const totalPass = Object.values(perSkill).reduce((sum, s) => sum + s.pass, 0);
const report = {
  generatedAt: new Date().toISOString(),
  skills: ids.length,
  subjects: Object.keys(perSubject).length,
  chapters: subjects.reduce((sum, s) => sum + s.chapters.length, 0),
  totalChecks,
  totalPass,
  totalFail: totalChecks - totalPass,
  perSubject,
  perSkill,
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);

for (const id of ids) {
  const s = perSkill[id];
  if (s.fail) console.log(`${id.padEnd(28)} fail ${s.fail}/${s.total}  ${s.failed.slice(0, 3).join(', ')}`);
}
console.log(`\nlearning-aids harness: ${totalPass}/${totalChecks} checks passed across ${report.chapters} chapters, ${report.skills} skills -> ${path.relative(ROOT, OUT)}`);
process.exit(totalPass === totalChecks ? 0 : 1);
