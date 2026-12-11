import { firstSentence } from './flashcards.js';

// QuizMe extra modes derived deterministically from grounded lesson text:
// true/false pairs (a true statement about a concept, and a mismatched
// statement describing a different concept) and fill-blank from cloze cards.
export function buildTrueFalse(concepts = []) {
  const items = [];
  const usable = concepts.filter((c) => (c.name || c.title) && (c.key_points?.[0] || c.explanation || c.purpose));
  usable.slice(0, 4).forEach((c, i) => {
    const stmt = firstSentence(c.key_points?.[0] || c.explanation || c.purpose || '');
    if (stmt) {
      items.push({
        id: `tf-${items.length + 1}`,
        type: 'true-false',
        question: `${c.name || c.title}: ${stmt}`,
        answer: true,
        explanation: stmt,
      });
    }
    const other = usable[(i + 1) % usable.length];
    if (other && other !== c) {
      const otherStmt = firstSentence(other.key_points?.[0] || other.explanation || other.purpose || '');
      if (otherStmt) {
        items.push({
          id: `tf-${items.length + 1}`,
          type: 'true-false',
          question: `${c.name || c.title} means: ${otherStmt}`,
          answer: false,
          explanation: `That describes ${other.name || other.title}, not ${c.name || c.title}.`,
        });
      }
    }
  });
  return items;
}

export function buildFillBlank(flashcards) {
  const cloze = (flashcards?.cards || []).filter((c) => c.mode === 'cloze');
  return cloze.slice(0, 4).map((c, i) => ({
    id: `fb-${i + 1}`,
    type: 'fill-blank',
    question: c.front,
    answer: c.back,
    explanation: `The missing term is "${c.back}".`,
  }));
}
