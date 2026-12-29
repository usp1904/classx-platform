import test from 'node:test';
import assert from 'node:assert/strict';

import { answerLearningAidQuestion } from '../server/lib/agents/aid-answer.js';
import { resetAidProviderCircuit } from '../server/lib/agents/aid-provider.js';
import { checkpointSnapshot, runStore } from '../server/lib/agents/checkpoint-store.js';

const PROVIDER_ENVS = ['OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'openAI_API_KEY'];
const savedEnv = Object.fromEntries(PROVIDER_ENVS.map((key) => [key, process.env[key]]));
const savedBase = process.env.OPENAI_BASE_URL;
const savedFetch = globalThis.fetch;

function restoreEnv() {
  for (const key of PROVIDER_ENVS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  if (savedBase === undefined) delete process.env.OPENAI_BASE_URL;
  else process.env.OPENAI_BASE_URL = savedBase;
  globalThis.fetch = savedFetch;
}

function configureProvider() {
  process.env.OPENAI_API_KEY = 'test-key';
  process.env.OPENAI_BASE_URL = 'https://provider.test/v1';
}

function mockProvider(payload) {
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify(payload) } }],
    }),
  });
}

test.beforeEach(() => {
  for (const key of PROVIDER_ENVS) delete process.env[key];
  delete process.env.OPENAI_BASE_URL;
  resetAidProviderCircuit();
});

test.after(() => restoreEnv());

test('depth: ELI5 and competitive questions change the explanation, not just a metadata label', async () => {
  const eli5 = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: "Explain the surface area of a cone like I'm 5.",
    persona: 'student',
  });
  assert.equal(eli5.ok, true);
  assert.equal(eli5.depth, 'eli5');
  assert.match(eli5.answer, /simple words|imagine|ice-cream|wrapper/i, 'ELI5 answer needs a concrete child-level anchor');
  assert.match(eli5.answer, /cone/i);

  const competitive = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'Give me a competitive shortcut for the surface area of a cone.',
    persona: 'student',
  });
  assert.equal(competitive.ok, true);
  assert.equal(competitive.depth, 'competitive');
  assert.match(competitive.answer, /competitive|shortcut|speed|ratio|cancel/i, 'competitive answer needs an efficiency cue');
  assert.ok(competitive.stepByStep.some((step) => /shortcut|competitive|ratio|cancel/i.test(step)),
    'competitive steps should include an efficiency move');
});

test('provider grounding: unsupported provider sentences are removed and validation is exposed', async () => {
  configureProvider();
  mockProvider({
    answer: 'A cone has a curved surface wrapped by pi*r*l and a total surface of pi*r*(l + r). Photosynthesis releases oxygen from chloroplasts.',
    simpleExplanation: 'Curved wrapper plus the circular base.',
    stepByStep: ['Write the cone surface formula.', 'Find the slant height.', 'Substitute and add units.', 'Chloroplasts perform photosynthesis in plants.'],
    keyPoints: ['CSA = pi*r*l', 'TSA = pi*r*(l + r)'],
    example: 'A cone with r = 7 cm and l = 25 cm has CSA = 550 cm squared.',
    whyItMatters: 'Used for conical tents and ice-cream cones.',
    followUps: ['How do I find slant height?', 'What extra area does TSA add?'],
  });

  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'How do I find the surface area of a cone?',
    persona: 'student',
  });

  assert.equal(answer.ok, true);
  assert.equal(answer.mode, 'provider-expert');
  assert.doesNotMatch(answer.answer, /Photosynthesis|chloroplasts/i, 'unsupported claim must be stripped');
  assert.ok(!answer.stepByStep.some((step) => /Chloroplasts|photosynthesis/i.test(step)), 'unsupported step must be stripped');
  assert.ok(answer.provider.validation, 'provider evidence needs validation metrics');
  assert.ok(answer.provider.validation.droppedClaims >= 2, 'both unsupported claims should be counted');
  assert.ok(answer.provider.validation.checkedClaims >= answer.provider.validation.droppedClaims);
});

test('provider grounding: fully unsupported provider output falls back to deterministic grounded answer', async () => {
  configureProvider();
  mockProvider({
    answer: 'Mitochondria generate ATP during cellular respiration inside eukaryotic cells.',
    simpleExplanation: 'Cellular respiration happens in mitochondria.',
    stepByStep: ['Locate mitochondria.', 'Release ATP.', 'Describe cellular respiration.'],
    keyPoints: ['Mitochondria are organelles.'],
    example: 'ATP powers muscle contraction.',
    whyItMatters: 'Cellular respiration powers cells.',
    followUps: ['What is ATP?'],
  });

  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'How do I find the surface area of a cone?',
    persona: 'student',
  });

  assert.equal(answer.ok, true);
  assert.equal(answer.mode, 'grounded-metadata');
  assert.equal(answer.provider.mode, 'grounded-fallback');
  assert.match(answer.provider.error || '', /grounding|supported/i);
  assert.match(answer.answer, /cone|surface/i);
  assert.doesNotMatch(answer.answer, /Mitochondria|ATP|cellular respiration/i);
});

