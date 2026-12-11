import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { Button, Segmented } from '../ui';

interface Flashcard {
  id?: string;
  mode?: string;
  front?: string;
  back?: string;
  concept?: string;
  difficulty?: string;
}

const MODE_LABELS: Record<string, string> = { basic: 'Basic', cloze: 'Fill the blank', reverse: 'Reverse' };

export function FlashcardDeck({ cards = [] }: { cards?: Flashcard[] }) {
  const modes = useMemo(() => {
    const present = [...new Set(cards.map((c) => c.mode || 'basic'))];
    return present.filter((m) => MODE_LABELS[m]);
  }, [cards]);
  const [mode, setMode] = useState<string>(modes[0] || 'basic');
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const visible = useMemo(
    () => (modes.length > 1 ? cards.filter((c) => (c.mode || 'basic') === mode) : cards),
    [cards, mode, modes.length],
  );
  const active = visible.length ? visible[index % visible.length] : null;

  const move = (dir: number) => {
    if (!visible.length) return;
    setIndex((i) => (i + dir + visible.length) % visible.length);
    setFlipped(false);
  };
  const selectMode = (next: string) => { setMode(next); setIndex(0); setFlipped(false); };

  if (!active) return <p className="text-xs text-muted">No flashcards available for this chapter yet.</p>;

  return (
    <div className="flashcard-main">
      {modes.length > 1 && (
        <Segmented
          ariaLabel="Flashcard mode"
          items={modes.map((m) => ({ id: m, label: MODE_LABELS[m] }))}
          value={mode}
          onChange={selectMode}
        />
      )}
      <button
        type="button"
        className={`flashcard ${flipped ? 'flipped' : ''}`}
        onClick={() => setFlipped((v) => !v)}
        aria-label="Flip flashcard"
      >
        <div className="flashcard-inner">
          <div className="flashcard-face front">
            <span className="eyebrow">{active.difficulty || 'medium'}{active.concept ? ` · ${active.concept}` : ''}</span>
            <h3>{active.front}</h3>
            <small>Tap to reveal the answer</small>
          </div>
          <div className="flashcard-face back">
            <span className="eyebrow"><CheckCircle2 size={13} /> Answer</span>
            <p>{active.back || 'Review the chapter for the full explanation.'}</p>
            <small>Tap to flip back</small>
          </div>
        </div>
      </button>
      <div className="flashcard-controls">
        <Button variant="secondary" icon={<ChevronLeft size={15} />} onClick={() => move(-1)}>Previous</Button>
        <span>{(index % visible.length) + 1} / {visible.length}</span>
        <Button variant="secondary" onClick={() => move(1)}>Next <ChevronRight size={15} /></Button>
        <Button variant="ghost" icon={<RotateCcw size={14} />} onClick={() => { setIndex(0); setFlipped(false); }}>Restart</Button>
      </div>
    </div>
  );
}
