import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { ItsExamplesResponse, ItsFlashcardsResponse, ItsRevisionResponse, ItsSkillMap as ItsSkillMapData } from '../../types';
import { Badge, Button, Card, ProgressBar, SectionHeader } from '../ui';
import { FlashcardDeck } from './FlashcardDeck';
import { RichText } from '../RichText';

function useIts<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    load()
      .then((payload) => { if (active) setData(payload); })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load adaptive practice data'); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  return { data, error, reload: () => setReloadKey((key) => key + 1) };
}

export function ItsExamples({ conceptId }: { conceptId?: string }) {
  const { data, error, reload } = useIts<ItsExamplesResponse>(() => api.itsExamples(conceptId));
  if (error) return <Card className="empty-state"><h3>Examples unavailable</h3><p>{error}</p><Button size="sm" variant="secondary" onClick={reload}>Retry</Button></Card>;
  if (!data) return <Card className="empty-state"><p>Loading Real Numbers worked examples...</p></Card>;
  return (
    <div className="lesson-stack">
      <Card className="lesson-card">
        <SectionHeader eyebrow="Adaptive Real Numbers" title="Worked examples and exercises" description="Deterministic ITS examples drawn directly from the authored Real Numbers lesson." action={<Badge tone="mint">{data.count} grounded items</Badge>} />
      </Card>
      {data.workedExamples.map((example, index) => (
        <Card key={example.id || index} className="lesson-card example-card">
          <div className="eyebrow">Worked example E{index + 1}</div>
          <h3>{String(example.topic || 'Real Numbers problem')}</h3>
          {example.problem && <p className="example-problem"><RichText text={String(example.problem)} /></p>}
          {Array.isArray(example.boardMode || example.board_mode || example.solution) && (
            <div className="solution-block board-block">
              <div className="solution-label">Board mode - full marks</div>
              <ol>{(example.boardMode || example.board_mode || example.solution || []).map((step: string, i: number) => <li key={i}><RichText text={String(step)} /></li>)}</ol>
            </div>
          )}
          {(example.speedMode || example.speed_mode) && (
            <div className="solution-block speed-block">
              <div className="solution-label">Speed mode - golden step</div>
              <p><RichText text={String(example.speedMode || example.speed_mode)} /></p>
            </div>
          )}
          {(example.competitiveShortcut || example.competitive_shortcut) && (
            <div className="solution-block compete-block">
              <div className="solution-label">JEE / NEET foundation shortcut</div>
              <p><RichText text={String(example.competitiveShortcut || example.competitive_shortcut)} /></p>
            </div>
          )}
          {(example.answer || example.finalAnswer) && <div className="answer-chip">Answer: <RichText text={String(example.answer || example.finalAnswer)} /></div>}
        </Card>
      ))}
      {data.exercises.slice(0, 8).map((exercise, index) => (
        <Card key={exercise.id || index} className="lesson-card">
          <div className="eyebrow">{exercise.groupTitle ? String(exercise.groupTitle) : 'Exercise'}</div>
          <p>{String(exercise.problem || exercise.question || '')}</p>
          {Array.isArray(exercise.solution) && (
            <div className="solution-block board-block">
              <ol>{exercise.solution.map((step: string, i: number) => <li key={i}><RichText text={String(step)} /></li>)}</ol>
            </div>
          )}
          {exercise.finalAnswer && <div className="answer-chip">Answer: <RichText text={String(exercise.finalAnswer)} /></div>}
        </Card>
      ))}
    </div>
  );
}

