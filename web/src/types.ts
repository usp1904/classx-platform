export type SubjectId = 'mathematics' | 'science' | 'social-science' | 'english' | string;

export interface ChapterStats {
  concepts: number;
  theorems: number;
  examples: number;
  exercises: number;
  quizzes: number;
  visuals: number;
  misconceptions: number;
  authored: boolean;
}

export interface Chapter {
  id: string;
  name: string;
  number: number;
  order: number;
  unitId: string;
  unitName: string;
  marks: number | null;
  periods: number | null;
  summary: string;
  difficulty: string;
  lessonId: string | null;
  hasContent: boolean;
  isPartial: boolean;
  stats: ChapterStats;
  topics: { id: string; name: string; difficulty: string; periods: number | null }[];
}

export interface Unit {
  id: string;
  name: string;
  section: string;
  marks: number | null;
  periods: number | null;
  topics: { id: string; name: string; difficulty: string; periods: number | null }[];
}

export interface Subject {
  id: SubjectId;
  name: string;
  shortName: string;
  accent: string;
  icon: string;
  code: string;
  maxMarks: number;
  internalMarks: number;
  totalPeriods: number;
  description: string;
  units: Unit[];
  chapters: Chapter[];
  coverage: { total: number; authored: number; partial: number; syllabusOnly: number };
}

export interface Curriculum {
  meta: { board: string; class: string; academicYear: string; generatedAt: string; source: string };
  subjects: Subject[];
}

export interface Concept {
  name?: string;
  title?: string;
  explanation?: string;
  key_points?: string[];
  real_life_application?: string;
  purpose?: string;
  day_to_day_usage?: string[];
  video_embed?: string;
}

export interface TheoremExample {
  problem?: string;
  indiandiaspora_context?: string;
  solution_step_by_step?: string[];
  final_answer?: string;
}

export interface Theorem {
  name: string;
  statement?: string;
  proposed_by?: { name?: string; era?: string; location?: string; book?: string; known_as?: string };
  historical_context?: string;
  why_proposed?: string;
  real_world_utility?: string;
  why_students_learn?: string;
  examples?: TheoremExample[];
}

export interface WorkedExample {
  topic?: string;
  title?: string;
  answer?: string;
  solution?: string[];
  board_tip?: string;
  exam_tip?: string;
  problem?: string;
  board_mode?: string[];
  speed_mode?: string;
  competitive_shortcut?: string;
}

export interface ExerciseProblem {
  id?: string;
  question: string;
  solution?: string[];
  final_answer?: string;
  difficulty?: string;
  book_source?: string;
}

export interface ExerciseGroup {
  title?: string;
  objective?: string;
  problems?: ExerciseProblem[];
}

export interface QuizQuestion {
  id?: string;
  question: string;
  options: string[];
  correct: number;
  explanation?: { correct?: string; wrong_options?: Record<string, string> };
}

export interface ModelPaperQuestion {
  id?: string;
  question: string;
  answer?: string;
  steps?: string[];
  hints?: string[];
}

export interface MindMapBranch {
  concept: string;
  sub_nodes?: string[];
  connections?: string;
}

export interface FlowStep {
  order?: number;
  action?: string;
  decision?: boolean;
  if_yes?: number | string;
  if_no?: number | string;
  next?: number | string;
}

export interface Visualization {
  rendererType: string;
  syllabusSource?: string;
  visualizationProperties: Record<string, unknown>;
}

export interface Misconception {
  misconception?: string;
  correction?: string;
  [key: string]: unknown;
}

export interface NoteProblem {
  id?: string;
  kind?: 'worked_example' | 'exercise';
  question: string;
  steps: string[];
  final_answer: string;
  marks?: number;
  difficulty?: string;
  topic?: string;
  title?: string;
  group?: string;
  board_tip?: string;
  exam_tip?: string;
  speed_mode?: string;
  competitive_shortcut?: string;
  hints?: string[];
}

export interface NotePracticeSet {
  id: string;
  title: string;
  level?: string;
  body?: string;
  questions: NoteProblem[];
}

export interface NoteSection {
  id: string;
  title: string;
  body: string;
  key_points?: string[];
  memory_hook?: string;
  problems?: NoteProblem[];
  practiceSets?: NotePracticeSet[];
}

