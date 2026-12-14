// Persona layer: student / teacher / parent. Every learning aid is framed by
// the active persona from the same authored chapter data, so the same aid is
// useful to a learner, a teacher preparing a lesson, and a parent supporting
// at home. No invented content: persona views are derived from outcomes,
// concepts, misconceptions and the aid's declared goal.

import { getAgentSpec } from './registry.js';

export const PERSONAS = {
  student: {
    id: 'student',
    label: 'Student',
    description: 'Learn the concept, see why it matters, and check yourself.',
    defaultLevel: 'eli15',
  },
  teacher: {
    id: 'teacher',
    label: 'Teacher',
    description: 'Teaching objective, board wording, common errors, and mark hints.',
    defaultLevel: 'eli15',
  },
  parent: {
    id: 'parent',
    label: 'Parent',
    description: 'Plain-language view of what your child learns and how to help.',
    defaultLevel: 'eli10',
  },
};

export const PERSONA_IDS = Object.keys(PERSONAS);

export function resolvePersona(value) {
  const id = String(value || '').toLowerCase();
  return PERSONAS[id] ? id : 'student';
}

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

function firstSentence(text) {
  const s = clean(text);
  const match = s.match(/^.{20,180}?[.!?](\s|$)/);
  return match ? match[0].trim() : s;
}

function conceptName(concept) {
  return clean(concept?.name || concept?.title || '');
}

function questionFor(concept) {
  const name = conceptName(concept);
  if (!name) return '';
  return `Can you explain ${name} in your own words and give one example?`;
}

export function personaWhyItHelps(aidId, persona, ctx = {}) {
  const spec = getAgentSpec(aidId);
  const goal = clean(spec?.goal || 'support learning').replace(/\.$/, '');
  const chapter = clean(ctx?.chapter?.name || 'this chapter');
  const topicName = ctx?.topic?.name && ctx.topic.name !== 'Whole chapter' ? ` for ${ctx.topic.name}` : '';
  if (persona === 'teacher') {
    return `Use this ${goal.toLowerCase()}${topicName} in ${chapter} as a ready teaching asset: the objective, board wording and common errors below are pulled from authored lesson content.`;
  }
  if (persona === 'parent') {
    return `A plain-language view of ${goal.toLowerCase()}${topicName} in ${chapter}, so you can see what your child is learning and how to support them at home.`;
  }
  return `This ${goal.toLowerCase()}${topicName} is built from the chapter's authored concepts, worked examples and syllabus topics, so you can study without guessing what matters.`;
}

export function buildPersonaView(aidId, persona, ctx = {}) {
  const spec = getAgentSpec(aidId);
  const outcomes = Array.isArray(ctx.outcomes) ? ctx.outcomes.map(clean).filter(Boolean) : [];
  const concepts = Array.isArray(ctx.concepts) ? ctx.concepts : [];
  const misconceptions = Array.isArray(ctx.misconceptions) ? ctx.misconceptions : [];
  const chapterName = clean(ctx.chapter?.name || 'this chapter');
  const goal = clean(spec?.goal || '');
  const isFocus = Boolean(ctx.topic && ctx.topic.name && ctx.topic.name !== 'Whole chapter');

  if (persona === 'teacher') {
    return {
      persona,
      objective: goal,
      boardWording: outcomes[0] || '',
      markSchemeHint: `Award steps for method and presentation, not only the final answer; use the solved steps and exam questions in this aid as the model.`,
      commonErrors: misconceptions
        .map((m) => (typeof m === 'string' ? m : m.misconception || ''))
        .map(clean)
        .filter(Boolean)
        .slice(0, 3),
      teachingFocus: isFocus ? `Keep the class anchored on ${ctx.topic.name} while linking back to ${chapterName}.` : `Teach in the authored concept order; each concept builds on the previous one.`,
    };
  }

  if (persona === 'parent') {
    return {
      persona,
      whatTheyLearn: firstSentence(ctx.chapter?.summary || outcomes[0] || `The key ideas in ${chapterName}.`),
      askThem: concepts.slice(0, 3).map(questionFor).filter(Boolean),
      supportAtHome: `Ask your child to teach back one idea, then solve one worked example aloud. Praise the steps, not just the answer.`,
      warningSigns: misconceptions
        .map((m) => (typeof m === 'string' ? m : m.misconception || ''))
        .map(clean)
        .filter(Boolean)
        .slice(0, 2),
    };
  }

  return {
    persona,
    studyTip: isFocus
      ? `Study ${ctx.topic.name} first, then use the rest of the chapter to see how it connects.`
      : `Start with the overview aids, then move to practice and finish with Quiz Me.`,
    checkYourself: concepts.slice(0, 2).map(questionFor).filter(Boolean),
    nextStep: isFocus ? `Explain ${ctx.topic.name} aloud, then attempt one exam question on it.` : `Complete one worked example, then attempt one board-style question.`,
  };
}

export function applyPersonaToAids(aids, persona, ctx = {}) {
  const active = resolvePersona(persona);
  return aids.map((aid) => ({
    ...aid,
    whyItHelps: personaWhyItHelps(aid.id, active, ctx),
    personaView: buildPersonaView(aid.id, active, ctx),
  }));
}
