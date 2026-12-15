// Science experiment engine: turns authored recipes into a chapter payload and
// attaches a video that already exists in the verified local catalog. Video ids
// are never generated here, and a clip window is only emitted when a recipe
// explicitly declares one that fits inside the validated video duration.

import { RECIPES } from './science-experiment-recipes.js';
import { getVideoEntry } from '../video-catalog.js';

export const SCIENCE_BRANCH = {
  'chemical-reactions-and-equations': 'chemistry',
  'acids-bases-and-salts': 'chemistry',
  'metals-and-non-metals': 'chemistry',
  'carbon-and-its-compounds': 'chemistry',
  'periodic-classification-of-elements': 'chemistry',
  'light-reflection-and-refraction': 'physics',
  'human-eye-and-colourful-world': 'physics',
  electricity: 'physics',
  'magnetic-effects-of-electric-current': 'physics',
  'life-processes': 'biology',
  'control-and-coordination': 'biology',
  'how-do-organisms-reproduce': 'biology',
  'heredity-and-evolution': 'biology',
  'our-environment': 'biology',
  'management-of-natural-resources': 'biology',
};

const STOPWORDS = new Set([
  'about', 'after', 'also', 'and', 'because', 'before', 'between', 'both',
  'chapter', 'class', 'from', 'into', 'more', 'most', 'only', 'over', 'show',
  'that', 'their', 'then', 'there', 'these', 'they', 'this', 'through', 'under',
  'using', 'very', 'what', 'when', 'where', 'which', 'while', 'with', 'your',
]);

function keywords(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3 && !STOPWORDS.has(word));
}

function clipWindow(recipe, video) {
  const clip = recipe.clip;
  if (!clip) return null;
  const startSec = Number(clip.startSec);
  const endSec = Number(clip.endSec);
  if (!Number.isInteger(startSec) || startSec < 0) return null;
  if (!Number.isInteger(endSec) || endSec <= startSec) return null;
  const span = endSec - startSec;
  if (span < 10 || span > 300) return null;
  const duration = Number(video.durationSec) || 0;
  if (duration > 0 && endSec > duration) return null;
  return { startSec, endSec };
}

function selectVideo(chapterId, recipe) {
  const entry = getVideoEntry('science', chapterId);
  if (!entry || !entry.picks?.length) return null;
  const wanted = new Set(keywords(`${recipe.title} ${(recipe.concepts || []).join(' ')} ${recipe.videoKeywords || ''}`));
  const rapid = (title) => /rapid revision|\b(15|20|25|30)\s*minutes?\b/i.test(title);
  const recap = (title) => /one.?shot|complete chapter|full chapter/i.test(title);
  const duration = (pick) => {
    const seconds = Number(pick.durationSec) || 0;
    return seconds > 0 ? seconds : Number.MAX_SAFE_INTEGER;
  };
  let best = null;
  let bestRank = null;
  for (const pick of entry.picks) {
    const haystack = keywords(`${pick.title || ''} ${pick.validatedTitle || ''} ${pick.channel || ''} ${pick.validatedAuthor || ''}`);
    const overlap = haystack.filter((word) => wanted.has(word)).length;
    const title = `${pick.title || ''} ${pick.validatedTitle || ''}`;
    const tier = rapid(title) ? 0 : recap(title) ? 1 : 2;
    const eligible = overlap >= 4 || tier <= 1;
    const rank = [eligible ? 0 : 1, duration(pick), tier,
      -overlap, -(Number(pick.score) || 0)];
    if (!bestRank || compareRank(rank, bestRank) < 0) {
      bestRank = rank;
      best = { pick, overlap };
    }
  }
  if (!best) return null;
  const videoId = best.pick.id;
  if (!videoId) return null;
  const title = best.pick.title || best.pick.validatedTitle || '';
  const channel = best.pick.channel || best.pick.validatedAuthor || '';
  if (!title || !channel) return null;
  const video = {
    videoId,
    title,
    channel,
    durationSec: Number(best.pick.durationSec) || 0,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    match: best.overlap > 0 ? 'concept-match' : 'chapter-walkthrough',
    note: 'Plays in your browser with the shortest verified chapter recap using the privacy-enhanced youtube-nocookie player; no app or add-on is needed.',
    source: 'youtube-catalog',
    validation: entry.validation,
  };
  const clip = clipWindow(recipe, video);
  if (clip) video.clip = clip;
  return video;
}

