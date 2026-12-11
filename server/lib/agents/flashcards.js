// FlashCards agent: active-recall cards in basic, cloze and reverse modes,
// derived deterministically from lesson quizzes and concepts.

export function normalizeDifficulty(value) {
  const v = String(value || '').toLowerCase();
  if (v === 'easy' || v === 'simple') return 'simple';
  if (v === 'hard' || v === 'complex') return 'complex';
  if (v === 'medium') return 'medium';
  return 'medium';
}

export function firstSentence(text) {
  const t = String(text || '').trim();
  const match = t.match(/^[^.!?]+[.!?]?/);
  return (match ? match[0] : t).trim();
}

function significantWord(name) {
  const words = String(name || '').replace(/[^A-Za-z\s-]/g, '').split(/[\s-]+/).filter((w) => w.length > 3);
  if (!words.length) return '';
  return words.sort((a, b) => b.length - a.length)[0];
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildFlashcards({ concepts = [], quizzes = [] } = {}) {
  const cards = [];
  const seen = new Set();
  const push = (card) => {
    const key = `${card.mode}:${card.front}`;
    if (!card.front || !card.back || seen.has(key)) return;
    seen.add(key);
    cards.push(card);
  };

  quizzes.slice(0, 8).forEach((q, i) => {
    push({
      id: `fc-basic-${i + 1}`,
      mode: 'basic',
      front: q.question || '',
      back: (typeof q.explanation === 'string' ? q.explanation : q.explanation?.correct) || q.answer || 'See the NCERT explanation.',
      concept: '',
      difficulty: normalizeDifficulty(q.difficulty),
    });
  });

  concepts.slice(0, 6).forEach((c, i) => {
    const word = significantWord(c.name || c.title);
    if (!word) return;
    const sentences = [...(Array.isArray(c.key_points) ? c.key_points : []), c.explanation || c.purpose || c.real_life_application || ''];
    const re = new RegExp(escapeRegExp(word), 'i');
    const sentence = sentences.find((s) => re.test(String(s)));
    if (!sentence) return;
    push({
      id: `fc-cloze-${i + 1}`,
      mode: 'cloze',
      front: String(sentence).replace(re, '___'),
      back: word.toLowerCase(),
      concept: c.name || c.title || '',
      difficulty: 'medium',
    });
  });

  concepts.slice(0, 6).forEach((c, i) => {
    const back = c.name || c.title || '';
    const front = firstSentence(c.explanation || c.summary || c.purpose || '');
    if (!back || !front) return;
    push({
      id: `fc-reverse-${i + 1}`,
      mode: 'reverse',
      front,
      back,
      concept: back,
      difficulty: 'medium',
    });
  });

  return { title: 'Flash Cards', cards };
}