test('traceability: answer and checkpoint cite syllabus, textbook, authored references and web sources', async () => {
  runStore.reset();
  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'real-numbers',
    aidId: 'tutormode',
    question: 'Explain Euclid division lemma with an example.',
    persona: 'student',
  });

  assert.equal(answer.ok, true);
  assert.ok(answer.traceability, 'answer must carry a traceability block');
  assert.ok(answer.traceability.syllabus.topics.some((topic) => topic.id && topic.name), 'syllabus topics need ids and names');
  assert.ok(answer.traceability.textbook && typeof answer.traceability.textbook === 'object');
  assert.ok(Array.isArray(answer.traceability.alignedSources) && answer.traceability.alignedSources.length > 0);
  assert.ok(answer.traceability.alignedSources.every((source) => source.chunkId && source.title));

  const refs = answer.traceability.sourceReferences;
  assert.ok(refs.some((ref) => /Arihant/i.test(`${ref.title} ${ref.book}`)), 'Arihant reference missing');
  assert.ok(refs.some((ref) => /R\.D\. Sharma|RD Sharma/i.test(`${ref.title} ${ref.book}`)), 'RD Sharma reference missing');
  assert.ok(refs.some((ref) => /R\.S\. Aggarwal|RS Aggarwal/i.test(`${ref.title} ${ref.book}`)), 'RS Aggarwal reference missing');
  assert.ok(answer.traceability.webReferences.some((ref) => /^https:\/\//.test(ref.url) && /NCERT|CBSE/i.test(ref.title)),
    'authored web reference missing');

  const checkpoint = checkpointSnapshot(answer.checkpointId);
  assert.ok(checkpoint, 'checkpoint must exist');
  const composed = checkpoint.stages.find((stage) => stage.name === 'composed');
  assert.ok(composed?.detail?.traceability, 'composed checkpoint stage must expose traceability validation');
  assert.ok(composed.detail.traceability.syllabusTopics > 0);
  assert.ok(composed.detail.traceability.sourceReferences >= 3);
  assert.ok(checkpoint.summary?.traceability, 'finished checkpoint summary must retain traceability counts');
  assert.equal(checkpoint.summary.traceability.alignedSources, answer.traceability.alignedSources.length);
});

test('generality: non-geometry outcomes do not leak cone or curved-surface boilerplate', async () => {
  const science = await answerLearningAidQuestion({
    subjectId: 'science',
    chapterId: 'acids-bases-and-salts',
    aidId: 'tutormode',
    question: 'How can I help my child understand the pH scale?',
    persona: 'parent',
  });
  assert.equal(science.ok, true);
  assert.match(science.answer, /pH/i);
  assert.doesNotMatch(science.answer, /curved surface|total surface|cone|cylinder/i,
    'science parent answer must not inherit surface-area boilerplate');

  const algebra = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'quadratic-equations',
    aidId: 'tutormode',
    question: 'How can I help my child understand the quadratic formula?',
    persona: 'parent',
  });
  assert.equal(algebra.ok, true);
  assert.match(algebra.answer, /quadratic|formula|root/i);
  assert.doesNotMatch(algebra.answer, /curved surface|total surface/i,
    'algebra parent answer must not inherit surface-area boilerplate');
});

