// Deterministic outcome synthesizer for Learning Aids.
// Observe authored facts -> think about the persona's goal -> act with a polished
// explanation. Full source passages stay in `evidence`; they are never pasted
// into the learner-facing answer.

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const STOP = new Set([
  'about', 'after', 'again', 'also', 'and', 'any', 'are', 'because', 'been', 'before', 'being', 'between',
  'both', 'but', 'can', 'could', 'did', 'does', 'doing', 'done', 'for', 'from', 'had', 'has', 'have', 'here',
  'how', 'into', 'its', 'just', 'like', 'more', 'most', 'not', 'now', 'off', 'once', 'only', 'other', 'our',
  'out', 'over', 'own', 'same', 'should', 'some', 'such', 'than', 'that', 'the', 'their', 'them', 'then',
  'there', 'these', 'they', 'this', 'those', 'through', 'too', 'under', 'until', 'very', 'was', 'were',
  'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your',
  'chapter', 'question', 'answer', 'explain', 'tell', 'give', 'find', 'help', 'please', 'really', 'much',
]);

function tokens(text) {
  return clean(text).toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length >= 3 && !STOP.has(word));
}

function overlap(aTokens, text) {
  const other = new Set(tokens(text));
  let score = 0;
  for (const token of aTokens) if (other.has(token)) score += 1;
  return score;
}

