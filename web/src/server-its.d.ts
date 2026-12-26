declare module '*/its/seed.js' {
  export const ITS_SUBJECT_ID: string;
  export const ITS_CHAPTER_ID: string;
  export function getRealNumbersSeed(): any;
  export function setRealNumbersSeedLoader(loader: (() => any) | null): void;
  export function buildRealNumbersSeed(lesson: any, questions: any[]): any;
  export function scoreConceptMatch(concept: any, query: string): number;
  export function resetSeedCache(): void;
}

declare module '*/its/tutor.js' {
  export function createItsEngine(seed: any): any;
  export function getItsEngine(seed?: any): any;
  export function detectItsIntent(question: string, opts?: any): string;
  export function buildHintLadder(seed: any, opts?: any): any;
  export const FOLLOW_UP_ACTIONS: string[];
}

declare module '*/its/mastery.js' {
  export function emptyLearnerState(userId?: string): any;
  export function recordAttempt(state: any, payload: any): any;
  export function deriveMasteryMap(seed: any, state: any, now?: number): any;
  export function conceptMastery(record: any): number;
  export function conceptState(seed: any, state: any, conceptId: string): string;
  export function prerequisitesMet(seed: any, state: any, conceptId: string): boolean;
  export function nextBestSkill(seed: any, state: any, now?: number): any;
  export function mistakeNotebook(state: any, opts?: any): any[];
  export function revisionQueue(seed: any, state: any, opts?: any): any;
  export function selectAdaptiveQuiz(seed: any, state: any, opts?: any): any[];
  export function publicQuizQuestion(seed: any, question: any): any;
  export function gradeItsQuiz(seed: any, state: any, payload: any): any;
  export function buildItsFlashcards(seed: any, state: any, opts?: any): any[];
  export function buildSkillMap(seed: any, state: any, now?: number): any;
}

declare module '*/its/eval.js' {
  export function buildGoldenCases(seed: any): any[];
  export function runGoldenEval(seed: any, engine: any): any;
}
