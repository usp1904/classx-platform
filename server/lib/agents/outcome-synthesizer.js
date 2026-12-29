// Deterministic expert-outcome synthesizer for Learning Aids.
// Observe the authored lesson facts and the user's actual question -> think
// about what that persona needs -> act with a specific, teachable answer.
// Full source passages stay in `evidence`; they are never pasted into the
// learner-facing answer.

import { analyzeTutorQuestion, tokenSet } from './tutor-understanding.js';

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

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
    concept.explanation
    || concept.purpose
    || concept.real_life_application
    || concept.real_life_example
    || (Array.isArray(concept.key_points) ? concept.key_points[0] : '')
    || '',
  );
}

function conceptKeyPoints(concept) {
  if (!concept) return [];
  const read = (value) => (Array.isArray(value) ? value : [value]).map(clean).filter(Boolean);
  return unique([
    ...read(concept.key_points),
    ...read(concept.purpose),
    ...read(concept.explanation),
  ]).slice(0, 5);
}

function conceptRealLife(concept) {
  if (!concept) return '';
  const candidates = [
    concept.real_life_application,
    concept.real_life_example,
    ...(Array.isArray(concept.day_to_day_usage) ? concept.day_to_day_usage : []),
  ].map(clean).filter(Boolean);
  return candidates[0] || '';
}

