import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAidProviderMessages } from '../server/lib/agents/aid-provider.js';

test('aid provider prompt dedupes and caps evidence to the token budget', () => {
  const long = 'Photosynthesis uses chlorophyll, sunlight, carbon dioxide and water to make glucose and oxygen. '.repeat(40);
  const evidence = Array.from({ length: 8 }, (_, i) => ({
    chunkId: `c${i}`,
    title: `Passage ${i}`,
    type: 'concept',
    text: i === 1 ? `${long} Extra detail 0.` : `${long} Extra detail ${i}.`,
  }));
  const messages = buildAidProviderMessages({
    question: 'Explain photosynthesis',
    persona: 'student',
    baseAnswer: { focusConcept: 'Photosynthesis' },
    analysis: { intent: 'explain', depth: 'standard' },
    chapterName: 'Life Processes',
    evidence,
  });
  const user = messages.find((m) => m.role === 'user').content;
  const evidenceBlock = user.slice(user.indexOf('Grounded evidence passages:'));
  const passageLines = evidenceBlock.split('\n').filter((line) => line.startsWith('[S'));
  assert.ok(passageLines.length <= 6, 'at most 6 passages');
  assert.ok(passageLines.every((line) => line.length < 1400), 'each passage clipped to 1200 chars');
  assert.ok(evidenceBlock.length <= 6400, 'total evidence block capped near 6000 chars');
});
