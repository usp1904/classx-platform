import type {
  AdaptivePracticeSession,
  Badge,
  ChapterDetail,
  Curriculum,
  ExamPaper,
  ExamKey,
  GamifyXpResult,
  IntentMode,
  ItsAnswer,
  ItsExamplesResponse,
  ItsFlashcardsResponse,
  ItsQuizResponse,
  ItsRevisionResponse,
  ItsSkillMap,
  ItsStateResponse,
  LeaderboardEntry,
  LearningAid,
  LearningAidAnswer,
  LearningAidsData,
  LearningAidsIds,
  LibraryData,
  OkfSearchResult,
  OkfStats,
  OkfTopic,
  ParentView,
  Plan,
  PracticeResult,
  PracticeSession,
  Progress,
  SearchResult,
  TutorResponse,
  VideoCatalog,
  YouTubePlayerConfig,
  YouTubeSearchItem,
  YouTubeValidation,
} from './types';
import { handleMockRequest, isMockMode, setMockMode } from './services/mockApi.ts';
import { normalizeAcademicPayload } from './lib/sanitize.ts';

export { isMockMode, setMockMode, handleMockRequest };

function engageAutoMock() {
  // Session-only: one transient network/server failure must not pin the
  // student in the degraded mock dataset across reloads. A reload retries
  // the real API; explicit static-mock builds still engage via env.
  if (typeof window !== 'undefined') {
    (window as unknown as { __classx_auto_mock?: boolean }).__classx_auto_mock = true;
  }
}

const json = async <T>(url: string, init?: RequestInit): Promise<T> => {
  // Explicit or active mock mode: dispatch straight to client-side mock service
  if (isMockMode()) {
    return normalizeAcademicPayload(await handleMockRequest<T>(url, init));
  }

  try {
    const response = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
      ...init,
    });

    const contentType = response.headers.get('content-type') || '';

    // Check for SPA HTML catch-all (GitHub Pages / Cloudflare 404 returning index.html)
    if (contentType.includes('text/html') || response.status === 404) {
      engageAutoMock();
      return normalizeAcademicPayload(await handleMockRequest<T>(url, init));
    }

    const payload = await response.json().catch(() => null);

    // Check for service-worker offline response { ok: false, error: 'offline' } or non-OK response
    if (!response.ok || (payload && payload.ok === false && payload.error === 'offline')) {
      engageAutoMock();
      return normalizeAcademicPayload(await handleMockRequest<T>(url, init));
    }

    return normalizeAcademicPayload(payload as T);
  } catch (_networkError) {
    // Network failure, CORS issue, or server offline -> fallback to mock without crashing
    engageAutoMock();
    return normalizeAcademicPayload(await handleMockRequest<T>(url, init));
  }
};

