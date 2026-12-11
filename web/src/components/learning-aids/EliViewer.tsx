import React, { useState } from 'react';
import { Segmented } from '../ui';

interface EliConcept {
  title?: string;
  text?: string;
  example?: string;
}

interface EliLevel {
  level: number;
  id: string;
  label?: string;
  concepts?: EliConcept[];
  avgSentenceWords?: number;
  maxSentenceWords?: number;
}

export function EliViewer({ data }: { data: any }) {
  const levels: EliLevel[] = Array.isArray(data?.levels) ? data.levels : [];
  const initial = levels.some((l) => l.id === data?.defaultLevel)
    ? data.defaultLevel
    : (levels[0]?.id || 'eli10');
  const [selected, setSelected] = useState<string>(initial);
  const active = levels.find((l) => l.id === selected) || levels[0];

  if (!active) return <p className="text-xs text-muted">No age-adapted explanations available for this chapter yet.</p>;

  return (
    <div className="space-y-3">
      <Segmented
        ariaLabel="Explanation level"
        items={levels.map((l) => ({ id: l.id, label: l.label || `ELI${l.level}` }))}
        value={active.id}
        onChange={setSelected}
      />
      <p className="text-[11px] text-muted">
        {data?.defaultLevel && active.id === data.defaultLevel ? 'Suggested for you · based on your progress. ' : ''}
        Pick the level that matches how you like to learn — same chapter, simpler or deeper.
      </p>
      {(active.concepts || []).map((concept, i) => (
        <div key={i} className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E4E2DD]">
          <div className="text-xs font-bold text-[#1B4332] mb-1">{concept.title}</div>
          <p className="text-xs text-[#18181B] leading-relaxed">{concept.text}</p>
          {concept.example && (
            <p className="text-xs text-[#52525B] leading-relaxed mt-1.5">
              <span className="font-semibold text-[#1B4332]">Example: </span>{concept.example}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