export interface ChapterNotes {
  overview: string;
  sections: NoteSection[];
  formula_sheet?: { name: string; formula: string; note?: string }[];
  quick_revision?: string[];
}

export interface ExamAnswerStep {
  text: string;
  marks: number;
}

export interface ExamQuestion {
  id: string;
  marks: number;
  type?: string;
  question: string;
  answer_steps: ExamAnswerStep[];
  final_answer?: string;
  memory_hook?: string;
  keywords?: string[];
}

export interface Lesson {
  id: string;
  chapter: string;
  title: string;
  chapterId: string;
  subjectId: string;
  subjectName: string;
  unitName: string;
  examWeightage: number | null;
  outcomes?: string[];
  prerequisite_nodes?: string[];
  concepts?: Concept[];
  theorems?: Theorem[];
  worked_examples?: WorkedExample[];
  exercises?: Record<string, ExerciseGroup>;
  quizzes?: Record<string, QuizQuestion[]>;
  model_papers?: Record<string, ModelPaperQuestion[]>;
  vedic_math_shortcuts?: Record<string, unknown>[];
  mind_maps?: { title?: string; root?: string; branches?: MindMapBranch[] };
  concept_maps?: { title?: string; nodes?: { id: string; label: string; group?: string }[]; edges?: [string, string][] };
  flowcharts?: { title?: string; steps?: FlowStep[] }[];
  visualizations?: Visualization[];
  common_misconceptions?: (string | Misconception)[];
  notes?: ChapterNotes;
  exam_questions?: ExamQuestion[];
  advanced_extensions?: { book?: string; topics?: string[] };
  competitive_bridge_extensions?: { book?: string; topics?: string[] };
  stats?: ChapterStats;
}

export interface ChapterDetail {
  ok: boolean;
  chapter: Chapter & { subjectName: string; subjectId: string };
  lesson: Lesson | null;
  graph: {
    title?: string;
    nodes: { id: string; label: string; group?: string }[];
    edges: [string, string][];
    source: string;
  };
  related: { subjectId: string; chapterId: string; chapterName: string; title: string; type: string }[];
  available: { practice: boolean; notes: boolean; mock: boolean };
}

export interface SearchResult {
  id: string;
  title: string;
  text: string;
  type: string;
  subjectId: string;
  subjectName: string;
  chapterId: string;
  chapterName: string;
  anchor: string;
  score: number;
  source?: string;
  page?: number | null;
  pdfPage?: number | null;
  book?: string | null;
  docId?: string;
  sectionPath?: string[];
  chunkIndex?: number;
  checksum?: string;
}

export interface Citation {
  chunkId: string;
  title: string;
  chapterId: string;
  subjectId: string;
  chapter: string;
  subject: string;
  type: string;
  anchor: string;
  source: string;
  page: number | null;
  pdfPage?: number | null;
  book?: string | null;
  docId?: string;
  sectionPath?: string[];
  chunkIndex?: number;
  checksum?: string;
}

export type IntentMode = 'BOARD_EXAM' | 'COMPETITIVE_BRIDGE';

export interface OKFFilters {
  subject: string;
  chapter_id: string;
  topic_tag: string;
  content_block_type: string;
  source_type: string;
}

export interface QueryAnalysis {
  intent_mode: IntentMode;
  target_exam?: string;
  okf_filters: OKFFilters;
  bm25_keywords: string[];
  hyde_passage: string;
  is_valid?: boolean;
}

export interface LayeredAnswer {
  coreIntuition: string;
  boardAnswer: string;
  competitiveBridge: string;
  examinersTrap: string;
}

export interface VisualAidVideo {
  video_id: string;
  start_sec: number;
  end_sec: number;
  concept_title: string;
  observation_cue: string;
}

// Curated Ask Tutor concept short: total duration always within 8-20s
// (server catalog gate + player runtime backstop). Absent/null means no
// qualifying short — never substitute a longer video.
export interface ConceptShort {
  videoId: string;
  subjectId: string;
  chapterId: string;
  title: string;
  author?: string;
  durationSec: number;
  concept: string;
  keywords?: string[];
}

