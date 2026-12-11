import React, { useMemo, useState } from 'react';
import { Badge, Button, Callout, Segmented } from '../ui';

interface QuizQuestion {
  id?: string;
  type?: string;
  difficulty?: string;
  question?: string;
  options?: string[];
  correctIndex?: number;
  answer?: boolean | string;
  explanation?: string;
}

interface ScenarioQuestion {
  id?: string;
  question?: string;
  marks?: number;
  steps?: string[];
  answer?: string;
  memoryHook?: string;
}

type Mode = 'mcq' | 'true-false' | 'fill-blank' | 'scenario';
const MODE_LABELS: Record<Mode, string> = {
  mcq: 'MCQ',
  'true-false': 'True / False',
  'fill-blank': 'Fill in the blank',
  scenario: 'Scenario (written)',
};

export function QuizMeRunner({ data }: { data: any }) {
  const questions: QuizQuestion[] = Array.isArray(data?.questions) ? data.questions : [];
  const scenario: ScenarioQuestion[] = Array.isArray(data?.scenario) ? data.scenario : (Array.isArray(data?.examQuestions) ? data.examQuestions : []);
  const byType = useMemo(() => ({
    mcq: questions.filter((q) => !q.type || q.type === 'mcq'),
    'true-false': questions.filter((q) => q.type === 'true-false'),
    'fill-blank': questions.filter((q) => q.type === 'fill-blank'),
    scenario,
  }), [questions, scenario]);
  const modes = (Object.keys(MODE_LABELS) as Mode[]).filter((m) => byType[m].length > 0);
  const [mode, setMode] = useState<Mode>(modes[0] || 'mcq');
  const [picked, setPicked] = useState<Record<string, number | boolean>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [fill, setFill] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  if (!modes.length) return <p className="text-xs text-muted">No quiz questions available for this chapter yet.</p>;
  const activeMode: Mode = modes.includes(mode) ? mode : modes[0];
  const items = byType[activeMode] as any[];
  const target = data?.adaptive?.targetDifficulty;

  const isCorrect = (q: any) => {
    if (activeMode === 'mcq') return picked[q.id] === q.correctIndex;
    if (activeMode === 'true-false') return picked[q.id] === q.answer;
    if (activeMode === 'fill-blank') return String(fill[q.id] || '').trim().toLowerCase() === String(q.answer || '').trim().toLowerCase();
    return false;
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented ariaLabel="Quiz mode" items={modes.map((m) => ({ id: m, label: MODE_LABELS[m] }))} value={activeMode} onChange={(m) => setMode(m as Mode)} />
        {target && <Badge tone="mint" className="text-[10px]">Suggested difficulty: {target} · based on your progress</Badge>}
      </div>

      {activeMode === 'scenario' ? (
        items.map((q: ScenarioQuestion, i: number) => {
          const key = q.id || `s-${i}`;
          const open = !!revealed[key];
          return (
            <div key={key} className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E4E2DD]">
              <div className="flex justify-between items-start mb-1.5">
                <span className="text-xs font-bold text-[#1B4332]">Written scenario</span>
                {q.marks != null && <Badge tone="neutral" className="text-xs">{q.marks} marks</Badge>}
              </div>
              <p className="text-xs font-medium text-[#18181B] mb-2 leading-relaxed">{q.question}</p>
              <Button variant="secondary" size="sm" onClick={() => setRevealed((r) => ({ ...r, [key]: !r[key] }))}>
                {open ? 'Hide model answer' : 'Reveal model answer'}
              </Button>
              {open && (
                <div className="mt-2 space-y-1.5">
                  {(q.steps || []).map((step: string, j: number) => (
                    <p key={j} className="text-xs text-[#3F3F46] leading-relaxed">{j + 1}. {step}</p>
                  ))}
                  {q.answer && <p className="text-xs font-semibold text-[#18181B]">Answer: {q.answer}</p>}
                </div>
              )}
            </div>
          );
        })
      ) : (
        items.map((q: QuizQuestion, i: number) => {
          const key = q.id || `q-${i}`;
          const done = !!checked[key];
          const correct = done && isCorrect(q);
          return (
            <div key={key} className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E4E2DD]">
              <div className="flex justify-between items-start mb-1.5">
                <span className="text-xs font-bold text-[#1B4332]">
                  {activeMode === 'mcq' ? 'MCQ' : activeMode === 'true-false' ? 'True or false?' : 'Fill in the blank'}
                </span>
                {q.difficulty && <Badge tone="neutral" className="text-xs">{q.difficulty}</Badge>}
              </div>
              <p className="text-xs font-medium text-[#18181B] mb-2 leading-relaxed">{q.question}</p>

              {activeMode === 'mcq' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {(q.options || []).map((opt: string, idx: number) => (
                    <button
                      key={idx}
                      type="button"
                      className={`option-btn px-2.5 py-1.5 rounded-lg text-xs border text-left ${picked[key] === idx ? 'bg-[#DCFCE7] border-[#1B4332] font-semibold text-[#18181B]' : 'bg-[#F3F1EC] border-[#E4E2DD] text-[#3F3F46]'}`}
                      onClick={() => !done && setPicked((p) => ({ ...p, [key]: idx }))}
                    >
                      <span className="font-mono mr-1.5">{String.fromCharCode(65 + idx)}.</span>{opt}
                    </button>
                  ))}
                </div>
              )}

              {activeMode === 'true-false' && (
                <div className="flex gap-2">
                  {[true, false].map((value) => (
                    <Button
                      key={String(value)}
                      variant={picked[key] === value ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={done}
                      onClick={() => setPicked((p) => ({ ...p, [key]: value }))}
                    >
                      {value ? 'True' : 'False'}
                    </Button>
                  ))}
                </div>
              )}

              {activeMode === 'fill-blank' && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor={`fill-${key}`}>Your answer</label>
                  <input
                    id={`fill-${key}`}
                    type="text"
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E4E2DD] bg-white text-[#18181B]"
                    placeholder="Type the missing term"
                    value={fill[key] || ''}
                    disabled={done}
                    onChange={(e) => setFill((f) => ({ ...f, [key]: e.target.value }))}
                  />
                </div>
              )}

              {!done ? (
                <Button
                  variant="primary"
                  size="sm"
                  className="mt-2"
                  disabled={activeMode === 'fill-blank' ? !String(fill[key] || '').trim() : picked[key] === undefined}
                  onClick={() => setChecked((c) => ({ ...c, [key]: true }))}
                >
                  Check answer
                </Button>
              ) : (
                <div className="mt-2">
                  <Callout tone={correct ? 'forest' : 'rose'} title={correct ? 'Correct' : 'Not quite'}>
                    <span className="text-xs leading-relaxed">
                      {q.explanation || ''}
                      {activeMode === 'mcq' && q.options && q.correctIndex != null ? ` Correct option: ${q.options[q.correctIndex]}` : ''}
                      {activeMode === 'true-false' ? ` This statement is ${q.answer ? 'true' : 'false'}.` : ''}
                      {activeMode === 'fill-blank' ? ` The missing term is "${q.answer}".` : ''}
                    </span>
                  </Callout>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