test('provider additional notes: grounded notes are adopted and the prompt keeps the core syllabus-scoped', async () => {
  configureProvider();
  let capturedBody = null;
  globalThis.fetch = async (_url, options) => {
    capturedBody = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              answer: '## Big idea\n\nA cone has a curved surface area CSA = pi*r*l and total surface area TSA = pi*r*(l + r).',
              additionalNotes: 'Cone curved surface area is required for Class X surface area questions. It helps beyond-the-textbook thinking as students change one value, predict the effect and check why the method works. Classes XI-XII intermediate courses build a foundation link without adding an extra Class X exam topic.',
              simpleExplanation: 'Curved wrapper plus the circular base.',
              stepByStep: ['Write the cone surface formula.', 'Find the slant height.', 'Substitute and add units.'],
              keyPoints: ['CSA = pi*r*l', 'TSA = pi*r*(l + r)'],
              example: 'A cone with r = 7 cm and l = 25 cm has CSA = 550 cm squared.',
              whyItMatters: 'Used for conical tents and ice-cream cones.',
              followUps: ['How do I find slant height?', 'What extra area does TSA add?'],
            }),
          },
        }],
      }),
    };
  };

  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'How do I find the surface area of a cone?',
    persona: 'student',
  });

  const systemPrompt = capturedBody.messages[0].content;
  assert.match(systemPrompt, /additionalNotes/);
  assert.match(systemPrompt, /strictly within the CBSE Class X syllabus/i);
  assert.match(systemPrompt, /beyond-the-textbook/i);
  assert.match(systemPrompt, /\+1\/\+2 \(intermediate\)/i);
  assert.equal(answer.ok, true);
  assert.equal(answer.mode, 'provider-expert');
  assert.match(answer.additionalNotes, /beyond-the-textbook/i);
  assert.match(answer.additionalNotes, /Foundation|foundation link/i);
  assert.match(answer.answer, /## Big idea/);
  assert.equal((answer.answer.match(/##\s+Additional notes/gi) || []).length, 1);
  const core = answer.answer.split(/##\s+Additional notes/i)[0];
  assert.doesNotMatch(core, /Classes XI-XII|\+1\/\+2/i);
});

test('quality rubric: representative subject/persona outcomes clear the benchmark-style response bar', async () => {
  const cases = [
    {
      subjectId: 'mathematics',
      chapterId: 'quadratic-equations',
      question: 'What is the quadratic formula and how do you use it?',
      persona: 'student',
      must: [/quadratic/i, /formula|root/i],
    },
    {
      subjectId: 'science',
      chapterId: 'acids-bases-and-salts',
      question: 'What is the pH scale and how do we use it?',
      persona: 'student',
      must: [/pH/i, /acid|base|neutral/i],
    },
    {
      subjectId: 'social-science',
      chapterId: 'federalism',
      question: 'What is federalism and how does division of powers work?',
      persona: 'teacher',
      must: [/federal/i, /power|list/i],
    },
    {
      subjectId: 'english',
      chapterId: 'determiners',
      question: 'When do we use a and when do we use an?',
      persona: 'parent',
      must: [/vowel|sound|honest|university/i],
    },
  ];

  for (const entry of cases) {
    const answer = await answerLearningAidQuestion({
      subjectId: entry.subjectId,
      chapterId: entry.chapterId,
      aidId: 'tutormode',
      question: entry.question,
      persona: entry.persona,
    });
    const label = `${entry.subjectId}/${entry.chapterId}/${entry.persona}`;
    assert.equal(answer.ok, true, `${label}: answer failed`);
    for (const pattern of entry.must) assert.match(answer.answer, pattern, `${label}: missing required concept`);
    assert.ok(answer.answer.split(/\s+/).length >= 250, `${label}: answer too thin`);
    assert.ok(Array.isArray(answer.stepByStep) && answer.stepByStep.length >= 3, `${label}: method ladder missing`);
    assert.ok(typeof answer.example === 'string' && answer.example.length >= 25, `${label}: worked example missing`);
    assert.match(answer.answer, /##\s+(Why it works|Why it matters|Reasoning and marking points)/i, `${label}: reasoning missing`);
    assert.match(answer.answer, /##\s+(Common mistake|Misconception clinic|Watch for)/i, `${label}: misconception guidance missing`);
    assert.match(answer.additionalNotes || '', /Why it is required/i, `${label}: required-note rationale missing`);
    assert.match(answer.additionalNotes || '', /How it helps/i, `${label}: beyond-textbook note missing`);
    assert.match(answer.additionalNotes || '', /beyond-the-textbook/i, `${label}: beyond-textbook skill missing`);
    assert.match(answer.additionalNotes || '', /Foundation for \+1\/\+2 \(intermediate\)/i, `${label}: +1/+2 bridge missing`);
    assert.match(answer.additionalNotes || '', /does not add any extra topic to the Class X exam syllabus/i, `${label}: syllabus scope guard missing`);
    assert.equal((answer.answer.match(/##\s+Additional notes/gi) || []).length, 1, `${label}: notes heading count`);
    const coreAnswer = answer.answer.split(/##\s+Additional notes/i)[0];
    assert.doesNotMatch(coreAnswer, /Classes XI-XII|\+1\/\+2/i, `${label}: intermediate content leaked into core answer`);
    assert.ok(arrayHasText(answer.sources) && arrayHasText(answer.evidence), `${label}: grounded sources/evidence missing`);
    assert.ok(answer.traceability?.syllabus?.topics?.length > 0, `${label}: syllabus trace missing`);
    assert.ok(answer.traceability?.alignedSources?.length > 0, `${label}: aligned sources missing`);
    assert.ok(!/\[object Object\]/.test(JSON.stringify(answer)), `${label}: stringified object leak`);
    if (entry.chapterId !== 'surface-areas-and-volumes') {
      assert.doesNotMatch(answer.answer, /curved surface|total surface area of a cone/i, `${label}: cone leakage`);
    }
  }
});

function arrayHasText(value) {
  return Array.isArray(value) && value.length > 0;
}