export interface PipelineStage {
  node: string;
  status: 'pending' | 'running' | 'completed' | 'rewrite' | 'failed' | string;
  output?: string;
  error?: string;
}

export interface TextbookReference {
  okfVersion: string;
  rawVersion?: string;
  generatedAt?: string | null;
  subjectId: string;
  chapterId: string;
  chapterName: string;
  bookCode: string;
  pages: number | null;
  sha256: string | null;
}

export interface TutorAlignment {
  subjectId?: string | null;
  chapterId?: string | null;
  chapterName?: string | null;
  okfVersion?: string;
  textbook?: TextbookReference | null;
  coverage?: Record<string, number> | null;
  uncoveredTopics?: string[];
  textbookPages?: number[];
  chunksByType?: Record<string, number>;
  topics?: Array<{ id: string; name: string; conceptCount: number; textbookPages: number[]; chunkIds: string[] }>;
}

export interface TutorResponse {
  ok: boolean;
  answer: string;
  sources: Citation[];
  retrieval: {
    query: string;
    expandedTerms: string[];
    strategy: string;
    candidates: number;
    latencyMs: number;
    intent: string[];
    engine?: string;
    usedChunkIds?: string[];
    providerError?: string;
  };
  provider?: { mode: string; model: string };
  intentMode?: IntentMode;
  analysis?: QueryAnalysis;
  alignment?: TutorAlignment;
  graderVerdict?: 'PASS' | 'REWRITE_QUERY' | 'INSUFFICIENT_EVIDENCE';
  answerLayers?: LayeredAnswer | null;
  visualAid?: Visualization | null;
  visualAidVideo?: VisualAidVideo | null;
  conceptShort?: ConceptShort | null;
  pipelineStages?: PipelineStage[];
  persona?: { role: string; exam: string; depth: string; ageBand?: string | null };
  answerPlan?: Record<string, unknown>;
}

export interface PracticeQuestion {
  id: string;
  type: 'mcq' | 'subjective';
  question: string;
  options?: string[];
  marks: number;
  difficulty: string;
  chapterId: string;
  chapterName: string;
  subjectId: string;
  source: string;
}

export interface PracticeSession {
  ok: boolean;
  sessionId: string;
  durationMin: number;
  questions: PracticeQuestion[];
  meta: { count: number; subjectId: string; chapterId: string | null; totalMarks: number };
}

export interface ReviewItem {
  id: string;
  type: string;
  question: string;
  options?: string[];
  selected: number | null;
  correctIndex?: number;
  correct?: boolean;
  awarded?: number;
  marks: number;
  explanation?: string;
  steps?: string[];
  answer?: string;
  hints?: string[];
  chapterName: string;
  source?: string;
}

export interface PracticeResult {
  ok: boolean;
  sessionId: string;
  kind: 'practice' | 'exam';
  score: number;
  total: number;
  percentage: number;
  attempted: number;
  questionCount: number;
  accuracy: number;
  review: ReviewItem[];
  nextSkill?: ItsNextSkill | null;
  mastery?: ItsMasteryMap;
  deterministic?: boolean;
  engine?: string;
}

export interface ExamSection {
  id: string;
  title: string;
  instruction: string;
  marks: number;
  questions: PracticeQuestion[];
}

export interface ExamPaper {
  ok: boolean;
  paperId: string;
  subjectId: string;
  subjectName: string;
  totalMarks: number;
  durationMin: number;
  sectionCount: number;
  sections: ExamSection[];
  instructions: string[];
}

export interface ExamKeyItem {
  id: string;
  section: string;
  question: string;
  marks: number;
  steps?: string[];
  answer?: string;
  hints?: string[];
  source?: string;
}

export interface ExamKey {
  ok: boolean;
  paperId: string;
  subjective: ExamKeyItem[];
}

export interface Progress {
  userId: string;
  xp: number;
  streak: number;
  lastActive: string | null;
  completedChapters: Record<string, { at: string; score?: number }>;
  chapterMinutes: Record<string, number>;
  practice: { attempts: number; correct: number; answered: number };
  exams: { at: string; subjectId: string; score: number; total: number }[];
  recent: { type: string; subjectId?: string; chapterId?: string; title: string; at: string }[];
  planChecks: Record<string, boolean>;
  bookmarks: string[];
  updatedAt: string | null;
  videoProgress?: Record<string, { positionSec: number; durationSec: number; bookmarked: boolean; updatedAt: string }>;
  badges?: { id: string; name: string; xp: number }[];
}

