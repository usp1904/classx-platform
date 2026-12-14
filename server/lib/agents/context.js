import { getChapter, subjects } from '../data.js';
import { resolvePersona, PERSONAS } from './personas.js';

// Foundation layer shared by every learning-aid agent: topic, subject,
// curriculum structure, learning history, proficiency and the active persona
// derived from the request. Anonymous/guest callers get Class-X defaults.
export function deriveProficiency(progress) {
  const practice = progress?.practice || {};
  const answered = Number(practice.answered) || 0;
  const correct = Number(practice.correct) || 0;
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) / 100 : null;
  const xp = Number(progress?.xp) || 0;
  const completedCount = Object.keys(progress?.completedChapters || {}).length;

  let level = 'beginner';
  if (xp >= 1000 || (accuracy != null && accuracy >= 0.8 && answered >= 20)) level = 'advanced';
  else if (xp >= 200 || (accuracy != null && accuracy >= 0.6 && answered >= 10) || completedCount >= 3) level = 'intermediate';

  const targetDifficulty = level === 'advanced'
    ? 'complex'
    : level === 'intermediate'
      ? 'medium'
      : (accuracy != null && accuracy >= 0.8 && answered >= 5 ? 'medium' : 'simple');
  const eliDefaultLevel = level === 'advanced' ? 'eli18' : level === 'intermediate' ? 'eli15' : 'eli10';

  return { level, accuracy, xp, answered, correct, completedCount, targetDifficulty, eliDefaultLevel };
}

export function buildSharedContext({ subjectId, chapterId, progress, persona, topic } = {}) {
  const chapter = subjectId && chapterId ? getChapter(subjectId, chapterId) : null;
  const subject = subjects.find((s) => s.id === subjectId) || null;
  const subjectChapters = subject ? subject.chapters.map((c) => c.id) : [];
  const index = subjectChapters.indexOf(chapterId);
  const proficiency = deriveProficiency(progress);
  const activePersona = resolvePersona(persona);

  return {
    topic: topic?.name || chapter?.name || chapterId || 'Chapter',
    topicId: topic?.id || 'all',
    topicAuto: Boolean(topic?.auto),
    persona: activePersona,
    personaLabel: PERSONAS[activePersona]?.label || 'Student',
    subjectId: subjectId || null,
    chapterId: chapterId || null,
    subjectName: subject?.name || subjectId || null,
    audienceLevel: 'Class X',
    learningGoal: chapter?.summary || `Master ${chapter?.name || chapterId || 'this chapter'} for the CBSE Class X board examination.`,
    proficiency,
    completedChapterIds: Object.keys(progress?.completedChapters || {}),
    learningHistory: {
      recent: Array.isArray(progress?.recent) ? progress.recent.slice(0, 10) : [],
      streak: Number(progress?.streak) || 1,
    },
    curriculumStructure: {
      unitName: chapter?.unitName || chapter?.unit || '',
      order: index >= 0 ? index + 1 : null,
      totalChapters: subjectChapters.length,
      prevChapterId: index > 0 ? subjectChapters[index - 1] : null,
      nextChapterId: index >= 0 && index < subjectChapters.length - 1 ? subjectChapters[index + 1] : null,
      subjectChapters,
    },
    previousOutputs: {},
  };
}
