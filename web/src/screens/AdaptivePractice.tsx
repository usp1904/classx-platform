import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, FileQuestion, Play, RotateCcw, Target, TrendingUp, Zap } from 'lucide-react';
import { Badge, Button, Card, ProgressBar, SectionHeader, Stat } from '../components/ui';
import { api } from '../api';
import { useApp } from '../lib/store';
import { useSubjectChapter } from '../lib/useSubjectChapter';
import type { PracticeQuestion, PracticeResult, ReviewItem } from '../types';

type AdaptiveDifficulty = 'simple' | 'medium' | 'complex';

const difficultyOptions: { id: AdaptiveDifficulty; label: string; hint: string }[] = [
  { id: 'simple', label: 'Simple', hint: 'Direct recall and one-step questions' },
  { id: 'medium', label: 'Medium', hint: 'Board-style application and two-step reasoning' },
  { id: 'complex', label: 'Complex', hint: 'Multi-step and higher-order questions' },
];

const countOptions = [5, 10, 15, 20];

const nextLevelFor = (pct: number): AdaptiveDifficulty => (pct >= 80 ? 'complex' : pct >= 60 ? 'medium' : 'simple');

export default function AdaptivePractice() {
  const { curriculum, progress, recordPractice } = useApp();
  const [startingDifficulty, setStartingDifficulty] = useState<AdaptiveDifficulty>('simple');
  const [count, setCount] = useState(10);
  const [started, setStarted] = useState(false);
  const [session, setSession] = useState<any>(null);
  const [sessionDifficulty, setSessionDifficulty] = useState<AdaptiveDifficulty>('simple');
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});

  const { subjectId, chapterId, subject, chapterOptions, activeChapter, chooseSubject, chooseChapter } = useSubjectChapter({
    onReset: () => { setStarted(false); setResult(null); setSession(null); setAnswers({}); },
    onInvalidChapter: () => setStarted(false),
  });

  useEffect(() => {
    if (!chapterId && chapterOptions.length) chooseChapter(chapterOptions[0].id);
  }, [chapterId, chapterOptions]);

  const priorAccuracy = useMemo(() => {
    const practice = progress?.practice;
    if (!practice || Number(practice.answered) < 5) return null;
    return Math.round((Number(practice.correct) / Number(practice.answered)) * 100);
  }, [progress]);

  const launch = async (opts: { difficulty?: AdaptiveDifficulty; accuracy?: number } = {}) => {
    const baseDifficulty = opts.difficulty || startingDifficulty;
    setStarted(true);
    setResult(null);
    setAnswers({});
    setSubmitting(false);
    try {
      const payload = await api.adaptivePractice({
        subjectId,
        chapterId,
        count,
        currentDifficulty: baseDifficulty,
        accuracy: opts.accuracy,
      });
      setSession(payload);
      setSessionDifficulty((payload.adaptive?.difficulty as AdaptiveDifficulty) || baseDifficulty);
    } catch {
      setStarted(false);
    }
  };

  const handleSubmit = async () => {
    if (!session) return;
    setSubmitting(true);
    try {
      const payload = await api.submitPractice(session.sessionId, answers);
      setResult(payload);
      recordPractice(payload, subjectId);
      setSubmitting(false);
    } catch {
      setSubmitting(false);
    }
  };

  const restart = () => {
    setResult(null);
    setSession(null);
    setAnswers({});
    setStarted(false);
  };

  if (!started) {
    const subjects = curriculum?.subjects || [];
    return (
      <div className="page space-y-4">
        <SectionHeader
          eyebrow="Adaptive placement"
          title="Adaptive Placement Check"
          description="Find your working level, then let each set move you up or down. For a fixed topic drill with your own difficulty and length, use Practice instead."
        />

        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="p-3 rounded-xl border border-[#E4E2DD] bg-[#F3F1EC]">
              <div className="eyebrow mb-1"><Target size={13} /> Adaptive Placement Check</div>
              <p className="text-xs text-[#52525B] leading-relaxed">
                Starts at your placement level, then each completed set moves to Complex, Medium or Simple from your score. Use it once per chapter to find your level.
              </p>
            </div>
            <div className="p-3 rounded-xl border border-[#E4E2DD] bg-[#F3F1EC]">
              <div className="eyebrow mb-1"><FileQuestion size={13} /> Practice</div>
              <p className="text-xs text-[#52525B] leading-relaxed">
                Fixed practice: you choose difficulty, length and chapter freely for revision drills. Nothing changes automatically between sets.
              </p>
            </div>
          </div>
          {priorAccuracy != null && (
            <p className="text-xs text-[#52525B] mt-3">
              Your recorded practice accuracy is <strong>{priorAccuracy}%</strong>, so a reasonable starting level is{' '}
              <strong>{priorAccuracy >= 80 ? 'Complex' : priorAccuracy >= 60 ? 'Medium' : 'Simple'}</strong>. You can override it below.
            </p>
          )}
        </Card>

        <div className="grid gap-4">
          <Card className="p-4 space-y-3">
            <div className="eyebrow">1 · Subject</div>
            <div className="flex flex-wrap gap-2">
              {subjects.map((sub) => (
                <Button
                  key={sub.id}
                  variant={sub.id === subjectId ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => chooseSubject(sub.id)}
                >
                  {sub.name}
                </Button>
              ))}
            </div>
            <div className="eyebrow pt-1">2 · Chapter</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {chapterOptions.map((chapter) => (
                <button
                  key={chapter.id}
                  onClick={() => chooseChapter(chapter.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors flex items-center justify-between ${chapter.id === chapterId ? 'border-[#1B4332] bg-[#DCFCE7] text-[#18181B]' : 'border-[#E4E2DD] bg-[#F3F1EC] hover:border-[#1B4332] text-[#18181B]'}`}
                >
                  <span className="font-medium text-sm">{chapter.name}</span>
                  <span className="text-xs text-muted">{chapter.stats.quizzes} MCQs</span>
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-4 space-y-4">
            <div>
              <div className="eyebrow mb-2">3 · Starting level</div>
              <div className="flex flex-wrap gap-2">
                {difficultyOptions.map((opt) => (
                  <Button
                    key={opt.id}
                    variant={startingDifficulty === opt.id ? 'primary' : 'ghost'}
                    size="sm"
                    onClick={() => setStartingDifficulty(opt.id)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted mt-2">
                {difficultyOptions.find((d) => d.id === startingDifficulty)?.hint}
              </p>
            </div>
            <div>
              <div className="eyebrow mb-2">4 · Set length</div>
              <div className="flex gap-1">
                {countOptions.map((c) => (
                  <Button key={c} variant={count === c ? 'primary' : 'ghost'} size="sm" onClick={() => setCount(c)}>
                    {c}
                  </Button>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted">
              After you submit: 80%+ moves the next set up, below 60% moves it down, and 60–79% keeps the same level.
            </p>
            <Button
              onClick={() => void launch()}
              disabled={!chapterId || submitting}
              className="w-full btn-lg"
              loading={submitting}
            >
              <Play size={18} className="mr-2" /> Start adaptive set
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  if (result) {
    const correct = result.score || 0;
    const attempted = result.attempted || 0;
    const pct = Math.round(result.percentage || 0);
    const nextDiff = nextLevelFor(pct);
    const review: ReviewItem[] = result.review || [];
    return (
      <div className="page space-y-4">
        <SectionHeader as="h1" title="Adaptive set complete" description="Your next set is adjusted from this score." />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Stat label="Score" value={`${correct} / ${attempted}`} icon={<CheckCircle2 size={20} className="text-[#1B4332]"/>} tone="mint"/>
          <Stat label="Accuracy" value={`${pct}%`} icon={<TrendingUp size={20} className="text-[#B45309]"/>} tone="saffron"/>
          <Stat label="Next set level" value={nextDiff.charAt(0).toUpperCase() + nextDiff.slice(1)} icon={<Zap size={20} className="text-[#1B4332]"/>} tone="forest"/>
        </div>
        <Card className="p-4">
          <div className="space-y-3">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium">Placement update</span>
              <Badge tone="forest">{nextDiff}</Badge>
            </div>
            <ProgressBar value={pct} tone={pct >= 70 ? 'mint' : pct >= 40 ? 'saffron' : 'rose'} />
            <p className="text-sm text-muted">
              {pct >= 80
                ? 'Strong work — the next adaptive set moves to Complex.'
                : pct >= 60
                  ? 'Steady progress — the next adaptive set moves to Medium.'
                  : 'Keep building accuracy — the next adaptive set moves to Simple.'}
            </p>
          </div>
        </Card>
        {review.length > 0 && (
          <Card className="p-4 space-y-3">
            <div className="eyebrow">Answer review</div>
            {review.map((item, idx) => (
              <div key={item.id || idx} className={`p-3 rounded-xl border ${item.correct ? 'border-[#BBF7D0] bg-[#F0FDF4]' : 'border-[#FECACA] bg-[#FEF2F2]'}`}>
                <div className="text-sm font-semibold text-[#18181B]">{idx + 1}. {item.question}</div>
                <div className="text-xs text-[#52525B] mt-1">
                  Your answer: {item.selected != null && item.options?.[item.selected] != null ? item.options[item.selected] : 'Not answered'}
                </div>
                <div className="text-xs text-[#1B4332] mt-1">
                  Correct answer: {item.correctIndex != null && item.options?.[item.correctIndex] != null ? item.options[item.correctIndex] : item.answer || '—'}
                </div>
                {item.explanation && <p className="text-xs text-[#3F3F46] mt-1">{item.explanation}</p>}
              </div>
            ))}
          </Card>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={restart}><RotateCcw size={14} className="mr-1" /> Change chapter</Button>
          <Button onClick={() => void launch({ difficulty: sessionDifficulty, accuracy: pct / 100 })}>
            Next adaptive set <ArrowRight size={14} className="ml-1" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="page space-y-4">
      <SectionHeader
        as="h1"
        title={`Adaptive set · ${session?.meta?.count || count} questions`}
        description={`Starting level: ${sessionDifficulty.toUpperCase()} · Chapter: ${activeChapter?.name || ''}`}
      />
      <div className="grid gap-4">
        {session?.questions.map((q: PracticeQuestion, i: number) => (
          <Card key={q.id} className="p-4">
            <div className="flex justify-between items-start mb-2">
              <span className="text-xs text-muted">Question {i + 1}</span>
              <Badge tone="neutral">{q.difficulty}</Badge>
            </div>
            <p className="text-lg font-semibold mb-3">{q.question}</p>
            {q.options && (
              <div className="space-y-2">
                {q.options.map((opt, oi) => {
                  const selected = answers[q.id] === oi;
                  return (
                    <button
                      key={oi}
                      onClick={() => setAnswers({ ...answers, [q.id]: oi })}
                      className={`w-full text-left px-4 py-3 rounded-xl border transition-colors ${selected ? 'border-[#1B4332] bg-[#DCFCE7] text-[#18181B] font-semibold' : 'border-[#E4E2DD] bg-[#F3F1EC] hover:border-[#1B4332] text-[#18181B]'}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        ))}
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <Button variant="ghost" onClick={restart}>Cancel</Button>
        <Button onClick={handleSubmit} disabled={submitting || Object.keys(answers).length < (session?.questions?.length || 0)} loading={submitting}>
          Submit set
        </Button>
      </div>
    </div>
  );
}