export interface PlanWeek {
  week: number;
  phase: string;
  phaseName: string;
  chapterId: string;
  chapterName: string;
  subjectId: string;
  focus: string;
  minutes: number;
  target: string;
  resource: string;
}

export interface Plan {
  meta?: Record<string, unknown>;
  pedagogy?: Record<string, string>;
  validation?: unknown;
  phases?: Record<string, { name: string; strategy: string; totalTime: string; boardExamWeightage: string }>;
  weeks: PlanWeek[];
}

export interface LibraryData {
  formulas: { id: string; subjectId: string; subjectName: string; chapterId: string; chapterName: string; name: string; statement: string; example: string }[];
  shortcuts: { id: string; subjectId: string; chapterId: string; chapterName: string; name?: string; title?: string; [key: string]: unknown }[];
  flashcards: { id: string; subjectId: string; chapterId: string; chapterName: string; difficulty: string; front: string; back: string; options?: string[]; correct?: number }[];
}

/* ---- SPEC-16 Video lessons ---- */
export interface VideoLesson {
  id: string;
  provider: 'youtube' | 'self';
  videoId: string;
  title: string;
  durationSec: number;
  chapterId: string;
  channel?: string;
  safe?: boolean;
  verified?: boolean;
  verifiedAt?: string | null;
  rating?: number | null;
  summary?: string;
  validityScore?: number;
  url?: string;
}
export interface VideoCatalog {
  ok: boolean;
  video: VideoLesson;
  videos?: VideoLesson[];
  chapterId: string;
  subjectId: string;
  gating: { requiredMastery: number };
  validation?: {
    provider: string;
    method: string;
    generatedAt: string;
    verified: boolean;
    safetyFilter: string;
  } | null;
  hub?: KnowledgeHub;
}

export interface YouTubePlayerConfig {
  ok: boolean;
  educationEnabled: boolean;
  educationBase: string | null;
  educationToken: string | null;
  origin: string | null;
}

export interface YouTubeValidation {
  ok: boolean;
  videoId: string;
  validated: boolean;
  reason: string | null;
  verifiedBy?: string;
  title?: string;
  author?: string;
  thumbnailUrl?: string | null;
  embeddable?: boolean;
  publicVideo?: boolean;
  ageRestricted?: boolean;
  regionBlocked?: boolean;
  regionCode?: string;
}

export interface YouTubeSearchItem {
  videoId: string;
  title: string;
  channel: string;
  publishedAt: string | null;
  thumbnail: string | null;
  duration: string | null;
}

export interface HubConcept {
  name: string;
  purpose: string;
  realLife: string;
}

export interface HubVisual {
  title: string;
  type: string;
  description?: string;
}

export interface HubWorkedExample {
  title: string;
  problem: string;
  steps: string[];
  shortcut: string;
}

export interface HubQuickCheck {
  level?: string;
  question: string;
  options: string[];
  correct: number;
  explanation: string;
}

export interface KnowledgeHub {
  title: string;
  subjectId: string;
  subjectName: string;
  chapterId: string;
  chapterName: string;
  unitName: string;
  marks: number;
  periods: number;
  difficulty: string;
  summary: string;
  examWeightage: number;
  topics: string[];
  understand: {
    outcomes: string[];
    concepts: HubConcept[];
  };
  visualize: {
    items: HubVisual[];
    mindMap: { title: string; branches: string[] } | null;
    flowcharts: string[];
  };
  remember: {
    keyPoints: string[];
    theorems: { name: string; statement: string }[];
    misconceptions: string[];
    shortcuts: { title: string; concept: string; application: string }[];
  };
  revise: {
    quickCheck: HubQuickCheck[];
    revisionPlan: string[];
    questionBank: { total: number; mcq: number; subjective: number };
  };
  apply: {
    workedExamples: HubWorkedExample[];
    tips: string[];
    practice: { subjectId: string; chapterId: string; suggestedCount: number };
  };
  connect: {
    academics: string[];
    competitive: string[];
    realLife: string[];
    indianContext: string[];
    careers: string[];
  };
  sources: { title: string; url: string; type: string }[];
  videos: VideoLesson[];
  video: VideoLesson | null;
  videoValidation: VideoCatalog['validation'];
}
export interface VideoProgress {
  chapterId: string;
  positionSec: number;
  durationSec: number;
  bookmarked: boolean;
  updatedAt: string;
}

