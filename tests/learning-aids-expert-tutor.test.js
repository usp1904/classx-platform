import test from 'node:test';
import assert from 'node:assert/strict';

import { answerLearningAidQuestion } from '../server/lib/agents/aid-answer.js';
import { resetAidProviderCircuit } from '../server/lib/agents/aid-provider.js';

const PROVIDER_ENVS = ['OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'openAI_API_KEY'];
const savedEnv = Object.fromEntries(PROVIDER_ENVS.map((key) => [key, process.env[key]]));
const savedBase = process.env.OPENAI_BASE_URL;
const savedFetch = globalThis.fetch;

function clearProviderEnv() {
  for (const key of PROVIDER_ENVS) delete process.env[key];
  delete process.env.OPENAI_BASE_URL;
}

function restoreEnv() {
  for (const key of PROVIDER_ENVS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  if (savedBase === undefined) delete process.env.OPENAI_BASE_URL;
  else process.env.OPENAI_BASE_URL = savedBase;
  globalThis.fetch = savedFetch;
}

test.beforeEach(() => {
  clearProviderEnv();
  resetAidProviderCircuit();
});

test.after(() => {
  restoreEnv();
});

test('expert ask tutor: answers the specific cone surface-area question, not a neighbouring chapter slogan', async () => {
  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'How do I find the surface area of a cone?',
    persona: 'student',
  });

  assert.equal(answer.ok, true);
  assert.match(answer.focusConcept || '', /surface area of a cone/i, `wrong focus: ${answer.focusConcept}`);
  assert.match(answer.answer, /πrl|π\s*r\s*l/i, 'curved surface formula must be present');
  assert.match(answer.answer, /πr\(l\s*\+\s*r\)|π\s*r\s*\(\s*l\s*\+\s*r\s*\)/i, 'total surface formula must be present');
  assert.match(answer.answer, /l\s*=\s*√\(r²\s*\+\s*h²\)|sqrt\(r²\s*\+\s*h²\)|slant height/i, 'slant-height condition must be present');
  assert.match(answer.answer, /base/i, 'must distinguish curved surface from base');
  assert.doesNotMatch(answer.answer, /Surface Area of a Combination of Solids is easier/i, 'must not open with the neighbouring concept slogan');
  assert.ok(answer.stepByStep.length >= 3, 'needs a usable method ladder');
  assert.ok(answer.stepByStep.some((step) => /CSA|TSA|slant|radius|cone/i.test(step)), 'steps must be specific to the question');
  assert.match(answer.example || '', /cone/i, 'worked example should stay on the cone');
  assert.ok(answer.sources.length > 0);
});

test('expert ask tutor: comparison intent explains CSA vs TSA with the base difference', async () => {
  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'What is the difference between CSA and TSA of a cone?',
    persona: 'student',
  });

  assert.equal(answer.intent, 'compare');
  assert.match(answer.focusConcept || '', /cone/i);
  assert.match(answer.answer, /CSA[\s\S]{0,220}TSA/i, 'must compare both quantities');
  assert.match(answer.answer, /base|circular end/i, 'must name the extra base in TSA');
  assert.match(answer.answer, /curved surface/i, 'must define CSA');
  assert.match(answer.answer, /only|not include|without/i, 'must say CSA excludes the base');
});

test('expert ask tutor: why intent gives the reason for the 1/3 factor instead of only repeating the formula', async () => {
  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'Why does the volume of a cone use 1/3 in the formula?',
    persona: 'student',
  });

  assert.equal(answer.intent, 'why');
  assert.match(answer.answer, /1\/3|one-third/i);
  assert.match(answer.answer, /volume/i);
  assert.match(answer.answer, /##\s+Why it works/i);
  assert.match(answer.answer, /cylinder|same base|comparison/i, 'must give the reason, not just restate the formula');
});

test('expert ask tutor: board-exam intent obeys asked marks and gives marking-scheme structure', async () => {
  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'Give a 5-mark CBSE board answer on the surface area of a cone.',
    persona: 'student',
  });

  assert.equal(answer.intent, 'exam');
  assert.equal(answer.marks, 5);
  assert.match(answer.answer, /5[\s-]?mark/i);
  assert.match(answer.answer, /marking scheme|method mark|step mark/i);
  assert.match(answer.answer, /CSA|TSA/i);
  assert.match(answer.answer, /unit/i);
});

