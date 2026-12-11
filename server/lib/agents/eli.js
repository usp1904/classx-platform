// ELI agent: deterministic age-adapted explanations. Levels adjust sentence
// length, vocabulary (jargon replaced or glossed) and example concreteness.

const REPLACEMENTS = [
  [/photosynthesis/gi, 'plants making food from sunlight'],
  [/respiration/gi, 'breathing to get energy'],
  [/democracy/gi, 'everyone voting and choosing together'],
  [/constitution/gi, 'the main rulebook of a country'],
  [/fraction/gi, 'a piece of a whole'],
  [/theorem/gi, 'a math rule that is always true'],
  [/equation/gi, 'a math sentence with an equals sign'],
  [/variable/gi, 'a mystery number we need to find'],
  [/polynomial/gi, 'a math expression with x'],
  [/trigonometry/gi, 'measuring triangles'],
  [/circumference/gi, 'distance around a circle'],
  [/hypotenuse/gi, 'the longest side of a right triangle'],
  [/coefficient/gi, 'the number multiplying a letter'],
  [/denominator/gi, 'the bottom number of a fraction'],
  [/numerator/gi, 'the top number of a fraction'],
  [/exponent/gi, 'a small raised number meaning repeated multiplication'],
  [/similar triangles/gi, 'shapes with the same angles'],
  [/probability/gi, 'how likely something is'],
  [/gravity/gi, 'the pull that brings things down'],
  [/evaporation/gi, 'water turning into steam'],
  [/condensation/gi, 'steam turning back into water'],
  [/resources/gi, 'useful things from nature'],
  [/revolution/gi, 'a big sudden change'],
  [/alliance/gi, 'a promise to help each other'],
];

const LEVELS = [
  { level: 5, id: 'eli5', label: 'ELI5', maxWords: 8, jargon: 'replace' },
  { level: 10, id: 'eli10', label: 'ELI10', maxWords: 12, jargon: 'gloss' },
  { level: 15, id: 'eli15', label: 'ELI15', maxWords: 18, jargon: 'keep-gloss' },
  { level: 18, id: 'eli18', label: 'ELI18', maxWords: 25, jargon: 'keep' },
];

function splitSentences(text) {
  return String(text || '').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}

function capSentence(sentence, maxWords) {
  const words = sentence.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return sentence;
  const clause = sentence.split(/,?\s+(?:and|because|which|so)\s+/i)[0];
  const clauseWords = clause.split(/\s+/).filter(Boolean);
  const trimmed = clauseWords.length > 3 && clauseWords.length < words.length ? clauseWords : words.slice(0, maxWords);
  // End with '.' (not an ellipsis) so downstream sentence splitting stays sane.
  return `${trimmed.slice(0, maxWords).join(' ').replace(/[.…]+$/, '')}.`;
}

function adaptText(text, config, replaced) {
  let t = String(text || '');
  for (const [re, repl] of REPLACEMENTS) {
    if (!re.test(t)) continue;
    replaced.add(repl);
    re.lastIndex = 0;
    if (config.jargon === 'replace') t = t.replace(re, repl);
    else if (config.jargon === 'gloss') t = t.replace(re, (m) => `${repl} (${m})`);
    else if (config.jargon === 'keep-gloss') t = t.replace(re, (m) => `${m} (${repl})`);
  }
  const sentences = splitSentences(t).map((s) => capSentence(s, config.maxWords));
  return sentences.join(' ');
}

function sentenceStats(text) {
  const sentences = splitSentences(text);
  if (!sentences.length) return { avgSentenceWords: 0, maxSentenceWords: 0 };
  const counts = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  return {
    avgSentenceWords: Math.round((counts.reduce((a, b) => a + b, 0) / counts.length) * 10) / 10,
    maxSentenceWords: Math.max(...counts),
  };
}

export function buildEli({ concepts = [] } = {}, context) {
  const selected = concepts.slice(0, 4);
  const levels = LEVELS.map((config) => {
    const replaced = new Set();
    const conceptTexts = selected.map((c) => {
      const source = [c.explanation || c.summary || c.purpose || '', c.key_points?.[0] || ''].filter(Boolean).join(' ');
      const text = adaptText(source, config, replaced);
      const stats = sentenceStats(text);
      return {
        title: c.name || c.title || 'Concept',
        text,
        example: c.real_life_example || c.real_life_application || c.key_points?.[1] || '',
        avgSentenceWords: stats.avgSentenceWords,
        maxSentenceWords: stats.maxSentenceWords,
      };
    });
    const all = conceptTexts.map((c) => c.text).join(' ');
    const stats = sentenceStats(all);
    return {
      level: config.level,
      id: config.id,
      label: config.label,
      concepts: conceptTexts,
      avgSentenceWords: stats.avgSentenceWords,
      maxSentenceWords: stats.maxSentenceWords,
      jargonReplaced: [...replaced].slice(0, 8),
    };
  });
  return {
    title: 'ELI — Explain Like I\'m…',
    levels,
    defaultLevel: context?.proficiency?.eliDefaultLevel || 'eli10',
  };
}