/* ---- SPEC-18 Gamification ---- */
export interface Badge {
  id: string;
  name: string;
  xp: number;
}
export interface GamifyXpResult {
  ok: boolean;
  xp: number;
  badges: { id: string; name: string; xp: number }[];
  reason: string;
}
export interface LeaderboardEntry {
  userId: string;
  xp: number;
  streak: number;
  completedChapters: number;
  badges: number;
  lastActive: string;
}

/* ---- SPEC-19 Parent dashboard ---- */
export interface ParentView {
  childUserId: string;
  xp: number;
  streak: number;
  completedChapters: number;
  practice: { attempts: number; correct: number; answered: number };
  exams: { at: string; subjectId: string; score: number; total: number }[];
  badges: { id: string; name: string; xp: number }[];
  recent: { type: string; subjectId?: string; chapterId?: string; title: string; at: string }[];
  lastActive: string | null;
}

/* ---- OKF metadata alignment ---- */
export interface OkfTopic {
  subjectId: string;
  topicId: string;
  topicName: string;
  parentUnit: string;
  difficulty: string;
  estimatedPeriods: number;
  tags: string[];
  okfVersion: string;
  board: string;
  class: string;
  academicYear: string;
}
export interface OkfStats {
  loaded: boolean;
  topicCount: number;
  tagCount: number;
  unitCount: number;
  okfVersion: string;
  syllabusFormat?: string;
  textbookOkfVersion?: string | null;
  textbookVersion?: string | null;
  textbookChapters?: number;
  textbookGeneratedAt?: string | null;
}
export interface OkfSearchResult extends SearchResult {
  okf?: {
    version: string;
    topic: { id: string; name: string; difficulty: string } | null;
    tags: string[];
    board: string;
    class: string;
    academicYear: string;
  };
}

/* ---- SPEC-17 Adaptive practice ---- */
export interface AdaptivePracticeSession extends PracticeSession {
  adaptive: { difficulty: string; accuracy?: number };
}

/* ---- SPEC-23 Learning Aids ---- */
export interface LearningAid {
  id: string;
  label: string;
  group: string;
  hasContent: boolean;
  data: any;
  whyItHelps?: string;
  personaView?: any;
  grounding?: {
    syllabusTopics: string[];
    okfTopics?: Array<{ id: string; name: string; subjectId?: string; difficulty?: string; tags?: string[] }>;
    conceptIds: string[];
    sources: Array<{ book: string; pages?: string | number; topics?: string[]; url?: string }>;
  };
}

export interface LearningAidTraceability {
  board: string;
  classLevel: string;
  academicYear: string;
  subjectId: string | null;
  chapterId: string | null;
  chapterName: string | null;
  syllabus: { topics: Array<{ id: string; name: string; difficulty?: string; tags?: string[]; textbookPages?: number[]; chunkIds?: string[] }> };
  textbook: {
    okfVersion: string;
    correlated: { textbook?: string; okfVersion?: string; [key: string]: unknown } | null;
    pages: number[];
    chunks: Array<{ chunkId: string; title: string; type: string; page?: number; book?: string; topicId?: string; topicName?: string }>;
  };
  alignedSources: Array<{ chunkId: string; title: string; type: string; topicId?: string; topicName?: string; page?: number; book?: string }>;
  sourceReferences: Array<{ id: string; title: string; chapter?: string; pages?: string; topics?: string[]; referenceType: string }>;
  webReferences: Array<{ title: string; url: string; type: string; description?: string }>;
}

