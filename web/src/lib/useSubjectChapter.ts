import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from './store';

interface Options {
  onReset?: () => void;
  onInvalidChapter?: () => void;
}

export function useSubjectChapter({ onReset, onInvalidChapter }: Options = {}) {
  const { curriculum } = useApp();
  const [params, setParams] = useSearchParams();
  const initialSubject = params.get('subject') || 'mathematics';
  const initialChapter = params.get('chapter') || '';
  const [subjectId, setSubjectId] = useState(initialSubject);
  const [chapterId, setChapterId] = useState(initialChapter);

  const subject = curriculum?.subjects.find((item) => item.id === subjectId) || curriculum?.subjects[0];
  const chapterOptions = useMemo(() => (subject?.chapters || []).filter((chapter) => chapter.stats.quizzes > 0), [subject]);
  const activeChapter = chapterOptions.find((chapter) => chapter.id === chapterId);

  useEffect(() => {
    if (!chapterId) return;
    if (chapterOptions.length && !chapterOptions.some((chapter) => chapter.id === chapterId)) {
      setChapterId('');
      onInvalidChapter?.();
    }
  }, [chapterId, chapterOptions]);

  const chooseSubject = (id: string) => {
    setSubjectId(id);
    setChapterId('');
    onReset?.();
    const next = new URLSearchParams(params);
    next.set('subject', id);
    next.delete('chapter');
    setParams(next, { replace: true });
  };

  const chooseChapter = (id: string) => {
    setChapterId(id);
    onReset?.();
    const next = new URLSearchParams(params);
    next.set('subject', subjectId);
    if (id) next.set('chapter', id); else next.delete('chapter');
    setParams(next, { replace: true });
  };

  return { subjectId, chapterId, subject, chapterOptions, activeChapter, chooseSubject, chooseChapter };
}