function compareRank(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function normalizeRecipe(recipe, chapterId, chapterName) {
  const branch = SCIENCE_BRANCH[chapterId] || 'general';
  return {
    id: recipe.id,
    title: recipe.title,
    chapter: chapterName,
    branch,
    concepts: recipe.concepts || [],
    difficulty: recipe.difficulty || 'simple',
    objective: recipe.objective,
    materialsRequired: recipe.materialsRequired || [],
    steps: (recipe.steps || []).map((step) => ({ action: step.action, watch: step.watch })),
    observationTable: recipe.observationTable,
    expectedResult: recipe.expectedResult,
    explanationLikeIm10: recipe.explanationLikeIm10,
    teacherSolution: recipe.teacherSolution,
    conclusion: recipe.conclusion,
    realLifeConnection: recipe.realLifeConnection,
    safetyNote: recipe.safetyNote,
    video: selectVideo(chapterId, recipe),
  };
}

function fallbackExperiments(chapterId, chapterName) {
  const branch = SCIENCE_BRANCH[chapterId] || 'general';
  const concept = String(chapterName || 'the chapter');
  return [1, 2].map((n) => ({
    id: `exp-${n}`,
    title: n === 1 ? `Investigating ${concept} — Observation and Inference` : `Investigating ${concept} — Model and Test`,
    chapter: chapterName,
    branch,
    concepts: [concept],
    difficulty: 'simple',
    objective: `To plan a safe home or school investigation that tests one idea from ${concept} and records evidence instead of repeating a textbook line.`,
    materialsRequired: ['Notebook', 'Pencil and ruler', 'A safe everyday object to observe'],
    steps: [
      { action: 'Write one clear question that can be answered by watching or measuring something safe.', watch: 'The question names exactly what will be observed.' },
      { action: 'Predict what you expect to happen and write one reason for the prediction.', watch: 'The prediction is separate from the reason.' },
      { action: 'Choose a safe object or set-up and decide what you will measure or look for.', watch: 'One variable is chosen and everything else is kept the same.' },
      { action: 'Run the test and record each observation in a table as it happens.', watch: 'The table has a clear column for every measurement.' },
      { action: 'Compare the result with your prediction and look for a surprise.', watch: 'Any mismatch is noted instead of hidden.' },
      { action: 'Write a short conclusion that uses the evidence you collected.', watch: 'The conclusion points back to the recorded data.' },
    ],
    observationTable: {
      columns: ['What I tested', 'What I observed', 'What it means'],
      rows: [
        ['Before the test', 'Starting condition noted', 'Baseline recorded'],
        ['During the test', 'Change appears', 'Evidence collected'],
        ['After the test', 'Final condition noted', 'Comparison ready'],
      ],
    },
    expectedResult: 'A clear, evidence-based answer to the question, with observations that match what was recorded.',
    explanationLikeIm10: 'A good experiment starts with a small question, a guess, and careful watching. You only believe the answer when your own notes and measurements support it.',
    teacherSolution: {
      whyItWorks: 'Testing one variable at a time and recording evidence keeps the conclusion honest and repeatable.',
      modelAnswer: [
        'State the question and prediction clearly.',
        'Record observations in a table as the test runs.',
        'Use only the recorded evidence in the conclusion.',
      ],
      markingScheme: [
        { marks: 1, point: 'Clear question and prediction' },
        { marks: 1, point: 'Observation table with data' },
        { marks: 1, point: 'Conclusion tied to the evidence' },
      ],
    },
    conclusion: 'The investigation answers its question from recorded evidence, so the conclusion is based on observation rather than assumption.',
    realLifeConnection: 'Doctors, farmers and engineers all test one variable at a time before trusting a result.',
    safetyNote: 'Choose only safe, everyday objects and ask an adult before using heat, sharp tools or chemicals.',
    video: selectVideo(chapterId, { title: concept, concepts: [concept], videoKeywords: concept }),
  }));
}

export function buildScienceExperiments(chapterId, chapterName) {
  const recipes = RECIPES[chapterId];
  if (!Array.isArray(recipes) || !recipes.length) {
    return fallbackExperiments(chapterId, chapterName);
  }
  return recipes.map((recipe) => normalizeRecipe(recipe, chapterId, chapterName));
}