function unique(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const text = clean(value);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

function sentence(text, fallback = '') {
  const value = clean(text) || clean(fallback);
  if (!value) return '';
  return /[.!?]$/.test(value) ? value : `${value}.`;
}

function lowerFirst(text) {
  const value = clean(text);
  if (!value) return '';
  if (/^[A-Z]{2,}/.test(value)) return value;
  return value.charAt(0).toLowerCase() + value.slice(1);
}

function firstSentence(text) {
  const value = clean(text);
  if (!value) return '';
  const match = value.match(/^.*?[.!?](?:\s|$)/);
  return clean(match ? match[0] : value);
}

function conceptName(concept) {
  return clean(concept?.name || concept?.title || '');
}

function conceptCore(concept) {
  if (!concept) return '';
  return clean(
    concept.purpose
    || concept.explanation
    || concept.real_life_application
    || concept.real_life_example
    || concept.day_to_day_usage?.[0]
    || '',
  );
}

function conceptKeyPoints(concept) {
  if (!concept) return [];
  const read = (value) => (Array.isArray(value) ? value : [value]).map(clean).filter(Boolean);
  return unique([
    ...read(concept.key_points),
    ...read(concept.purpose),
    ...read(concept.day_to_day_usage).slice(0, 2),
  ]).slice(0, 5);
}

function selectConcept(lesson, questionTokens, focusName) {
  const concepts = Array.isArray(lesson?.concepts) ? lesson.concepts : [];
  if (!concepts.length) return null;
  const focus = clean(focusName).toLowerCase();
  const exact = concepts.find((concept) => conceptName(concept).toLowerCase() === focus);
  if (exact) return exact;
  let best = concepts[0];
  let bestScore = -1;
  for (const concept of concepts) {
    const name = conceptName(concept);
    const score = overlap(questionTokens, `${name} ${name} ${conceptCore(concept)}`) + (focus && name.toLowerCase().includes(focus) ? 2 : 0);
    if (score > bestScore) {
      best = concept;
      bestScore = score;
    }
  }
  return best;
}

function selectFormula(lesson, questionTokens, focusName) {
  const rows = Array.isArray(lesson?.notes?.formula_sheet) ? lesson.notes.formula_sheet : [];
  if (!rows.length) return null;
  const focusTokens = tokens(focusName);
  let best = null;
  let bestScore = 0;
  for (const row of rows) {
    const blob = `${row?.name || ''} ${row?.formula || ''} ${row?.note || ''}`;
    const score = overlap(questionTokens, blob) * 2 + overlap(focusTokens, blob);
    if (score > bestScore) {
      best = row;
      bestScore = score;
    }
  }
  return bestScore > 0 ? best : rows[0];
}

function selectWorked(lesson, questionTokens, focusName) {
  const items = Array.isArray(lesson?.worked_examples) ? lesson.worked_examples : [];
  if (!items.length) return null;
  const focusTokens = tokens(focusName);
  let best = items[0];
  let bestScore = -1;
  for (const item of items) {
    const blob = `${item?.topic || ''} ${item?.title || ''} ${item?.problem || ''}`;
    const score = overlap(questionTokens, blob) * 2 + overlap(focusTokens, blob);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

function selectOutcomes(lesson, questionTokens, focusName, max = 3) {
  const outcomes = unique((Array.isArray(lesson?.outcomes) ? lesson.outcomes : []).map(clean));
  if (!outcomes.length) return [];
  const focusTokens = tokens(focusName);
  return outcomes
    .map((outcome, index) => ({
      outcome,
      index,
      score: overlap(questionTokens, outcome) * 2 + overlap(focusTokens, outcome),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, max)
    .map((item) => item.outcome);
}

function normalizeMisconception(value) {
  if (!value) return '';
  if (typeof value === 'string') return clean(value);
  return clean(value.misconception || value.statement || value.error || value.correction || '');
}

function selectMisconception(lesson, formula) {
  const list = Array.isArray(lesson?.misconceptions) ? lesson.misconceptions : [];
  const first = list.map(normalizeMisconception).filter(Boolean)[0];
  if (first) return first;
  if (formula?.note) return `Do not ignore the condition attached to the formula: ${formula.note}`;
  return '';
}

function displayFocusName({ questionTokens, focusName, formula, concept, chapter }) {
  if (formula?.name) {
    const formulaName = clean(formula.name).replace(/\s*\([^)]*\)\s*$/, '');
    const formulaTokens = tokens(formulaName);
    const formulaHits = overlap(questionTokens, formulaName);
    const focusHits = overlap(questionTokens, focusName);
    const formulaCoverage = formulaTokens.length ? formulaHits / formulaTokens.length : 0;
    const focusTokens = tokens(focusName);
    const focusCoverage = focusTokens.length ? focusHits / focusTokens.length : 0;
    if (formulaHits > 0 && formulaCoverage > focusCoverage) return formulaName;
  }
  return clean(focusName) || conceptName(concept) || clean(chapter?.name) || 'this topic';
}

function buildEvidence(chunks, primary) {
  const list = Array.isArray(chunks) && chunks.length ? chunks : (primary ? [primary] : []);
  return list
    .map((chunk) => ({
      chunkId: chunk.id || chunk.chunkId || '',
      title: clean(chunk.title) || 'Source passage',
      type: chunk.type || chunk.kind || 'source',
      chapter: chunk.chapterName || '',
      page: chunk.page ?? null,
      book: chunk.book ?? '',
      text: clean(chunk.text || chunk.content || ''),
    }))
    .filter((item) => item.text);
}

function buildReasoning({ focusLabel, chapterName, concept, formula, outcomes, misconception, worked, persona }) {
  const idea = firstSentence(conceptCore(concept));
  const keyPoints = conceptKeyPoints(concept);
  const formulaLine = formula
    ? `${formula.name}: ${formula.formula}. ${formula.note || ''}`.trim()
    : '';
  const goal = outcomes[0] || `understand and apply ${focusLabel}`;
  const observe = [
    `Chapter: ${chapterName}. Focus: ${focusLabel}.`,
    outcomes.length ? `Authored learning outcomes: ${outcomes.join(' | ')}` : 'No separate outcomes were authored; using the concept map.',
    formula ? `Matched formula row: ${formula.name}.` : 'No formula row matched; reasoning uses the authored concept explanation.',
    worked ? `Matched worked example: ${clean(worked.topic || worked.title || 'chapter example')}.` : 'No worked example matched directly.',
  ];
  const think = {
    student: `A student needs a clear mental model, the reason the rule works, a usable method, one warning, and a self-check for ${focusLabel}.`,
    teacher: `A teacher needs the objective, board-ready explanation, reasoning that earns marks, and the misconception to address while teaching ${focusLabel}.`,
    parent: `A parent needs a plain-language explanation, a real-life anchor, and a simple way to check understanding of ${focusLabel} at home.`,
  }[persona] || `Explain ${focusLabel} clearly and purposefully.`;
  const act = [
    `Synthesized a ${persona} explanation from outcomes, concept structure, formula metadata and example context.`,
    'Kept full source text in evidence and citations instead of pasting it into the answer.',
  ];
  return {
    observe,
    think: [think],
    act,
    facts: { idea, keyPoints, formulaLine, goal, misconception, worked },
  };
}

function formulaExplanation(formula, focusLabel) {
  if (!formula) return `Use the rule for ${focusLabel} exactly as defined in the chapter, then justify each step from the given information.`;
  return `The chapter formula sheet gives ${formula.name} as ${formula.formula}. Read each symbol as a quantity in the problem, substitute only after the units agree, and then interpret the result in the context of the question.${formula.note ? ` Remember the condition: ${formula.note}` : ''}`;
}

function studentAnswer({ focusLabel, chapterName, facts, persona, followUp }) {
  const { idea, keyPoints, formulaLine, formula, misconception, worked } = facts;
  const lines = [];
  lines.push(`## Big idea`);
  lines.push(
    `${focusLabel} is easier when you first decide what the question is measuring. ${idea ? `${sentence(idea)} ` : ''}In ${chapterName}, this idea is not a sentence to memorise: it is the reasoning you use to choose a method, justify it, and check the result.`,
  );
  if (keyPoints.length) {
    lines.push(...keyPoints.slice(0, 4).map((point) => `- ${sentence(point)}`));
  }
  lines.push(`## Why it works`);
  lines.push(formulaExplanation(formula, focusLabel));
  if (formulaLine) lines.push(`**Formula anchor:** ${formulaLine}`);
  lines.push(
    'The formula is a compact summary of a relationship: identify what changes, what stays fixed, and which quantity the question asks for before substituting numbers.',
  );
  lines.push(`## How to use it`);
  lines.push(`1. Read the question and name the quantity being asked in ${focusLabel}.`);
  lines.push(`2. Choose the relevant relation${formulaLine ? ` from ${formulaLine.split(':')[0]}` : ''} and write it before substituting values.`);
  lines.push('3. Substitute carefully, keeping units consistent, and simplify one step at a time.');
  lines.push('4. State the final answer with the correct unit and check whether it makes sense in the chapter context.');
  if (worked) {
    lines.push(`## Worked example`);
    lines.push(`Use the chapter example "${clean(worked.topic || worked.title || 'Worked example')}" as a model. ${sentence(clean(worked.problem || ''))}`);
  }
  if (misconception) {
    lines.push(`## Common mistake`);
    lines.push(`${sentence(misconception)} Pause and ask whether the condition stated in the rule is actually satisfied before you continue.`);
  }
  lines.push(`## Exam framing`);
  lines.push(`Write the formula or definition first, show the substitution or reasoning, then finish with a clear concluding line and the correct unit. That sequence is what earns method marks.`);
  lines.push(`## Check yourself`);
  lines.push(followUp
    ? `Explain ${focusLabel} again in your own words, then add one detail that was not in your first answer.`
    : `Close the notes and explain ${focusLabel} in three sentences: what it means, why the method works, and where it is used.`);
  return lines.join('\n\n');
}

function teacherAnswer({ focusLabel, chapterName, facts }) {
  const { idea, keyPoints, formulaLine, misconception, goal } = facts;
  const lines = [];
  lines.push(`## Teaching objective`);
  lines.push(`By the end of this segment, students should be able to ${sentence(lowerFirst(goal))} They should also be able to justify each step for ${focusLabel} in ${chapterName}.`);
  lines.push(`## Board-ready explanation`);
  lines.push(`${idea ? sentence(idea) : `${focusLabel} is a core relationship in ${chapterName}.`} Build the board explanation in this order: define the key quantity, state the relationship, show why it follows, then apply it to the given data.`);
  if (keyPoints.length) {
    lines.push(...keyPoints.slice(0, 3).map((point) => `- ${sentence(point)}`));
  }
  lines.push(`## Reasoning and marking points`);
  lines.push(`1. **State** the relevant formula or definition${formulaLine ? `: ${formulaLine}` : ' clearly.'}`);
  lines.push(`2. **Apply** it by identifying the known and unknown quantities for ${focusLabel}.`);
  lines.push('3. **Explain** why the chosen rule fits the conditions in the question.');
  lines.push('4. **Conclude** with a final statement and correct unit; award method marks for the visible sequence, not only the final number.');
  if (misconception) {
    lines.push(`## Misconception clinic`);
    lines.push(`Address this error explicitly: ${sentence(misconception)} Ask a student to state the condition that makes the statement valid, then correct the statement together.`);
  }
  lines.push(`## Classroom check`);
  lines.push(`Pose one quick question: "How would you decide which relationship to use for ${focusLabel}, and how would you check the result?" Use two student responses to contrast a memorised rule with a justified method.`);
  return lines.join('\n\n');
}

function parentAnswer({ focusLabel, chapterName, facts }) {
  const { idea, misconception, worked } = facts;
  const lines = [];
  lines.push(`## What your child is learning`);
  lines.push(`Your child is learning ${focusLabel} in ${chapterName}. In plain language, ${idea ? lowerFirst(idea) : `this is the chapter's way of explaining and applying the main idea step by step.`} The goal is not only to remember a rule, but to understand when and why it applies.`);
  lines.push(`## Why it matters`);
  lines.push(`This topic appears in school exams and in everyday reasoning. If your child can explain the idea in their own words, they are much less likely to depend on memorising an answer they do not understand.`);
  lines.push(`## Simple example`);
  lines.push(worked
    ? `Ask your child to walk you through the chapter example "${clean(worked.topic || worked.title || 'worked example')}" aloud, one step at a time.`
    : `Ask your child to connect ${focusLabel} to one real object or situation they already know, then explain the rule in simple language.`);
  lines.push(`## How to help at home`);
  lines.push(`- Ask for a one-minute explanation without looking at the book.`);
  lines.push(`- Ask them to point out the formula or rule they used and why it fits.`);
  lines.push(`- If they make a mistake, ask them to check the condition and units before correcting the answer.`);
  lines.push(`## What to ask`);
  lines.push(`"What is the main idea here, why does it work, and how would you solve one question on your own?"`);
  if (misconception) {
    lines.push(`## Watch for`);
    lines.push(`A common slip is: ${sentence(misconception)} If you notice this, ask your child to check the conditions of the rule instead of simply memorising a correction.`);
  }
  return lines.join('\n\n');
}

function simpleSummary({ focusLabel, facts }) {
  const { idea, formulaLine } = facts;
  const parts = [`In simple words, ${focusLabel} is best understood by asking what quantity the problem is about and which relationship connects the known values to it.`];
  if (idea) parts.push(sentence(idea));
  if (formulaLine) parts.push(`The formula sheet summary is ${formulaLine}`);
  return parts.join(' ');
}

export function synthesizeOutcome({
  question = '',
  persona = 'student',
  chapter = {},
  lesson = null,
  focusName = '',
  chunks = [],
  followUp = false,
  prior = [],
  primary = null,
} = {}) {
  const activePersona = ['student', 'teacher', 'parent'].includes(persona) ? persona : 'student';
  const chapterName = clean(chapter?.name) || 'this chapter';
  const questionTokens = tokens(`${question} ${focusName}`);
  const concept = selectConcept(lesson, questionTokens, focusName);
  const formula = selectFormula(lesson, questionTokens, focusName);
  const worked = selectWorked(lesson, questionTokens, focusName);
  const outcomes = selectOutcomes(lesson, questionTokens, focusName);
  const focusLabel = displayFocusName({ questionTokens, focusName, formula, concept, chapter });
  const misconception = selectMisconception(lesson, formula);
  const evidence = buildEvidence(chunks, primary);
  const reasoning = buildReasoning({
    focusLabel,
    chapterName,
    concept,
    formula,
    outcomes,
    misconception,
    worked,
    persona: activePersona,
  });
  const facts = { ...reasoning.facts, formula };
  const output = activePersona === 'teacher'
    ? teacherAnswer({ focusLabel, chapterName, facts })
    : activePersona === 'parent'
      ? parentAnswer({ focusLabel, chapterName, facts })
      : studentAnswer({ focusLabel, chapterName, facts, persona: activePersona, followUp });

  const priorUser = (Array.isArray(prior) ? prior : []).filter((m) => m.role === 'user').map((m) => m.content);
  const expandedExplanation = [
    ...(priorUser.length ? [`Earlier question: ${clean(priorUser[0])}`] : []),
    `To go deeper on ${focusLabel}, separate the explanation into three layers.`,
    `First, meaning: ${facts.idea ? sentence(facts.idea) : `${focusLabel} describes a relationship between quantities in ${chapterName}.`}`,
    facts.formulaLine ? `Second, structure: ${facts.formulaLine} This matters because it tells you exactly which quantities must be identified before you substitute.` : 'Second, structure: state the definition, connect it to the given information, and justify the method before calculating.',
    `Third, transfer: use the method on a new question, check units and conditions, and explain why the result answers what was asked.`,
  ].join(' ');

  return {
    answer: output,
    simpleExplanation: simpleSummary({ focusLabel, facts }),
    stepByStep: [
      `Identify what is asked about ${focusLabel}.`,
      facts.formulaLine ? `Write the relation from the formula sheet.` : `State the definition or rule that connects the given information.`,
      'Substitute or reason step by step without skipping conditions.',
      'Check units, sign or context, then write the conclusion.',
    ],
    keyPoints: unique([
      ...(facts.keyPoints || []),
      facts.idea ? sentence(facts.idea) : '',
      facts.formulaLine || '',
      facts.goal ? `Exam goal: ${sentence(lowerFirst(facts.goal))}` : '',
    ]),
    whyItMatters: activePersona === 'parent'
      ? `Understanding ${focusLabel} helps your child connect school work to everyday situations and explain answers instead of memorising them.`
      : `Mastering ${focusLabel} helps you choose the right method, explain your reasoning, and answer board questions with confidence.`,
    example: worked
      ? `Chapter example "${clean(worked.topic || worked.title || 'Worked example')}": ${sentence(clean(worked.problem || ''))}`
      : `Apply ${focusLabel} to a real situation from the chapter and justify each step.`,
    focusConcept: focusLabel,
    expandedExplanation,
    evidence,
    agentTrace: {
      observe: reasoning.observe,
      think: reasoning.think,
      act: reasoning.act,
    },
    evidenceCount: evidence.length,
  };
}

export function polishChapterOverview({ chapter = {}, lesson = null, concepts = [], outcomes = [] } = {}) {
  const name = clean(chapter?.name) || 'this chapter';
  const learningOutcomes = unique(
    (Array.isArray(outcomes) && outcomes.length ? outcomes : lesson?.outcomes || []).map(clean),
  );
  const conceptNames = unique((Array.isArray(concepts) ? concepts : lesson?.concepts || []).map(conceptName));
  const parts = [`In this chapter, you will understand ${name}.`];
  let length = parts[0].length;
  let addedOutcome = false;
  for (const outcome of learningOutcomes) {
    const clause = `${addedOutcome ? 'You will also learn to' : 'You will learn to'} ${lowerFirst(outcome)}.`;
    if (length + clause.length + 1 > 240) break;
    parts.push(clause);
    length += clause.length + 1;
    addedOutcome = true;
    if (parts.length >= 3) break;
  }
  if (!addedOutcome) {
    const fallback = conceptNames.length
      ? `You will learn the key ideas behind ${conceptNames.slice(0, 2).join(' and ')} and connect them to exam questions.`
      : 'You will learn the key ideas, their reasoning, and how to apply them in exam questions.';
    parts.push(fallback);
    length += fallback.length + 1;
  }
  const closing = 'Use this overview as your map before studying each idea.';
  if (length + closing.length + 1 <= 240) parts.push(closing);
  return parts.join(' ');
}