export interface LearningAidAnswer {
  ok: boolean;
  aidId: string;
  aidLabel: string;
  mode: string;
  answer: string;
  simpleExplanation: string;
  stepByStep: string[];
  keyPoints?: string[];
  followUp?: boolean;
  followUpDepth?: number;
  expandedExplanation?: string;
  followUpStepByStep?: string[];
  example: string;
  whyItMatters: string;
  additionalNotes?: string;
  followUps: string[];
  sources: Array<{ chunkId: string; title: string; type: string; chapter?: string; subject?: string; page?: number; book?: string; anchor?: string; topicId?: string; topicName?: string }>;
  okfTopics: Array<{ id: string; name: string; subjectId?: string; difficulty?: string; tags?: string[] }>;
  focusConcept?: string;
  intent?: string;
  depth?: string;
  marks?: number | null;
  provider?: {
    mode: string;
    model: string;
    error?: string;
    validation?: {
      ok?: boolean;
      checkedClaims: number;
      supportedClaims: number;
      droppedClaims: number;
      invalidCitations?: string[];
      droppedByReason?: Record<string, number>;
    };
  };
  traceability?: LearningAidTraceability;
  matchedTerms?: string[];
  checkpointId?: string;
  evidence?: Array<{ chunkId?: string; title?: string; type?: string; chapter?: string; page?: number | null; book?: string; text: string }>;
  agentTrace?: { observe: string[]; think: string[]; act: string[] };
  alignment?: {
    topics: Array<{ id: string; name: string; concepts: string[]; textbookPages: number[]; chunkIds: string[] }>;
    concepts: Array<{ name: string; topicId: string | null; topicName: string | null }>;
    uncoveredTopics?: string[];
    textbookPages: number[];
    chunksByType: Record<string, number>;
    coverage: {
      syllabusTopics: number;
      okfTopics: number;
      alignedTopics: number;
      topicCoverage?: number;
      concepts: number;
      alignedConcepts: number;
      conceptCoverage?: number;
      textbookChunks: number;
      textbookPages: number;
      retrievalChunks: number;
    };
  };
}
export interface LearningAidsData {
  subjectId: string;
  chapterId: string;
  chapterName: string | null;
  subjectName: string | null;
  hasLesson: boolean;
  stats: any;
  persona?: string;
  personaLabel?: string;
  topic?: { id: string; name: string; all: boolean; auto: boolean; basedOn: string };
  topics?: Array<{ id: string; name: string; type: string; conceptIds?: string[] }>;
  okfTopics?: Array<{ id: string; name: string; subjectId?: string; difficulty?: string; tags?: string[] }>;
  syllabusAlignment?: {
    topics: Array<{ id: string; name: string; concepts: string[]; textbookPages: number[] }>;
    concepts: Array<{ name: string; topicId: string | null; topicName: string | null }>;
    uncoveredTopics?: string[];
    textbookPages: number[];
    coverage: Record<string, number>;
  };
  alignmentGate?: {
    ok: boolean;
    minTopicCoverage: number;
    topicCoverage: number;
    alignedTopics: number;
    okfTopics: number;
    uncoveredTopics: string[];
  };
  aids: LearningAid[];
  aidsWithContent: LearningAid[];
  sharedContext?: any;
  scienceExperiments: any[];
  mcqAnswers: any[];
  bibliographyAndEquations: any;
  socialStudiesData: any;
  // OKF metadata alignment
  source_references: any;
  web_references: any;
  educational_disclaimer: string;
  okf_version: string;
  textbook?: TextbookReference | null;
  board: string;
  class: string;
  academicYear: string;
}
export interface LearningAidsIds {
  aidIds: string[];
  aidLabels: Record<string, string>;
  aidGroups: Record<string, string[]>;
}
export interface LearningAidGroup {
  group: string;
  aids: string[];
}

