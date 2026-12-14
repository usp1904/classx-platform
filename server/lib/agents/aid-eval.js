// Per-skill evaluation for the 32 learning-aid agent skills. Each check maps a
// skill's declared purpose/output schema (agents/registry.js) to a concrete
// grounding invariant: the skill must emit meaningful, chapter-derived content,
// never empty placeholder fields. Used by the grounding test and the harness
// script so evaluation is one source of truth.

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const len = (v) => str(v).length;
const nonEmpty = (v) => (Array.isArray(v) ? v.length > 0 : v != null && String(v).trim().length > 0);
const each = (arr, fn) => Array.isArray(arr) && arr.length > 0 && arr.every(fn);
const branches = (d) => (Array.isArray(d?.branches) ? d.branches : []);

export const AID_CHECKS = {
  tldr: (d) => len(d?.summary) >= 20 && nonEmpty(d?.points) && len(d?.takeaway) >= 10,
  keyideas: (d) => each(d, (i) => nonEmpty(i.title) && len(i.explanation) >= 20 && len(i.realLife) >= 20),
  bigpicture: (d) => len(d?.problem) >= 15 && nonEmpty(d?.interactions)
    && len(d?.hook) >= 20 && d.hook.split(/\s+/).filter(Boolean).length <= 34
    && len(d?.summary) >= 40
    && each(d?.conceptArc, (c) => nonEmpty(c.concept))
    && Array.isArray(d?.prerequisites),
  chapteroverview: (d) => len(d?.summary) >= 15 && each(d?.sections, (s) => nonEmpty(s.title) && nonEmpty(s.objective)),
  whyitmatters: (d) => each(d, (i) => len(i.reason) >= 20),
  cheatsheet: (d) => each(d, (i) => nonEmpty(i.name) && len(i.statement) >= 10),
  recap: (d) => nonEmpty(d?.learned) && nonEmpty(d?.remember),
  examnotes: (d) => each(d, (i) => len(i.content) >= 10)
    && d.filter((i) => /^Exam Question/.test(i.type || '')).every((i) => i.marks >= 1 && nonEmpty(i.steps) && len(i.answer) >= 1),
  mindmap: (d) => /^mindmap/.test(str(d?.mermaid))
    && each(branches(d), (b) => nonEmpty(b.name || b.concept) && nonEmpty(b.subtopics || b.sub_nodes)),
  conceptmap: (d) => nonEmpty(d?.nodes)
    && each(d?.relations, (r) => nonEmpty(r.from) && nonEmpty(r.to) && nonEmpty(r.label)),
  flowchart: (d) => /^flowchart/.test(str(d?.mermaid)) && nonEmpty(d?.steps),
  diagram: (d) => nonEmpty(d?.title) && nonEmpty(d?.type),
  visualsummary: (d) => nonEmpty(d?.blocks) && d?.count >= 1,
  formulasheet: (d) => each(d, (i) => nonEmpty(i.name) && len(i.statement) >= 10),
  solveliketeacher: (d) => each(d, (i) => nonEmpty(i.question)
    && each(i.steps, (s) => str(typeof s === 'string' ? s : s?.text).length > 3) && nonEmpty(i.finalAnswer)),
  shortcutmethods: (d) => each(d, (i) => nonEmpty(i.name) && len(i.method) >= 10),
  mistakeguide: (d) => each(d, (i) => len(i.misconception) >= 10 && len(i.correction) >= 5),
  problempatterns: (d) => each(d, (i) => nonEmpty(i.patternType) && nonEmpty(i.solveSteps)),
  workedexamples: (d) => each(d, (i) => len(i.problem) >= 10 && nonEmpty(i.steps) && nonEmpty(i.answer)),
  causeeffect: (d) => each(d, (i) => nonEmpty(i.cause) && len(i.effect) >= 20),
  processbreakdown: (d) => nonEmpty(d?.input) && nonEmpty(d?.steps) && nonEmpty(d?.output),
  mechanism: (d) => each(d, (i) => nonEmpty(i.concept) && len(i.howItWorks || i.explanation) >= 20),
  scientificstory: (d) => nonEmpty(d?.problem) && nonEmpty(d?.discovery) && nonEmpty(d?.result),
  breakitdown: (d) => each(d, (i) => nonEmpty(i.part) && len(i.detail || i.summary) >= 10),
  learnfromscratch: (d) => nonEmpty(d?.what) && nonEmpty(d?.why) && nonEmpty(d?.how),
  tutormode: (d) => each(d?.prompts, (p) => nonEmpty(p.prompt || p.question || p)),
  storymethodwithmemoryhooks: (d) => each(d, (i) => nonEmpty(i.concept || i.id) && nonEmpty(i.memoryHook || i.hook) && nonEmpty(i.story)),
  conceptconnections: (d) => nonEmpty(d?.internal?.nodes || d?.nodes)
    && (Array.isArray(d?.external) ? d.external.every((x) => nonEmpty(x.subjectId) && nonEmpty(x.chapterId)) : true),
  learningpath: (d) => each(d?.levels, (l) => nonEmpty(l.label || l.name || l.level)) && nonEmpty(d?.steps),
  quizme: (d) => each(d?.questions, (q) => nonEmpty(q.question) && nonEmpty(q.explanation))
    && (d?.questions || []).filter((q) => q.type === 'mcq').every((q) => Array.isArray(q.options) && q.options.length >= 2),
  eli: (d) => each(d?.levels, (l) => each(l.concepts, (c) => len(c.text) > 10
    && /[.!?]$/.test(c.text)
    && !/\b(and|or|but|the|of|to|when|where|which|you|with|from|in|on|is|are|was|were)\.$/i.test(c.text))),
  flashcards: (d) => each(d?.cards, (c) => nonEmpty(c.front) && nonEmpty(c.back)),
};

export const AID_IDS = Object.keys(AID_CHECKS);

export function evaluateAid(id, data) {
  const check = AID_CHECKS[id];
  if (!check) return { id, ok: false, reason: 'no-check' };
  try {
    return { id, ok: Boolean(check(data)) };
  } catch (error) {
    return { id, ok: false, reason: error.message };
  }
}

export function evaluateAids(payload) {
  const results = [];
  for (const id of AID_IDS) {
    const data = payload.aids.find((aid) => aid.id === id)?.data;
    results.push(evaluateAid(id, data));
  }
  return results;
}