export const api = {
  health: () => json<{ ok: boolean; curriculum: Record<string, number>; rag: Record<string, number> }>('/api/health'),
  curriculum: () => json<{ ok: boolean; meta: Curriculum['meta']; subjects: Curriculum['subjects'] }>('/api/curriculum'),
  chapter: (subjectId: string, chapterId: string) => json<ChapterDetail>(`/api/chapters/${subjectId}/${chapterId}`),
  search: (q: string, subjectId?: string, limit = 8) =>
    json<{ ok: boolean; results: SearchResult[]; diagnostics: { latencyMs: number; strategy: string } }>(
      `/api/search?q=${encodeURIComponent(q)}${subjectId ? `&subjectId=${encodeURIComponent(subjectId)}` : ''}&limit=${limit}`,
    ),
  tutor: (body: { question: string; mode: string; subjectId?: string; chapterId?: string; intentMode?: IntentMode; persona?: { role?: string; exam?: string; depth?: string; ageBand?: string }; history?: { role: string; content: string }[] }) =>
    json<TutorResponse>('/api/tutor', { method: 'POST', body: JSON.stringify(body) }),
  ragAnalyze: (body: { question: string; mode?: string; subjectId?: string; chapterId?: string; intentMode?: IntentMode; persona?: { role?: string; exam?: string; depth?: string; ageBand?: string }; history?: { role: string; content: string }[] }) =>
    json<TutorResponse>('/api/rag/analyze', { method: 'POST', body: JSON.stringify(body) }),
  startPractice: (body: { subjectId: string; chapterId?: string; count?: number; difficulty?: string }) =>
    json<PracticeSession>('/api/practice/start', { method: 'POST', body: JSON.stringify(body) }),
  submitPractice: (sessionId: string, answers: Record<string, number>) =>
    json<PracticeResult>('/api/practice/submit', { method: 'POST', body: JSON.stringify({ sessionId, answers }) }),
  generateExam: (body: { subjectId: string; chapterIds?: string[]; counts?: { mcq: number; short: number; long: number } }) =>
    json<ExamPaper>('/api/exam/generate', { method: 'POST', body: JSON.stringify(body) }),
  submitExam: (paperId: string, answers: Record<string, number>, subjectiveMarks: Record<string, number>) =>
    json<PracticeResult>('/api/exam/submit', { method: 'POST', body: JSON.stringify({ paperId, answers, subjectiveMarks }) }),
  examKey: (paperId: string) => json<ExamKey>(`/api/exam/${paperId}/key`),
  plan: () => json<{ ok: boolean; plan: Plan }>('/api/plan'),
  library: () => json<{ ok: boolean } & LibraryData>('/api/library'),
  progress: (userId = 'guest') => json<{ ok: boolean; progress: Progress }>(`/api/progress?userId=${userId}`),
  saveProgress: (progress: Progress) => json<{ ok: boolean; progress: Progress }>('/api/progress', { method: 'PUT', body: JSON.stringify(progress) }),
  video: (subjectId: string, chapterId: string) =>
    json<VideoCatalog>(`/api/video/${subjectId}/${chapterId}`),
  knowledgeHub: (subjectId: string, chapterId: string) =>
    json<{ ok: boolean; hub: NonNullable<VideoCatalog['hub']>; videos: VideoCatalog['videos']; video: VideoCatalog['video']; validation: VideoCatalog['validation'] }>(`/api/knowledge-hub/${subjectId}/${chapterId}`),
  saveVideoProgress: (body: { userId: string; chapterId: string; positionSec: number; durationSec: number; bookmarked: boolean }) =>
    json<{ ok: boolean; saved: boolean }>('/api/video/progress', { method: 'POST', body: JSON.stringify(body) }),
  gamifyBadges: () => json<{ ok: boolean; badges: Badge[] }>('/api/gamify/badges'),
  gamifyLeaderboard: (limit = 20) =>
    json<{ ok: boolean; leaderboard: LeaderboardEntry[] }>(`/api/gamify/leaderboard?limit=${limit}`),
  gamifyXp: (body: { userId?: string; amount: number; reason?: string }) =>
    json<GamifyXpResult>('/api/gamify/xp', { method: 'POST', body: JSON.stringify(body) }),
  parentView: (childUserId: string) => json<{ ok: boolean; parent: ParentView }>(`/api/parent/${childUserId}`),
  parentLink: (childUserId: string) =>
    json<{ ok: boolean; linked: boolean; childUserId: string; linkedAt: string }>('/api/parent/link', { method: 'POST', body: JSON.stringify({ childUserId }) }),
  graph: (subjectId: string, chapterId: string) =>
    json<{ ok: boolean; graph: { nodes: { id: string; label: string; group?: string }[]; edges: [string, string][]; title?: string; source?: string } }>(`/api/graph/${subjectId}/${chapterId}`),
  adaptivePractice: (body: { subjectId?: string; chapterId?: string; count?: number; currentDifficulty?: string; accuracy?: number }) =>
    json<AdaptivePracticeSession>('/api/practice/adaptive', { method: 'POST', body: JSON.stringify(body) }),
  okfStats: () => json<{ ok: boolean } & OkfStats>('/api/okf/stats'),
  okfTopics: (tags?: string) => json<{ ok: boolean; okfVersion: string; topics: OkfTopic[] }>(`/api/okf/topics${tags ? `?tags=${encodeURIComponent(tags)}` : ''}`),
  multimodelSearch: (q: string, opts?: { subjectId?: string; chapterId?: string; limit?: number; difficulty?: string; tags?: string }) =>
    json<{ ok: boolean; query: string; results: OkfSearchResult[]; diagnostics: any }>(
      `/api/search/multimodel?q=${encodeURIComponent(q)}&limit=${opts?.limit || 10}${opts?.subjectId ? `&subjectId=${encodeURIComponent(opts.subjectId)}` : ''}${opts?.chapterId ? `&chapterId=${encodeURIComponent(opts.chapterId)}` : ''}${opts?.difficulty ? `&difficulty=${encodeURIComponent(opts.difficulty)}` : ''}${opts?.tags ? `&tags=${encodeURIComponent(opts.tags)}` : ''}`,
    ),
  learningAids: (subjectId: string, chapterId: string, opts?: { userId?: string; persona?: string; topic?: string; mode?: string }) => {
    const params = new URLSearchParams();
    if (opts?.userId) params.set('userId', opts.userId);
    if (opts?.persona) params.set('persona', opts.persona);
    if (opts?.topic) params.set('topic', opts.topic);
    if (opts?.mode) params.set('mode', opts.mode);
    const qs = params.toString();
    return json<{ ok: boolean } & LearningAidsData>(`/api/learning-aids/${subjectId}/${chapterId}${qs ? `?${qs}` : ''}`);
  },
  learningAidsIds: () => json<{ ok: boolean } & LearningAidsIds>('/api/learning-aids/ids'),
  learningAidsGroup: (group: string) => json<{ ok: boolean; group: string; aids: string[] }>(`/api/learning-aids/group/${group}`),
  learningAidsAsk: (body: { subjectId: string; chapterId: string; aidId: string; question: string; persona?: string; history?: Array<{ role: string; content: string }> }) =>
    json<LearningAidAnswer>('/api/learning-aids/ask', { method: 'POST', body: JSON.stringify(body) }),
  itsAsk: (body: { question: string; history?: Array<{ role: string; content: string }>; conceptId?: string; questionId?: string; selected?: number; hintLevel?: number }) =>
    json<ItsAnswer>('/api/its/ask', { method: 'POST', body: JSON.stringify(body) }),
  itsAttempt: (body: { conceptId: string; questionId?: string; correct: boolean; hintUsed?: boolean; misconception?: string; question?: string; selected?: number; correctIndex?: number; explanation?: string; wrongExplanation?: string }) =>
    json<{ ok: boolean; deterministic: boolean; concept: unknown; nextSkill: ItsAnswer['nextSkill']; averageMastery: number }>('/api/its/attempt', { method: 'POST', body: JSON.stringify(body) }),
  itsQuiz: (count = 5) => json<ItsQuizResponse>(`/api/its/quiz?count=${count}`),
  itsSubmitQuiz: (body: { questionIds: string[]; answers: Record<string, number> }) =>
    json<PracticeResult>('/api/its/quiz/submit', { method: 'POST', body: JSON.stringify(body) }),
  itsState: () => json<ItsStateResponse>('/api/its/state'),
  itsRevision: () => json<ItsRevisionResponse>('/api/its/revision'),
  itsExamples: (conceptId?: string, query?: string) => {
    const params = new URLSearchParams();
    if (conceptId) params.set('conceptId', conceptId);
    if (query) params.set('q', query);
    const qs = params.toString();
    return json<ItsExamplesResponse>(`/api/its/examples${qs ? `?${qs}` : ''}`);
  },
  itsFlashcards: () => json<ItsFlashcardsResponse>('/api/its/flashcards'),
  itsSkillMap: () => json<ItsSkillMap>('/api/its/skill-map'),
  itsEval: () => json<Record<string, unknown>>('/api/its/eval'),
  learningAidsAskStream: async (
    body: { subjectId: string; chapterId: string; aidId: string; question: string; persona?: string; history?: Array<{ role: string; content: string }> },
    handlers: {
      onStage?: (stage: { name: string; status?: string; detail?: unknown; elapsedMs?: number }) => void;
      signal?: AbortSignal;
    } = {},
  ): Promise<LearningAidAnswer> => {
    if (isMockMode()) {
      handlers.onStage?.({ name: 'received', status: 'completed' });
      const res = await json<LearningAidAnswer>('/api/learning-aids/ask', { method: 'POST', body: JSON.stringify(body) });
      handlers.onStage?.({ name: 'completed', status: 'completed', detail: { cached: true } });
      return res;
    }
    const response = await fetch('/api/learning-aids/ask/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: handlers.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error('Unable to stream this answer right now.');
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalAnswer: LearningAidAnswer | null = null;
    let streamError = '';
    const handleBlock = (block: string) => {
      let event = 'message';
      const dataLines: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) return;
      let data: any = null;
      try { data = JSON.parse(dataLines.join('\n')); } catch { return; }
      if (event === 'stage') handlers.onStage?.(data);
      else if (event === 'answer') finalAnswer = data as LearningAidAnswer;
      else if (event === 'error') streamError = String(data?.error || 'Unable to stream this answer right now.');
    };
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        handleBlock(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf('\n\n');
      }
    }
    if (buffer.trim()) handleBlock(buffer);
    if (streamError) throw new Error(streamError);
    if (!finalAnswer) throw new Error('No answer returned.');
    return finalAnswer;
  },
  youtubeConfig: () => json<YouTubePlayerConfig>('/api/youtube/player-config'),
  youtubeValidate: (videoId: string) => json<YouTubeValidation>(`/api/youtube/validate/${encodeURIComponent(videoId)}`),
  youtubeSearch: (q: string, limit = 12) =>
    json<{ ok: boolean; items: YouTubeSearchItem[]; reason: string | null; source?: string }>(`/api/youtube/search?q=${encodeURIComponent(q)}&limit=${limit}`),
};