export interface ItsSource {
  id: string;
  sourceId?: string;
  kind?: string;
  title: string;
  chapterId?: string;
  subjectId?: string;
}
export interface ItsConceptRef {
  id: string;
  name: string;
  skillId?: string;
}
export interface ItsHint {
  level: number;
  maxLevel: number;
  text: string;
  ladder: string[];
  questionId?: string;
  revealAtLevel: number;
}
export interface ItsQuizQuestion {
  id: string;
  type: string;
  question: string;
  options: string[];
  marks: number;
  difficulty: string;
  subjectId?: string;
  chapterId?: string;
  chapterName?: string;
  source?: string;
  conceptId?: string;
}
export interface ItsNextSkill {
  conceptId: string;
  name: string;
  state: string;
  mastery: number;
  reason: string;
  nextRevisionAt?: string | null;
}
export interface ItsAnswer {
  ok: boolean;
  deterministic: boolean;
  engine: string;
  provider: string;
  intent: string;
  question: string;
  followUp: boolean;
  concept: ItsConceptRef | null;
  answer: string;
  explanation?: string;
  sourceId?: string | null;
  sources: ItsSource[];
  confidence: number;
  confidenceLabel?: string;
  state: 'answered' | 'clarification' | 'fallback' | 'out_of_syllabus';
  followUpActions: string[];
  hint?: ItsHint | null;
  quiz?: { question: ItsQuizQuestion; conceptId: string; difficulty?: string } | null;
  revision?: unknown;
  nextSkill?: ItsNextSkill | null;
  clarification?: string | null;
  skill?: unknown;
  userId?: string;
  trace?: Record<string, unknown>;
  retrieval?: { strategy?: string; candidates?: number; topScore?: number; latencyMs?: number };
  generatedAt?: string;
}
export interface ItsSkillNode {
  id: string;
  label: string;
  group?: string;
  state: string;
  mastery: number;
  prerequisites: string[];
  skillId?: string;
}
export interface ItsSkillMap {
  ok: boolean;
  deterministic: boolean;
  title: string;
  nodes: ItsSkillNode[];
  edges: [string, string][];
  average?: number;
  nextSkill?: ItsNextSkill | null;
}
export interface ItsMasteryConcept {
  id: string;
  name: string;
  skillId?: string;
  state: string;
  mastery: number;
  attempts: number;
  correct: number;
  prerequisites: string[];
  prerequisitesMet: boolean;
  nextRevisionAt?: string | null;
}
export interface ItsMasteryMap {
  concepts: ItsMasteryConcept[];
  average: number;
}
export interface ItsRevisionQueue {
  due: ItsMasteryConcept[];
  next: ItsMasteryConcept[];
  counts: { due: number; next: number };
}
export interface ItsRevisionResponse {
  ok: boolean;
  deterministic: boolean;
  queue: ItsRevisionQueue;
  mistakes: Array<{ questionId: string; question?: string; wrongExplanation?: string; conceptId?: string }>;
  mastery: ItsMasteryMap;
  nextSkill: ItsNextSkill | null;
}
export interface ItsFlashcard {
  id: string;
  mode: string;
  front: string;
  back: string;
  concept: string;
  difficulty: string;
  conceptId?: string;
  sourceId?: string;
  mastery?: number;
  state?: string;
  due?: boolean;
}
export interface ItsFlashcardsResponse {
  ok: boolean;
  deterministic: boolean;
  cards: ItsFlashcard[];
  srs: ItsRevisionQueue;
}
export interface ItsWorkedExample {
  id?: string;
  topic?: string;
  problem?: string;
  question?: string;
  solution?: string[];
  board_mode?: string[];
  boardMode?: string[];
  speedMode?: string;
  speed_mode?: string;
  competitiveShortcut?: string;
  competitive_shortcut?: string;
  answer?: string;
  finalAnswer?: string;
  groupTitle?: string;
  conceptId?: string;
}
export interface ItsExamplesResponse {
  ok: boolean;
  deterministic: boolean;
  conceptId: string | null;
  workedExamples: ItsWorkedExample[];
  exercises: ItsWorkedExample[];
  count: number;
}
export interface ItsQuizResponse {
  ok: boolean;
  deterministic: boolean;
  sessionId: string;
  durationMin: number;
  questions: ItsQuizQuestion[];
  meta: {
    count: number;
    subjectId: string;
    chapterId: string;
    totalMarks: number;
    adaptive: boolean;
    engine: string;
    nextSkill: ItsNextSkill | null;
  };
}
export interface ItsStateResponse {
  ok: boolean;
  deterministic: boolean;
  userId: string;
  mastery: ItsMasteryMap;
  nextSkill: ItsNextSkill | null;
  revision: ItsRevisionQueue;
  mistakes: ItsRevisionResponse['mistakes'];
  updatedAt: string | null;
}