function normalizeMisconception(value) {
  if (!value) return '';
  if (typeof value === 'string') return clean(value);
  return clean(value.misconception || value.statement || value.error || value.correction || '');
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

function selectedPartsFor(formula, measures) {
  if (!formula) return [];
  const parts = clean(formula.formula).split(/\n|;\s*/).map(clean).filter(Boolean);
  if (!measures.length || !parts.length) return parts;
  const matched = parts.filter((part) => {
    const lower = part.toLowerCase();
    return measures.some((measure) => {
      if (measure === 'csa') return /\bcsa\b|curved/.test(lower);
      if (measure === 'tsa') return /\btsa\b|total/.test(lower);
      if (measure === 'lsa') return /\blsa\b|lateral/.test(lower);
      if (measure === 'volume') return /\bv\b|volume/.test(lower);
      if (measure === 'slant') return /slant|l\s*=/.test(lower);
      if (measure === 'surface') return /\bcsa\b|\btsa\b|\blsa\b|surface/.test(lower);
      return false;
    });
  });
  return matched.length ? matched : parts;
}

function hasCsaTsa(formula) {
  if (!formula) return false;
  const text = clean(formula.formula);
  return /\bcsa\b/i.test(text) && /\btsa\b/i.test(text);
}

function isConeFocus(focusLabel, formula) {
  const text = clean(`${focusLabel} ${formula?.name || ''}`).toLowerCase();
  return /\bcone\b/.test(text) && !/frustum/.test(text);
}

function isSolidGeometry({ focusLabel = '', formula = null } = {}) {
  const text = clean(
    `${focusLabel} ${formula?.name || ''} ${formula?.formula || ''} ${formula?.note || ''}`,
  ).toLowerCase();
  return /\b(cone|cylinder|sphere|hemisphere|frustum|cuboid|cube|surface area|curved surface|lateral surface|slant height|volume)\b/.test(text);
}

function competitiveShortcut({ focusLabel, formula, geometry }) {
  if (formula && geometry) {
    if (hasCsaTsa(formula)) {
      return 'Keep π symbolic until the last step, cancel common factors in ratios, and convert all lengths to one unit before substituting.';
    }
    return 'Keep π or the radical symbolic until the end, cancel common factors before multiplying, and use a quick unit check to reject a wrong formula.';
  }
  if (formula) {
    return 'Memorise the structure of the formula, substitute in one line, and use a quick unit or limiting-case check to confirm the result.';
  }
  return `Reduce ${focusLabel} to a one-line test, eliminate options that violate the definition or condition, and justify the elimination.`;
}

function applyDepthTone(direct, { focusLabel, formula, concept, analysis }) {
  if (analysis.depth === 'eli5') {
    return `In very simple words: ${everydayAnalogy({ focusLabel, formula, concept })} ${direct}`;
  }
  if (analysis.depth === 'competitive') {
    return `${direct} Competitive shortcut: ${competitiveShortcut({
      focusLabel,
      formula,
      geometry: isSolidGeometry({ focusLabel, formula }),
    })}`;
  }
  return direct;
}

function formulaAnchor({ formula, focusLabel, measures }) {
  if (!formula) return '';
  const parts = selectedPartsFor(formula, measures);
  const formulaText = parts.length ? parts.join('; ') : clean(formula.formula);
  const prefix = formula.name && !clean(focusLabel).toLowerCase().includes(clean(formula.name).toLowerCase())
    ? `${formula.name}: `
    : '';
  return `${prefix}${formulaText}${formula.note ? ` ${sentence(formula.note)}` : ''}`;
}

function buildDirectAnswer({ focusLabel, formula, formulaParts, concept, analysis }) {
  const measures = analysis.measures;
  const parts = formulaParts.length ? formulaParts : (formula ? selectedPartsFor(formula, measures) : []);
  const formulaText = parts.join('; ');
  const lower = clean(`${focusLabel} ${formula?.name || ''}`).toLowerCase();
  let direct = '';

  if (analysis.intent === 'compare' && hasCsaTsa(formula)) {
    const csa = parts.find((part) => /\bcsa\b|curved/i.test(part)) || 'CSA = curved surface area only';
    const tsa = parts.find((part) => /\btsa\b|total/i.test(part)) || 'TSA = curved surface area + base area';
    const cone = /\bcone\b/.test(lower) && !/frustum/.test(lower);
    direct = `The difference is what each formula counts. ${csa} covers the curved surface only, so it leaves out the circular base${cone ? ' (πr²)' : ''}. ${tsa} adds that base (and any other end face the solid has) to the curved surface${cone ? ': πr(l + r) = πrl + πr²' : ''}.`;
  } else if (analysis.intent === 'why' && formula) {
    if (/1\/3|one-third/.test(clean(formula.formula).toLowerCase()) && /\bcone\b/.test(lower) && /volume|\bv\b/.test(lower)) {
      direct = `A cone's volume uses 1/3 because the cone is exactly one-third of a cylinder that has the same base and the same height: ${formulaText}. That comparison gives V = (1/3)πr²h, not one-half of the cylinder.`;
    } else if (hasCsaTsa(formula)) {
      direct = `The rule works because it separates the surfaces you can actually see. CSA counts only the curved surface, while TSA adds the circular base; that is why ${formulaText} has an extra base term.`;
    } else {
      direct = `${formula.note ? sentence(formula.note) : ''}${formula.usage ? ` ${sentence(formula.usage)}` : ''}The formula is the chapter's compact relationship for ${focusLabel}: identify the quantities it links, then substitute only after the conditions are satisfied.`.trim();
    }
  } else if (formula) {
    const what = analysis.measures.includes('surface') && !analysis.measures.includes('volume')
      ? 'For surface area, decide first whether the problem asks for the curved surface only (CSA/LSA) or the total surface including the base/ends (TSA).'
      : '';
    direct = `To work out ${focusLabel}, use the formula ${formulaText}. ${formula.note ? `Condition to check: ${sentence(formula.note)} ` : ''}${what}`
      .replace(/\s+/g, ' ')
      .trim();
  } else {
    const idea = firstSentence(conceptCore(concept));
    direct = idea || `The key idea of ${focusLabel} is to connect the definition, the reason it works, and the method you use in a question.`;
  }

  return applyDepthTone(direct, { focusLabel, formula, concept, analysis });
}

function buildWhy({ focusLabel, formula, formulaParts, concept, analysis }) {
  const parts = formulaParts.length ? formulaParts : (formula ? selectedPartsFor(formula, analysis.measures) : []);
  const lower = clean(`${focusLabel} ${formula?.name || ''} ${formula?.formula || ''}`).toLowerCase();
  const lines = [];

  if (formula) {
    if (hasCsaTsa(formula)) {
      const csa = parts.find((part) => /\bcsa\b|curved/i.test(part)) || 'CSA';
      const tsa = parts.find((part) => /\btsa\b|total/i.test(part)) || 'TSA';
      if (isConeFocus(focusLabel, formula)) {
        lines.push(`${sentence(csa)} measures only the curved wrapper of the cone, so the circular base is not counted. ${sentence(tsa)} is the total surface: it is the curved area plus the base, which is why TSA = πrl + πr² = πr(l + r).`);
      } else {
        lines.push(`${sentence(csa)} measures only the curved or lateral surface. ${sentence(tsa)} adds the end face or base area; this is why the total is larger than the curved surface alone.`);
      }
    }
    const formulaText = clean(formula.formula).toLowerCase();
    if (/1\/3|one-third/.test(formulaText) && /\bcone\b/.test(lower) && /volume|\bv\b/.test(lower)) {
      lines.push('The 1/3 factor compares the cone with a cylinder of the same base and height: the cone has exactly one-third of that cylinder\'s volume. That relationship is also why the common error of calling it one-half is wrong.');
    }
    if (formula.note) lines.push(sentence(formula.note));
    if (formula.usage) lines.push(sentence(formula.usage));
    lines.push(`Read ${formula.name} as a relationship between quantities: identify what each symbol measures, check the condition in the note, and then substitute. The method works because every step is tied to that relationship rather than to a memorised number.`);
  } else {
    const idea = firstSentence(conceptCore(concept));
    if (idea) lines.push(sentence(idea));
    const keyPoints = conceptKeyPoints(concept).slice(0, 2);
    for (const point of keyPoints) lines.push(sentence(point));
    lines.push(`The reasoning matters because ${focusLabel} is not a list of facts: once you can explain the connection in your own words, you can choose the right method in an unfamiliar question.`);
  }

  if (!lines.length) {
    lines.push(`The method works because it follows the definition of ${focusLabel}, keeps the given information fixed, and checks the final result against what the question asked.`);
  }
  return lines.join(' ');
}

function buildMethodSteps({ focusLabel, formula, formulaParts, worked, concept, analysis }) {
  const parts = formulaParts.length ? formulaParts : (formula ? selectedPartsFor(formula, analysis.measures) : []);
  const measures = analysis.measures;
  const steps = [];
  const geometry = isSolidGeometry({ focusLabel, formula });

  if (formula) {
    const formulaText = parts.join('; ') || clean(formula.formula);
    const asksSurface = measures.includes('surface') || measures.includes('tsa') || measures.includes('csa') || measures.includes('lsa');
    const asksVolume = measures.includes('volume');
    steps.push(`Identify exactly what is asked about ${focusLabel}: write down the given quantities and the unknown.${asksSurface && geometry ? ' Decide whether the question wants only the curved surface (CSA/LSA) or the total surface (TSA), which includes the base/ends.' : ''}${asksVolume && geometry ? ' For volume, use cubic units and check whether the solid is being melted/recast.' : ''}`);
    steps.push(`Write the relevant formula before substituting anything: ${formulaText}.`);
    const slantNote = formula.note && /l\s*=|slant/i.test(formula.note)
      ? formula.note
      : '';
    if (slantNote) steps.push(`If the slant height is not given directly, find it first from the condition: ${sentence(slantNote)}`);
    else if (formula.note) steps.push(`Check the condition or assumption attached to the formula: ${sentence(formula.note)}`);
    steps.push(geometry
      ? 'Substitute the given values carefully, keeping all lengths in the same unit. Show the substitution so the method earns marks.'
      : 'Substitute the given values carefully and keep units consistent. Show the substitution so the method earns marks.');
    steps.push(geometry
      ? `Simplify one step at a time, then write a concluding line with the correct unit${asksSurface ? '; for TSA, double-check that the base/end has been added.' : ''}.`
      : 'Simplify one step at a time, then write a concluding line that states the result and its unit when one applies.');
    if (worked?.solution?.length) {
      const workedStep = worked.solution.find((line) => /^step\s*\d|formula|substitut/i.test(line)) || worked.solution[0];
      if (workedStep) steps.push(`Use the worked example as a model: ${sentence(workedStep)}`);
    }
  } else {
    if (worked?.solution?.length >= 2) {
      steps.push(...unique(worked.solution.map((line) => clean(line)).filter((line) => line.length >= 8)).slice(0, 6));
    } else {
      for (const point of conceptKeyPoints(concept).slice(0, 3)) steps.push(sentence(point));
    }
    if (steps.length < 3) {
      steps.push(`Write what the question gives and what it asks about ${focusLabel}.`);
      steps.push(`Recall the definition or rule for ${focusLabel} and apply it to those values.`);
      steps.push(`Check the result against the question and state the conclusion clearly.`);
    }
  }

  if (analysis.depth === 'competitive') {
    steps.push(`Competitive shortcut: ${competitiveShortcut({ focusLabel, formula, geometry })}`);
  }
  return steps;
}

function buildWorkedExample({ focusLabel, worked, concept, analysis }) {
  if (worked) {
    const lines = [];
    const title = clean(worked.title);
    if (title) lines.push(`**${title}**`);
    if (worked.problem) lines.push(worked.problem);
    const solution = unique((worked.solution || []).map(clean).filter(Boolean));
    if (solution.length) {
      lines.push(...solution.slice(0, 12).map((line) => line.replace(/^Step\s*(\d+)\s*[:.-]?\s*/i, 'Step $1: ')));
    }
    if (worked.finalAnswer) lines.push(`**Final answer:** ${sentence(worked.finalAnswer)}`);
    return lines.join('\n\n');
  }
  const realLife = conceptRealLife(concept);
  if (realLife) {
    const lead = focusLabel && !realLife.toLowerCase().includes(focusLabel.toLowerCase())
      ? `For ${focusLabel}: `
      : '';
    return `${lead}${sentence(realLife)} Use it to explain the idea in one everyday situation, then try one board-style question.`;
  }
  return `Use the formula or rule for ${focusLabel} on a simple example from ${analysis.focusLabel || analysis.focus?.focusName || 'this chapter'}: state the given values, show the substitution, and check the final answer.`;
}

function buildExampleField({ worked, concept, focusLabel }) {
  if (worked) {
    const final = worked.finalAnswer ? ` Final answer: ${sentence(worked.finalAnswer)}` : '';
    return `${sentence(worked.problem)}${final}`.trim();
  }
  const realLife = conceptRealLife(concept);
  if (realLife) return sentence(realLife);
  return `Example: explain ${focusLabel} using one everyday situation and then one board-style problem.`;
}

function buildKeyPoints({ focusLabel, formula, formulaParts, concept, worked, analysis }) {
  const points = [];
  const parts = formulaParts.length ? formulaParts : (formula ? selectedPartsFor(formula, analysis.measures) : []);
  for (const part of parts) points.push(sentence(part));
  if (formula?.note) points.push(sentence(formula.note));
  const focusTokens = tokenSet(`${focusLabel} ${formula?.name || ''}`);
  for (const point of conceptKeyPoints(concept)) {
    const tokens = tokenSet(point);
    const relevant = [...focusTokens].some((token) => tokens.has(token));
    if (!formula || relevant) points.push(sentence(point));
  }
  if (worked?.finalAnswer) points.push(`Model answer: ${sentence(worked.finalAnswer)}`);
  points.push(`Exam goal: state the right relation, show the steps, and give the unit.`);
  return unique(points).slice(0, 7);
}

function buildWhyItMatters({ focusLabel, concept, worked }) {
  const realLife = conceptRealLife(concept);
  if (realLife && realLife.length >= 20) return sentence(realLife);
  if (worked?.problem) return `This idea appears in board-style problems such as "${clean(worked.problem).slice(0, 110)}" and in everyday situations where the same relationship is applied.`;
  return `Understanding ${focusLabel} helps you choose the right method, explain your reasoning, and answer board questions without memorising a disconnected rule.`;
}

function subjectLabel(chapter = {}) {
  const id = clean(chapter?.subjectId || '').toLowerCase();
  const name = clean(chapter?.subjectName || '');
  if (id === 'mathematics' || /math/i.test(name)) return 'Mathematics';
  if (id === 'science' || /science/i.test(name)) return 'Science';
  if (id === 'social-science' || /social/i.test(name)) return 'Social Science';
  if (id === 'english' || /english/i.test(name)) return 'English';
  return name || 'Class X';
}

function intermediateBridge({ chapter = {}, focusLabel = '' }) {
  const subject = subjectLabel(chapter);
  if (subject === 'Mathematics') {
    return `In Classes XI-XII (intermediate), ${focusLabel} becomes a foundation for algebra, coordinate geometry, trigonometry and calculus, where the same relation is used with more general conditions.`;
  }
  if (subject === 'Science') {
    return `In Classes XI-XII (intermediate), ${focusLabel} becomes a foundation for Physics, Chemistry and Biology, where the same idea is extended with equations, experiments and applications.`;
  }
  if (subject === 'Social Science') {
    return `In Classes XI-XII (intermediate), ${focusLabel} becomes a foundation for Political Science, Economics, History and Geography, where the same evidence is analysed in wider contexts.`;
  }
  if (subject === 'English') {
    return `In Classes XI-XII (intermediate), ${focusLabel} becomes a foundation for precise reading, writing, grammar and style in longer texts and formal answers.`;
  }
  return `In Classes XI-XII (intermediate), ${focusLabel} becomes a foundation for the next stage of this subject.`;
}

function buildAdditionalNotes({ focusLabel, chapter, chapterName, formula }) {
  const subject = subjectLabel(chapter);
  const required = `**Why it is required:** ${focusLabel} is part of the Class X ${subject} syllabus in "${chapterName}" and is required to ${formula ? 'choose the correct relation, show the substitution and justify the answer in board questions' : 'explain the idea, apply it to a case and justify the answer in board questions'}.`;
  const thinking = '**How it helps:** It builds beyond-the-textbook thinking: a student can change one condition or value, predict the effect and check why the method still works; a teacher can turn that change into a stretch question that tests reasoning instead of memory.';
  const foundation = `**Foundation for +1/+2 (intermediate):** ${intermediateBridge({ chapter, focusLabel })} This is a foundation link; it does not add any extra topic to the Class X exam syllabus.`;
  return [required, thinking, foundation].join(' ');
}

function appendAdditionalNotes(answer, notes) {
  const base = String(answer ?? '').trim();
  if (!notes) return base;
  if (/##\s+Additional notes/i.test(base)) return base;
  return `${base}\n\n## Additional notes\n\n${notes}`;
}

function buildMisconceptionLine({ misconception, formula, focusLabel }) {
  const pieces = [];
  if (misconception) pieces.push(sentence(misconception));
  if (formula?.note && !clean(misconception).toLowerCase().includes(clean(formula.note).toLowerCase())) {
    pieces.push(`Also check the condition: ${sentence(formula.note)}`);
  }
  if (!pieces.length) {
    pieces.push(isSolidGeometry({ focusLabel, formula })
      ? `The common slip is to use the wrong measure for ${focusLabel}: check whether the question wants a curved surface, a total surface, or a volume, and keep the units consistent.`
      : `The common slip is to skip the defining condition or misapply the rule for ${focusLabel}: state what the question asks, write the relation, and check the final answer against it.`);
  }
  return pieces.join(' ');
}

function buildExamFraming({ focusLabel, analysis, formula, worked }) {
  const marks = analysis.marks;
  const markLead = marks
    ? `For a ${marks}-mark answer on ${focusLabel},`
    : `For a board answer on ${focusLabel},`;
  const split = marks
    ? marks <= 1
      ? 'write the definition/formula and the final result in one or two crisp lines.'
      : marks === 2
        ? 'give the definition or formula, then one substitution and the final answer with unit.'
        : `divide the response into: definition/identification (1 mark), formula (${marks >= 5 ? '1 mark' : '1 mark'}), substitution and working (${Math.max(1, marks - 2)} marks), and final answer with unit (1 mark).`
    : 'write the definition or formula first, show the substitution or reasoning, then finish with a clear concluding line and the correct unit.';
  return `${markLead} ${split} The CBSE marking scheme rewards visible method marks, not just the final number.${formula ? ` Write the formula exactly as ${formula.name}${formula.note ? ` and include the stated condition` : ''}.` : ''}${worked ? ' A worked example from this chapter is shown above; follow its step order in the exam.' : ''}`;
}

function buildCheckYourself({ focusLabel, analysis, formula }) {
  if (analysis.intent === 'compare') {
    return `Without looking at the notes, explain the difference between the two quantities in ${focusLabel} and then write both formulas from memory.`;
  }
  if (analysis.intent === 'why') {
    return `Explain in your own words why the rule for ${focusLabel} has this form, then solve one small numerical example to prove your explanation works.`;
  }
  if (analysis.intent === 'how' || analysis.intent === 'exam') {
    const geometry = isSolidGeometry({ focusLabel, formula });
    return `Take one new question on ${focusLabel}, write the given values, choose the formula, and solve it. ${geometry ? 'Then check whether the question needed CSA or TSA and whether your unit is correct.' : 'Then check that your final statement answers the question and that any unit is correct.'}`;
  }
  return `Close the notes and explain ${focusLabel} in three sentences: what it means, why the method works, and where it is used. Then solve one small example.`;
}

function buildExpandedExplanation({ focusLabel, formula, formulaParts, concept, worked, analysis }) {
  const parts = formulaParts.length ? formulaParts : (formula ? selectedPartsFor(formula, analysis.measures) : []);
  const layers = [];
  const prior = analysis.priorUser;
  if (prior.length) layers.push(`Building on your earlier question, we stay focused on ${focusLabel}.`);
  layers.push(`Look at ${focusLabel} in three layers. First, the meaning: ${formula ? `${formula.name} gives ${sentence(parts.join('; '))}` : sentence(firstSentence(conceptCore(concept)) || `${focusLabel} is a key idea in this chapter.`)}`);
  layers.push(`Second, the structure: ${formula ? `${formula.note ? sentence(formula.note) : 'identify each quantity before substituting.'} ${hasCsaTsa(formula) ? 'Separate the curved surface from the base/end faces so you do not count or omit a face.' : 'Write the relation first, then substitute.'}` : `connect the definition to the given information and justify the method before calculating.`}`);
  if (worked?.problem) layers.push(`Third, transfer: use the chapter example (${clean(worked.problem).slice(0, 120)}) as a model, then change one value and solve it again.`);
  else layers.push(`Third, transfer: apply the method to a new question, check the unit and condition, and explain why the result answers the question.`);
  return layers.join(' ');
}

function buildFollowUpSteps({ focusLabel, steps }) {
  return unique([
    `Restate the earlier focus: ${focusLabel}.`,
    ...steps.slice(0, 4),
    `Now change one value or ask for the other measure, and check whether the method still applies.`,
  ]).slice(0, 6);
}

function simpleSummary({ focusLabel, formula, formulaParts, concept, analysis }) {
  if (formula) {
    const parts = formulaParts.length ? formulaParts : selectedPartsFor(formula, analysis.measures);
    const note = formula.note ? ` ${sentence(formula.note)}` : '';
    return `In simple words, ${focusLabel} uses ${parts.join('; ') || formula.formula}.${note}`.trim();
  }
  const idea = firstSentence(conceptCore(concept));
  return idea ? `In simple words, ${lowerFirst(idea)}` : `In simple words, ${focusLabel} is the main idea you use to explain and solve questions in this chapter.`;
}

function everydayAnalogy({ focusLabel, formula, concept }) {
  const lower = `${focusLabel} ${formula?.name || ''}`.toLowerCase();
  if (/\bcone\b/.test(lower) && !/frustum/.test(lower)) {
    return 'Think of an ice-cream cone: the wrapper around the curved part is the CSA, and adding the circular base gives the TSA.';
  }
  if (/\bcylinder\b/.test(lower)) {
    return 'Think of a tin can: the label around the side is the curved surface, and the top and bottom discs are added only for total surface area.';
  }
  if (/\bhemisphere\b/.test(lower) || /\bsphere\b/.test(lower)) {
    return 'Think of a ball: its outside is the curved surface; a hemisphere also has a flat circular base when it is a solid.';
  }
  const realLife = conceptRealLife(concept);
  if (realLife) return firstSentence(realLife);
  return `Think of ${focusLabel} as a tool for a specific type of question: identify the quantity, choose the relationship, and check the unit.`;
}

function studentAnswer({ focusLabel, chapterName, facts, analysis }) {
  const {
    formula,
    formulaParts,
    concept,
    worked,
    misconception,
    idea,
    formulaLine,
    keyPoints,
    steps,
    why,
    workedExample,
    directAnswer,
    whyItMatters,
    checkYourself,
  } = facts;
  const lines = [];
  lines.push('## Big idea');
  lines.push(`${directAnswer} In ${chapterName}, this is the reasoning you use to choose a method, justify it, and check the result.`);
  if (keyPoints.length) {
    lines.push(...keyPoints.slice(0, 4).map((point) => `- ${sentence(point)}`));
  }
  lines.push('## Why it works');
  lines.push(why);
  if (formulaLine) lines.push(`**Formula anchor:** ${formulaLine}`);
  lines.push('## How to use it');
  lines.push(...steps.map((step, index) => `${index + 1}. ${sentence(step)}`));
  lines.push('## Worked example');
  lines.push(workedExample);
  lines.push('## Common mistake');
  lines.push(misconception);
  lines.push('## Exam framing');
  lines.push(facts.examFraming);
  lines.push('## Check yourself');
  lines.push(checkYourself);
  if (analysis.intent === 'why' && formula && hasCsaTsa(formula)) {
    lines.push(`## CSA vs TSA`);
    lines.push(hasCsaTsa(formula)
      ? 'CSA (or LSA) counts only the curved/lateral surface. TSA counts the curved surface plus every flat base or end that is part of the solid. They are different because the base is not part of the curved surface.'
      : '');
  }
  return lines.filter((line) => clean(line)).join('\n\n');
}

function teacherAnswer({ focusLabel, chapterName, facts, analysis }) {
  const {
    formula,
    formulaParts,
    concept,
    worked,
    misconception,
    idea,
    formulaLine,
    steps,
    why,
    workedExample,
    directAnswer,
    whyItMatters,
  } = facts;
  const marks = analysis.marks;
  const lines = [];
  lines.push(`## Teaching objective`);
  lines.push(`By the end of this segment, students should be able to explain ${focusLabel} and use ${formula ? formula.name : 'the chapter rule'} correctly${marks ? ` in a ${marks}-mark board answer` : ' in a board answer'}. They should also be able to justify each step and state when the rule applies.`);
  lines.push(`## Board-ready explanation`);
  lines.push(`${directAnswer} ${idea ? sentence(idea) : ''}`.trim());
  if (formulaLine) lines.push(`**Formula anchor:** ${formulaLine}`);
  if (formulaParts.length) {
    lines.push('Write the terms on the board before the numbers: identify what each symbol means, then read the formula as a sentence.');
  }
  lines.push(`## Reasoning and marking points`);
  lines.push(`1. **State** the relevant definition or formula${formulaLine ? `: ${formulaLine}` : ' clearly.'}`);
  lines.push(`2. **Identify** the given values and the unknown in ${focusLabel}; keep units consistent.`);
  lines.push(`3. **Apply** the rule step by step, showing the substitution rather than jumping to the answer.`);
  lines.push(`4. **Conclude** with a final statement and correct unit when one applies; award method marks for the visible sequence, not only the final number.`);
  if (marks) lines.push(`For a ${marks}-mark question, use the mark split shown: setup/formula, working, and final answer.`);
  if (misconception) {
    lines.push(`## Misconception clinic`);
    lines.push(`Address this error explicitly: ${sentence(misconception)} Ask a student to state the condition that makes the statement valid, then correct the statement together.`);
  }
  lines.push(`## Lesson flow`);
  lines.push(`1. **Hook (5 min):** show a real-life object from the chapter${whyItMatters ? ` (${firstSentence(whyItMatters)})` : ''} and ask what quantity is needed.`);
  lines.push(`2. **Explain (10 min):** build the idea from the definition, then derive or justify the formula.`);
  lines.push(`3. **Board work (10 min):** solve one example together using the steps: ${steps.slice(0, 3).map((step) => sentence(step)).join(' ')}`);
  lines.push(`4. **Check (5 min):** ask the classroom-check question below and have two students compare their reasoning.`);
  lines.push(`5. **Homework (5 min):** assign one textbook exercise and one exam-style question on ${focusLabel}; ask students to mark the formula, substitution and unit in different colours.`);
  lines.push(`## Classroom check`);
  lines.push(`Pose one quick question: "How would you decide which relationship to use for ${focusLabel}, and how would you check the result?" Use two student responses to contrast a memorised rule with a justified method.`);
  return lines.filter((line) => clean(line)).join('\n\n');
}

function parentAnswer({ focusLabel, chapterName, facts }) {
  const {
    formula,
    formulaParts,
    concept,
    worked,
    misconception,
    idea,
    workedExample,
    analogy,
    whyItMatters,
  } = facts;
  const lines = [];
  lines.push(`## What your child is learning`);
  lines.push(`Your child is learning ${focusLabel} in ${chapterName}. In plain language, ${formula ? `they use ${formulaParts.join('; ') || formula.formula} to work out the answer${formula.note ? `, after checking: ${sentence(formula.note)}` : ''}.` : `${idea ? lowerFirst(idea) : 'this is the chapter\'s way of explaining and applying the main idea step by step.'} The goal is not only to remember a rule, but to understand when and why it applies.`} The goal is to explain the idea and choose the right method, not just memorise a formula.`);
  lines.push(`## Why it matters`);
  lines.push(`${sentence(whyItMatters)} It also helps your child explain their reasoning in school exams instead of depending on a memorised answer.`);
  lines.push(`## Simple example`);
  lines.push(`${analogy} ${worked?.problem ? `A chapter problem starts: ${sentence(clean(worked.problem).slice(0, 180))}` : 'Ask your child to connect the idea to one everyday object or situation they know.'}`);
  lines.push(`## How to help at home`);
  const geometry = isSolidGeometry({ focusLabel, formula });
  const help = formula
    ? [
        `Ask your child to name what each symbol in ${formula.name} means before substituting numbers.`,
        geometry
          ? 'Ask them to say whether the question needs a curved surface, a total surface, or a volume, and why.'
          : `Ask them to explain in their own words when the rule for ${focusLabel} applies and why.`,
        geometry
          ? 'Check that every length uses the same unit and that the final answer has the right unit.'
          : 'Check that each step follows from the one before and that the final statement answers the question.',
      ]
    : [
        `Ask for a one-minute explanation without looking at the book.`,
        `Ask them to point out the rule they used and why it fits.`,
        `If they make a mistake, ask them to check the condition and the final answer before correcting it.`,
      ];
  lines.push(...help.map((item) => `- ${item}`));
  lines.push(`## What to ask`);
  lines.push(`"What is the main idea here, why does it work, and how would you solve one question on your own?"`);
  if (misconception) {
    lines.push(`## Watch for`);
    lines.push(`A common slip is: ${sentence(misconception)} If you notice this, ask your child to check the conditions of the rule instead of simply memorising a correction.`);
  }
  return lines.filter((line) => clean(line)).join('\n\n');
}

function reasoningTrace({ focusLabel, chapterName, formula, worked, evidence, persona, analysis }) {
  const think = {
    student: `A student needs a direct answer, a clear mental model, the reason the rule works, a usable method, one warning, and a self-check for ${focusLabel}.`,
    teacher: `A teacher needs the objective, board-ready explanation, reasoning that earns marks, a misconception clinic and a classroom check for ${focusLabel}.`,
    parent: `A parent needs a plain-language explanation, an everyday anchor, and a simple way to check understanding of ${focusLabel} at home.`,
  }[persona] || `Explain ${focusLabel} clearly and purposefully.`;
  return {
    observe: [
      `Chapter: ${chapterName}. Focus: ${focusLabel}.`,
      `Question intent: ${analysis.intent}. Persona: ${persona}.${analysis.marks ? ` Requested marks: ${analysis.marks}.` : ''}`,
      formula ? `Matched formula row: ${formula.name} (${formula.formula}).` : 'No formula row matched; using the authored concept explanation.',
      worked ? `Matched worked example: ${clean(worked.title || worked.problem).slice(0, 140)}.` : 'No worked example matched directly.',
      `Retrieved source passages available as evidence: ${evidence.length}.`,
    ],
    think: [think],
    act: [
      `Synthesized a ${persona} explanation from outcomes, concept structure, formula metadata${worked ? ', example steps' : ''} and misconception context.`,
      'Kept full source text in evidence and citations instead of pasting it into the answer.',
    ],
  };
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
  okfTopics = [],
  aidSpec = null,
  analysis: presetAnalysis = null,
} = {}) {
  const analysis = presetAnalysis || analyzeTutorQuestion({
    question,
    persona,
    prior,
    chapter,
    lesson,
    okfTopics,
    aidSpec,
  });
  const activePersona = analysis.persona;
  const chapterName = clean(chapter?.name) || 'this chapter';
  const focus = analysis.focus;
  const focusLabel = focus.focusName || clean(focusName) || clean(chapter?.name) || 'this topic';
  const formula = focus.formula || null;
  const concept = focus.concept || null;
  const worked = focus.worked || null;
  const misconception = buildMisconceptionLine({
    misconception: focus.misconception,
    formula,
    focusLabel,
  });
  const formulaParts = focus.formulaParts?.length ? focus.formulaParts : selectedPartsFor(formula, analysis.measures);
  const formulaLine = formulaAnchor({ formula, focusLabel, measures: analysis.measures });
  const evidence = buildEvidence(chunks, primary);
  const directAnswer = buildDirectAnswer({ focusLabel, formula, formulaParts, concept, analysis });
  const why = buildWhy({ focusLabel, formula, formulaParts, concept, analysis });
  const steps = buildMethodSteps({ focusLabel, formula, formulaParts, worked, concept, analysis });
  const workedExample = buildWorkedExample({ focusLabel, worked, concept, analysis });
  const idea = formula
    ? (formula.note ? sentence(formula.note) : directAnswer)
    : firstSentence(conceptCore(concept));
  const facts = {
    formula,
    formulaParts,
    concept,
    worked,
    misconception,
    idea,
    formulaLine,
    directAnswer,
    why,
    steps,
    workedExample,
    keyPoints: buildKeyPoints({ focusLabel, formula, formulaParts, concept, worked, analysis }),
    whyItMatters: buildWhyItMatters({ focusLabel, concept, worked }),
    analogy: everydayAnalogy({ focusLabel, formula, concept }),
    exampleField: buildExampleField({ worked, concept, focusLabel }),
    checkYourself: buildCheckYourself({ focusLabel, analysis, formula }),
    examFraming: buildExamFraming({ focusLabel, analysis, formula, worked }),
  };
  const additionalNotes = buildAdditionalNotes({ focusLabel, chapter, chapterName, formula });
  const output = activePersona === 'teacher'
    ? teacherAnswer({ focusLabel, chapterName, facts, analysis })
    : activePersona === 'parent'
      ? parentAnswer({ focusLabel, chapterName, facts })
      : studentAnswer({ focusLabel, chapterName, facts, analysis });
  const answerWithNotes = appendAdditionalNotes(output, additionalNotes);
  const expandedExplanation = buildExpandedExplanation({ focusLabel, formula, formulaParts, concept, worked, analysis });
  const followUpStepByStep = analysis.followUp || followUp
    ? buildFollowUpSteps({ focusLabel, steps })
    : [];
  const trace = reasoningTrace({ focusLabel, chapterName, formula, worked, evidence, persona: activePersona, analysis });

  return {
    answer: answerWithNotes,
    additionalNotes,
    simpleExplanation: simpleSummary({ focusLabel, formula, formulaParts, concept, analysis }),
    stepByStep: steps,
    keyPoints: facts.keyPoints,
    whyItMatters: facts.whyItMatters,
    example: facts.exampleField,
    focusConcept: focusLabel,
    intent: analysis.intent,
    depth: analysis.depth,
    marks: analysis.marks,
    expandedExplanation,
    followUpStepByStep,
    evidence,
    agentTrace: trace,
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