test('expert ask tutor: teacher persona gets a usable lesson plan, board work and misconception clinic', async () => {
  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'How do I teach surface area of a cone to Class X?',
    persona: 'teacher',
  });

  assert.equal(answer.ok, true);
  assert.match(answer.answer, /##\s+Teaching objective/i);
  assert.match(answer.answer, /##\s+Board-ready explanation/i);
  assert.match(answer.answer, /##\s+Misconception clinic/i);
  assert.match(answer.answer, /##\s+Classroom check/i);
  assert.match(answer.answer, /cone/i);
  assert.match(answer.answer, /CSA|πrl/i);
  assert.match(answer.answer, /lesson flow|hook|homework/i);
});

test('expert ask tutor: parent persona gets plain language, a home example and a specific question to ask', async () => {
  const answer = await answerLearningAidQuestion({
    subjectId: 'mathematics',
    chapterId: 'surface-areas-and-volumes',
    aidId: 'tutormode',
    question: 'How can I help my child understand the surface area of a cone?',
    persona: 'parent',
  });

  assert.equal(answer.ok, true);
  assert.match(answer.answer, /##\s+What your child is learning/i);
  assert.match(answer.answer, /##\s+How to help at home/i);
  assert.match(answer.answer, /##\s+What to ask/i);
  assert.match(answer.answer, /cone/i);
  assert.match(answer.answer, /curved|wrapper|base/i);
  assert.match(answer.answer, /ask (your child|them)|what to ask/i);
  assert.doesNotMatch(answer.answer, /##\s+Big idea/i);
});

test('expert ask tutor: provider path sends an expert Indian-pedagogy prompt with evidence and adopts structured output', async () => {
  process.env.OPENAI_API_KEY = 'test-key';
  process.env.OPENAI_BASE_URL = 'https://provider.test/v1';
  let capturedUrl = '';
  let capturedBody = null;
  globalThis.fetch = async (url, options) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              answer: '## Big idea\n\nA cone has a curved surface wrapped by πrl and, if the base is included, TSA = πr(l + r).',
              simpleExplanation: 'Curved wrapper plus the circular base.',
              stepByStep: ['Write the formula.', 'Find the slant height.', 'Substitute and add units.'],
              keyPoints: ['CSA = πrl', 'TSA = πr(l + r)'],
              example: 'A cone with r = 7 cm and l = 25 cm has CSA = 550 cm².',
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

  assert.equal(capturedUrl, 'https://provider.test/v1/chat/completions');
  assert.equal(capturedBody.messages.length, 2);
  assert.match(capturedBody.messages[0].content, /CBSE|Indian|pedagog/i);
  assert.match(capturedBody.messages[0].content, /teacher|parent|student/i);
  assert.match(capturedBody.messages[1].content, /surface area of a cone/i);
  assert.match(capturedBody.messages[1].content, /CSA|πrl/i);
  assert.match(capturedBody.messages[1].content, /\[S1\]/);
  assert.equal(answer.mode, 'provider-expert');
  assert.equal(answer.provider.mode, 'openai-compatible');
  assert.match(answer.answer, /A cone has a curved surface/);
  assert.deepEqual(answer.stepByStep, ['Write the formula.', 'Find the slant height.', 'Substitute and add units.']);
  assert.ok(answer.sources.length > 0);
  assert.ok(answer.evidence.length > 0);
});

test('expert ask tutor: provider failure falls back to the deterministic expert answer and records the reason', async () => {
  process.env.OPENAI_API_KEY = 'test-key';
  process.env.OPENAI_BASE_URL = 'https://provider.test/v1';
  globalThis.fetch = async () => {
    const error = new Error('connect ECONNREFUSED');
    error.cause = { code: 'ECONNREFUSED' };
    throw error;
  };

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
  assert.match(answer.provider.error || '', /ECONNREFUSED/i);
  assert.match(answer.answer, /πrl|CSA/i);
});
