// 50-question golden evaluation for the deterministic Real Numbers ITS.
// Every case is derived from authored lesson content; none invent facts.

import { deriveMasteryMap, emptyLearnerState, recordAttempt } from './mastery.js';

export function buildGoldenCases(seed) {
  const cases = [];
  const concepts = seed.concepts;
  for (const concept of concepts) {
    cases.push({
      id: `explain:${concept.id}`,
      group: 'explain',
      question: `Explain ${concept.name}`,
      expectedIntent: 'explain',
      expectedConceptId: concept.id,
      expectState: 'answered',
    });
    cases.push({
      id: `example:${concept.id}`,
      group: 'example',
      question: `Show a worked example for ${concept.name}`,
      expectedIntent: 'example',
      expectedConceptId: concept.id,
      expectState: 'answered',
    });
    cases.push({
      id: `analogy:${concept.id}`,
      group: 'analogy',
      question: `Give a real-life analogy for ${concept.name}`,
      expectedIntent: 'analogy',
      expectedConceptId: concept.id,
      expectState: 'answered',
    });
    cases.push({
      id: `hint:${concept.id}`,
      group: 'hint',
      question: `Give me a hint on ${concept.name}`,
      expectedIntent: 'hint',
      expectedConceptId: concept.id,
      expectState: 'answered',
      expectHint: true,
    });
  }
  const allQuestions = [...seed.questionRecords, ...seed.quizRecords].filter((q, i, arr) => arr.findIndex((x) => x.id === q.id) === i);
  const questionSample = allQuestions.slice(0, 12);
  for (const question of questionSample) {
    cases.push({
      id: `retrieve:${question.id}`,
      group: 'retrieval',
      question: `Explain the idea needed for this: ${question.question}`,
      expectedIntent: 'explain',
      expectedConceptId: question.conceptId,
      expectState: 'answered',
    });
  }
  for (const concept of concepts) {
    cases.push({
      id: `quiz:${concept.id}`,
      group: 'quiz',
      question: `Quiz me on ${concept.name}`,
      expectedIntent: 'quiz',
      expectedConceptId: concept.id,
      expectState: 'answered',
      expectQuiz: true,
    });
  }
  for (const question of questionSample.slice(0, 6)) {
    cases.push({
      id: `why-wrong:${question.id}`,
      group: 'why-wrong',
      question: `Why is my answer wrong for this question: ${question.question}`,
      expectedIntent: 'why-wrong',
      expectedConceptId: question.conceptId,
      expectedQuestionId: question.id,
      expectState: 'answered',
    });
  }
  cases.push({
    id: 'next-step:1',
    group: 'next-step',
    question: 'What should I learn next?',
    expectedIntent: 'next-step',
    expectState: 'answered',
    expectNextSkill: true,
  });
  cases.push({
    id: 'next-step:2',
    group: 'next-step',
    question: 'What next after this Real Numbers concept?',
    expectedIntent: 'next-step',
    expectState: 'answered',
    expectNextSkill: true,
  });
  cases.push({
    id: 'revision:1',
    group: 'revision',
    question: 'Show my revision queue',
    expectedIntent: 'revision',
    expectState: 'answered',
    expectRevision: true,
  });
  cases.push({
    id: 'revision:2',
    group: 'revision',
    question: 'What should I revise in Real Numbers?',
    expectedIntent: 'revision',
    expectState: 'answered',
    expectRevision: true,
  });
  return cases.slice(0, 50);
}

export function runGoldenEval(seed, engine) {
  const cases = buildGoldenCases(seed);
  let state = emptyLearnerState('golden');
  state = recordAttempt(state, { conceptId: 'number-family', questionId: seed.questionRecords[0]?.id || null, correct: true, now: 1700000000000 });
  state = recordAttempt(state, { conceptId: 'hcf-division-algorithm', questionId: seed.questionRecords[1]?.id || null, correct: false, now: 1700000001000 });
  const results = cases.map((item) => {
    const response = engine.ask({
      question: item.question,
      questionId: item.expectedQuestionId || null,
      state,
      userId: 'golden',
      now: 1700000002000,
    });
    const checks = {
      intent: response.intent === item.expectedIntent,
      concept: item.expectedConceptId ? response.concept?.id === item.expectedConceptId : true,
      state: !item.expectState || response.state === item.expectState,
      source: response.state === 'answered' ? Boolean(response.sourceId) || !item.expectedConceptId : true,
      hint: !item.expectHint || Boolean(response.hint?.text),
      quiz: !item.expectQuiz || Boolean(response.quiz?.question),
      nextSkill: !item.expectNextSkill || Boolean(response.nextSkill || response.answer.includes('next')),
      revision: !item.expectRevision || Boolean(response.revision),
    };
    return { ...item, passed: Object.values(checks).every(Boolean), checks, response: {
      intent: response.intent,
      conceptId: response.concept?.id || null,
      state: response.state,
      confidence: response.confidence,
      sourceId: response.sourceId,
    } };
  });

  // Fallback behaviour probes are reported separately from the 50-question golden set.
  const outOfSyllabus = ['Explain photosynthesis in plants', 'What is the French Revolution?'];
  const fallbackProbes = outOfSyllabus.map((question) => {
    const response = engine.ask({ question, state, userId: 'golden-out', now: 1700000003000 });
    return { question, state: response.state, ok: response.state === 'out_of_syllabus' && response.sources.length === 0, confidence: response.confidence };
  });

  const passed = results.filter((item) => item.passed).length;
  const total = results.length;
  return {
    ok: true,
    deterministic: true,
    total,
    passed,
    failed: total - passed,
    accuracy: total ? Math.round((passed / total) * 1000) / 1000 : 0,
    answered: results.filter((r) => r.response.state === 'answered').length,
    fallbackCount: results.filter((r) => ['fallback', 'clarification'].includes(r.response.state)).length,
    outOfSyllabusCount: results.filter((r) => r.response.state === 'out_of_syllabus').length,
    fallbackProbes,
    fallbackProbesPassed: fallbackProbes.filter((p) => p.ok).length,
    cases: results,
    masteryAfterSample: deriveMasteryMap(seed, state, 1700000002000).average,
  };
}