export function ItsRevision() {
  const { data, error, reload } = useIts<ItsRevisionResponse>(() => api.itsRevision());
  if (error) return <Card className="empty-state"><h3>Revision queue unavailable</h3><p>{error}</p><Button size="sm" variant="secondary" onClick={reload}>Retry</Button></Card>;
  if (!data) return <Card className="empty-state"><p>Loading Real Numbers revision queue...</p></Card>;
  const next = data.nextSkill;
  return (
    <div className="lesson-stack">
      <Card className="lesson-card">
        <SectionHeader eyebrow="Adaptive Real Numbers" title="SM-2 revision queue" description="Deterministic spaced revision and prerequisite-aware next skill." action={<Badge tone={data.queue.counts.due ? 'saffron' : 'mint'}>{data.queue.counts.due} due</Badge>} />
        {next && (
          <div className="result-note">
            Next skill: <strong>{next.name}</strong> - {next.reason} (mastery {Math.round(next.mastery)}%)
          </div>
        )}
        {data.queue.due.length > 0 ? (
          <div className="formula-list">
            {data.queue.due.map((item) => (
              <div className="formula-row" key={item.id}>
                <strong>{item.name}</strong>
                <p>Due now - mastery {Math.round(item.mastery)}%, {item.attempts} attempt{item.attempts === 1 ? '' : 's'}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted">No concepts due right now. Practise the next unlocked skill or come back after the scheduled interval.</p>
        )}
      </Card>
      {data.queue.next.length > 0 && (
        <Card className="lesson-card">
          <div className="eyebrow">Upcoming revision</div>
          {data.queue.next.slice(0, 5).map((item) => (
            <p key={item.id}><strong>{item.name}</strong> - mastery {Math.round(item.mastery)}%{item.nextRevisionAt ? ` - next ${new Date(item.nextRevisionAt).toLocaleDateString()}` : ''}</p>
          ))}
        </Card>
      )}
      {data.mistakes.length > 0 && (
        <Card className="lesson-card">
          <SectionHeader eyebrow="Mistake notebook" title={`${data.mistakes.length} unresolved mistake${data.mistakes.length === 1 ? '' : 's'}`} />
          {data.mistakes.slice(0, 8).map((mistake) => (
            <div className="formula-row" key={mistake.questionId}>
              <strong>{mistake.question || mistake.questionId}</strong>
              {mistake.wrongExplanation && <p>{mistake.wrongExplanation}</p>}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

export function ItsRealNumbersFlashcards() {
  const { data, error, reload } = useIts<ItsFlashcardsResponse>(() => api.itsFlashcards());
  if (error) return <Card className="empty-state"><h3>Flashcards unavailable</h3><p>{error}</p><Button size="sm" variant="secondary" onClick={reload}>Retry</Button></Card>;
  if (!data) return <p className="text-xs text-muted">Loading adaptive Real Numbers flashcards...</p>;
  return <FlashcardDeck cards={data.cards} />;
}

export function ItsSkillMap() {
  const { data, error, reload } = useIts<ItsSkillMapData>(() => api.itsSkillMap());
  if (error) return <Card className="empty-state"><h3>Skill map unavailable</h3><p>{error}</p><Button size="sm" variant="secondary" onClick={reload}>Retry</Button></Card>;
  if (!data) return null;
  return (
    <Card className="lesson-card">
      <SectionHeader
        eyebrow="Adaptive Real Numbers"
        title={data.title || 'Real Numbers skill map'}
        description="Mastery, prerequisite locks, and the next best skill, computed deterministically from your practice."
        action={<Badge tone="mint">{Math.round(data.average || 0)}% average</Badge>}
      />
      {data.nextSkill && <div className="result-note">Next: <strong>{data.nextSkill.name}</strong> - {data.nextSkill.reason}</div>}
      <div className="formula-list">
        {data.nodes.map((node) => (
          <div className="formula-row" key={node.id}>
            <strong>{node.label}</strong>
            <div className="inline-stats">
              <Badge tone={node.state === 'mastered' ? 'mint' : node.state === 'locked' ? 'neutral' : 'saffron'}>{node.state}</Badge>
              <span>{Math.round(node.mastery)}% mastery</span>
              {node.prerequisites.length > 0 && <span>prerequisites: {node.prerequisites.join(', ')}</span>}
            </div>
            <ProgressBar value={node.mastery} height={5} />
          </div>
        ))}
      </div>
      {data.edges.length > 0 && (
        <p className="text-muted">Prerequisite edges: {data.edges.map(([from, to]) => `${from} -> ${to}`).join('; ')}</p>
      )}
    </Card>
  );
}
