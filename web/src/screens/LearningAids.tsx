import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  BookOpen, Lightbulb, Zap, FileText, Target, Network, Share2, Menu,
  ArrowRight, ChevronDown, ChevronUp, Compass,
  AlertTriangle, CheckCircle2, Search,
} from 'lucide-react';
import { Badge, Button, Card, SectionHeader } from '../components/ui';
import { MermaidBlock } from '../components/learning-aids/MermaidBlock';
import { FlashcardDeck } from '../components/learning-aids/FlashcardDeck';
import { QuizMeRunner } from '../components/learning-aids/QuizMeRunner';
import { EliViewer } from '../components/learning-aids/EliViewer';
import { ItsRealNumbersFlashcards } from '../components/learning-aids/ItsRealNumbers';
import YouTubePlayer from '../components/YouTubePlayer';
import { ChapterSwitcher } from '../components/ChapterSwitcher';
import { RichText } from '../components/RichText';
import { api } from '../api';
import { useApp } from '../lib/store';
import type { LearningAidsData, LearningAidAnswer } from '../types';

const GROUP_LABELS: Record<string, { label: string; icon: any; color: string; desc: string }> = {
  overview: { label: 'Chapter Overview', icon: BookOpen, color: 'text-[#1B4332]', desc: 'High-level architectural picture and core motivation' },
  quickrevise: { label: 'Quick Revision', icon: FileText, color: 'text-[#B45309]', desc: 'Cheat sheets, formulas, and high-yield exam notes' },
  visual: { label: 'Visual & Spatial', icon: Share2, color: 'text-[#1B4332]', desc: 'Mind maps, concept graphs, and visual breakdowns' },
  practice: { label: 'Teacher-Grade Practice', icon: Target, color: 'text-[#D95D39]', desc: 'Step-by-step solved walkthroughs and diagnostics' },
  shortcuts: { label: 'Shortcuts & Traps', icon: Zap, color: 'text-[#B45309]', desc: 'Common pitfalls, examiner traps, and quick calculation tricks' },
  deepdive: { label: 'Deep Conceptual Dive', icon: Lightbulb, color: 'text-[#1B4332]', desc: 'Scientific stories, mechanisms, and first-principles explanations' },
  connect: { label: 'Real-World Connections', icon: Network, color: 'text-[#1B4332]', desc: 'Memory hooks, interdisciplinary bridges, and tutor scaffolds' },
  other: { label: 'Additional Resources', icon: Menu, color: 'text-[#52525B]', desc: 'Supplemental syllabus reference tools' },
};

function aidPreview(data: any): string {
  if (!data) return '';
  if (typeof data === 'string') return data.slice(0, 160);
  if (Array.isArray(data)) {
    const first = data[0];
    if (typeof first === 'string') return first.slice(0, 160);
    if (first && typeof first === 'object') return String(first.title || first.question || first.summary || first.explanation || first.content || '').slice(0, 160);
    return '';
  }
  if (typeof data === 'object') {
    for (const key of ['summary', 'title', 'statement', 'description', 'content', 'explanation']) {
      if (typeof data[key] === 'string' && data[key]) return data[key].slice(0, 160);
    }
  }
  return '';
}

function renderAidData(data: any, aidId: string, subjectId = '', chapterId = ''): React.ReactNode {
  if (!data) return <span className="text-muted">No content available for this aid yet.</span>;

  // ---- Solved Exercise / Teacher Mode ----
  if (aidId === 'solveliketeacher' || aidId === 'workedexamples') {
    const items = Array.isArray(data) ? data : [data];
    return (
      <div className="space-y-4">
        {items.map((ex: any, i: number) => (
          <div key={ex.id || i} className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E4E2DD]">
            <div className="flex justify-between items-start mb-2">
              <span className="text-xs font-semibold text-[#1B4332]">Problem {ex.id || i + 1}</span>
              <Badge tone="neutral" className="text-xs">{ex.difficulty || 'medium'}</Badge>
            </div>
            <div className="text-sm text-[#18181B] font-medium mb-3">{ex.question || ex.problem || ''}</div>
            <div className="text-xs font-semibold text-[#1B4332] mb-1 flex items-center gap-1.5">
              <CheckCircle2 size={13} />
              <span>Step-by-Step Pedagogical Walkthrough:</span>
            </div>
            <ol className="list-none space-y-1.5 text-xs text-[#3F3F46] mb-3 pl-1">
              {(ex.steps || []).map((s: any, j: number) => {
                const stepText = typeof s === 'string' ? s : (s?.text || '');
                const stepWhy = typeof s === 'string' ? '' : (s?.why || '');
                return (
                  <li key={j} className="flex gap-2.5 items-start">
                    <span className="w-5 h-5 rounded-full bg-[#DCFCE7] border border-[#1B4332] text-[#1B4332] text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">{j + 1}</span>
                    <span className="text-xs leading-relaxed text-[#18181B]">
                      {stepText}
                      {stepWhy && <span className="block text-[11px] text-[#71717A] mt-0.5">Why: {stepWhy}</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
            {ex.finalAnswer && (
              <div className="p-3 bg-[#DCFCE7] border border-[#1B4332] rounded-lg mb-2">
                <span className="text-xs font-semibold text-[#1B4332] block mb-0.5">Final Answer / Verdict:</span>
                <p className="text-sm font-semibold text-[#18181B]">{ex.finalAnswer}</p>
              </div>
            )}
            {(ex.shortcut || data.shortcut) && (
              <div className="p-3 bg-[#FEF08A] border border-[#B45309] rounded-lg mb-2">
                <span className="text-xs font-semibold text-[#92400E] block mb-0.5">Competitive Shortcut (IIT/DSC/NEET):</span>
                <p className="text-xs text-[#18181B]">{ex.shortcut || data.shortcut}</p>
              </div>
            )}
            {(ex.memoryHook || data.memoryHook) && (
              <div className="p-3 bg-[#FEF08A] border border-[#E4E2DD] rounded-lg">
                <span className="text-xs font-semibold text-[#92400E] block mb-0.5">Mnemonic Memory Hook:</span>
                <p className="text-xs text-[#18181B]">{ex.memoryHook || data.memoryHook}</p>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  // ---- Science Experiments ----
  if (aidId === 'scienceExperiments' || (data.objective && data.materialsRequired)) {
    const exps = Array.isArray(data) ? data : [data];
    return (
      <div className="space-y-4">
        {exps.map((exp: any, i: number) => {
          if (!exp) return null;
          const steps = (exp.steps || []).map((s: any) => (typeof s === 'string' ? { action: s, watch: '' } : s));
          const table = exp.observationTable;
          const teacher = exp.teacherSolution;
          const materials = exp.materialsRequired || exp.materials || [];
          return (
            <div key={exp.id || i} className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E4E2DD] space-y-3">
              <div className="flex flex-wrap justify-between items-start gap-2">
                <span className="text-sm font-semibold text-[#18181B] leading-snug">{exp.title}</span>
                <div className="flex flex-wrap gap-1.5">
                  {exp.branch && <Badge tone="forest" className="text-xs capitalize">{exp.branch}</Badge>}
                  {exp.difficulty && <Badge tone="neutral" className="text-xs capitalize">{exp.difficulty}</Badge>}
                </div>
              </div>

              {exp.objective && (
                <div className="text-xs text-[#3F3F46] leading-relaxed">
                  <span className="font-semibold text-[#1B4332]">Aim: </span>{exp.objective}
                </div>
              )}

              {materials.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-[#1B4332] mb-1.5">Materials Required</div>
                  <div className="flex flex-wrap gap-1.5">
                    {materials.map((m: string, j: number) => (
                      <span key={j} className="text-[11px] px-2 py-1 rounded-lg bg-[#F3F1EC] border border-[#E4E2DD] text-[#3F3F46]">{m}</span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-[#1B4332] mb-1.5">What to Do and What to Watch</div>
                <ol className="list-none space-y-2 pl-1">
                  {steps.map((s: any, j: number) => (
                    <li key={j} className="flex gap-2.5 items-start">
                      <span className="w-5 h-5 rounded-full bg-[#DCFCE7] border border-[#1B4332] text-[#1B4332] text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">{j + 1}</span>
                      <span className="text-xs leading-relaxed text-[#18181B]">
                        {s.action}
                        {s.watch && <span className="block text-[11px] text-[#71717A] mt-0.5">Watch for: {s.watch}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>

              {table && Array.isArray(table.columns) && (
                <div className="overflow-x-auto">
                  <div className="text-xs font-semibold text-[#1B4332] mb-1.5">Observation Table</div>
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr>
                        {table.columns.map((c: string, j: number) => (
                          <th key={j} className="text-left font-semibold text-[#18181B] px-2 py-1.5 border border-[#E4E2DD] bg-[#F3F1EC]">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(table.rows || []).map((row: any[], j: number) => (
                        <tr key={j}>
                          {row.map((cell: any, k: number) => (
                            <td key={k} className="px-2 py-1.5 border border-[#E4E2DD] text-[#3F3F46]">{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {exp.expectedResult && (
                <div className="p-2.5 bg-[#F3F1EC] border border-[#E4E2DD] rounded-lg text-xs text-[#18181B]">
                  <span className="font-semibold text-[#B45309]">Expected Result: </span>{exp.expectedResult}
                </div>
              )}

              {exp.explanationLikeIm10 && (
                <div className="p-2.5 bg-[#FEF08A]/40 border border-[#E4E2DD] rounded-lg text-xs text-[#18181B]">
                  <span className="font-semibold text-[#92400E]">Explain Like I'm 10: </span>{exp.explanationLikeIm10}
                </div>
              )}

              {teacher && (
                <div className="p-3 bg-[#FAF9F6] border border-[#1B4332]/30 rounded-lg space-y-2">
                  <div className="text-xs font-semibold text-[#1B4332]">Teacher's Worked Answer</div>
                  {teacher.whyItWorks && <p className="text-xs text-[#3F3F46] leading-relaxed">{teacher.whyItWorks}</p>}
                  {Array.isArray(teacher.modelAnswer) && teacher.modelAnswer.length > 0 && (
                    <ul className="list-disc pl-5 space-y-1 text-xs text-[#18181B]">
                      {teacher.modelAnswer.map((line: string, j: number) => <li key={j} className="leading-relaxed">{line}</li>)}
                    </ul>
                  )}
                  {Array.isArray(teacher.markingScheme) && teacher.markingScheme.length > 0 && (
                    <div className="text-[11px] text-[#52525B]">
                      <span className="font-semibold text-[#1B4332]">Marking scheme: </span>
                      {teacher.markingScheme.map((m: any, j: number) => `${m.marks} mark${m.marks === 1 ? '' : 's'} — ${m.point}`).join('; ')}
                    </div>
                  )}
                </div>
              )}

              {exp.conclusion && (
                <div className="p-2.5 bg-[#DCFCE7] border border-[#1B4332] rounded-lg text-xs text-[#18181B]">
                  <span className="font-semibold text-[#1B4332]">Conclusion: </span>{exp.conclusion}
                </div>
              )}

              {exp.realLifeConnection && (
                <div className="text-xs text-[#3F3F46] leading-relaxed">
                  <span className="font-semibold text-[#1B4332]">Real life: </span>{exp.realLifeConnection}
                </div>
              )}

              {exp.safetyNote && (
                <div className="p-2.5 bg-[#FEF08A]/40 border border-[#B45309]/40 rounded-lg text-xs text-[#18181B] flex gap-2">
                  <AlertTriangle size={14} className="text-[#B45309] shrink-0 mt-0.5" />
                  <span><span className="font-semibold text-[#92400E]">Safety: </span>{exp.safetyNote}</span>
                </div>
              )}

              {exp.video?.videoId && (
                <div className="pt-1">
                  <div className="text-xs font-semibold text-[#1B4332] mb-1.5">Watch the Concept</div>
                  <YouTubePlayer
                    videoId={exp.video.videoId}
                    title={exp.video.title || exp.title}
                    start={exp.video.clip?.startSec}
                  />
                  <p className="text-[11px] text-[#71717A] mt-1.5">
                    Plays in your browser through the privacy-enhanced youtube-nocookie player; no app is needed.
                    Short verified recap chosen to save time.
                    {exp.video.channel ? ` Source: ${exp.video.channel}.` : ''}
                    {exp.video.match === 'concept-match' ? ' Matched to this practical.' : ' Chapter walkthrough.'}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // ---- MCQ Answers ----
  if (aidId === 'mcqAnswers' || (data.correctIndex !== undefined || data.options)) {
    const items = Array.isArray(data) ? data : [data];
    return (
      <div className="space-y-2.5">
        {items.map((q: any, i: number) => (
          <div key={q.id || i} className="p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E4E2DD]">
            <div className="flex justify-between items-start mb-1.5">
              <span className="text-xs font-bold text-[#1B4332]">Question {q.id || i + 1}</span>
              <Badge tone="neutral" className="text-xs">{q.difficulty || 'medium'}</Badge>
            </div>
            <p className="text-xs font-medium text-[#18181B] mb-2 leading-relaxed">{q.question}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {(q.options || []).map((opt: string, idx: number) => (
                <div key={idx} className={`px-2.5 py-1.5 rounded-lg text-xs border ${idx === q.correctIndex ? 'bg-[#DCFCE7] border-[#1B4332] text-[#18181B] font-semibold' : 'bg-[#F3F1EC] border-[#E4E2DD] text-[#3F3F46]'}`}>
                  <span className="font-mono mr-1.5">{String.fromCharCode(65 + idx)}.</span>
                  {idx === q.correctIndex && '✓ '}
                  {opt}
                </div>
              ))}
            </div>
            {q.explanation && (
              <div className="mt-2 p-2.5 rounded-lg bg-[#F3F1EC] border border-[#E4E2DD] text-xs text-[#3F3F46] leading-relaxed">
                <span className="font-semibold text-[#1B4332]">Examiner Rationale: </span>{q.explanation}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  // ---- Concept Map Nodes / Connections ----
  if (aidId === 'conceptmap' || aidId === 'conceptconnections') {
    const nodes = data?.nodes || data?.internal?.nodes || [];
    const edges = data?.edges || data?.internal?.edges || [];
    const relations = data?.relations || data?.internal?.relations || [];
    const external = data?.external || [];
    return (
      <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E4E2DD]">
        {typeof data?.mermaid === 'string' && data.mermaid && <MermaidBlock source={data.mermaid} />}
        <div className="text-xs font-semibold text-[#1B4332] mb-3 mt-3 flex items-center justify-between">
          <span>Conceptual Nodes & Logical Bridges</span>
          <Badge tone="forest" className="text-[10px]">{nodes.length} Concepts</Badge>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {nodes.map((node: any, idx: number) => (
            <div key={node.id || idx} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F3F1EC] border border-[#E4E2DD] text-xs text-[#18181B] font-medium hover:border-[#1B4332] transition-colors">
              <span className="w-2 h-2 rounded-full bg-[#1B4332]"></span>
              <span>{node.label || node.name || node.title}</span>
            </div>
          ))}
        </div>
        {edges.length > 0 && (
          <div className="mt-3 pt-3 border-t border-[#E4E2DD]">
            <span className="text-[11px] font-semibold text-[#52525B] block mb-2">Relational Links:</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {edges.slice(0, 8).map((edge: any, i: number) => {
                const from = Array.isArray(edge) ? edge[0] : edge.from;
                const to = Array.isArray(edge) ? edge[1] : edge.to;
                const label = (Array.isArray(edge) ? edge[2] : edge.label) || relations[i]?.label || '';
                const fromText = nodes.find((n: any) => n.id === from)?.label || nodes.find((n: any) => n.id === from)?.name || from;
                const toText = nodes.find((n: any) => n.id === to)?.label || nodes.find((n: any) => n.id === to)?.name || to;
                return (
                  <div key={i} className="text-[11px] text-[#18181B] bg-[#F3F1EC] px-2.5 py-1 rounded border border-[#E4E2DD] flex items-center gap-1.5">
                    <span className="text-[#1B4332] font-semibold">{fromText}</span>
                    <span className="text-[#71717A]">{label ? `${label} →` : '→'}</span>
                    <span className="text-[#D95D39] font-semibold">{toText}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {external.length > 0 && (
          <div className="mt-3 pt-3 border-t border-[#E4E2DD]">
            <span className="text-[11px] font-semibold text-[#52525B] block mb-2">Connects across subjects:</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {external.slice(0, 6).map((ext: any, i: number) => (
                <div key={i} className="text-[11px] text-[#18181B] bg-[#F3F1EC] px-2.5 py-1 rounded border border-[#E4E2DD]">
                  <span className="font-semibold text-[#1B4332]">{ext.concept}</span>
                  <span className="text-[#71717A]"> · {ext.subjectName || ext.subjectId} — {ext.chapterName}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---- Visual agents: Mermaid diagrams ----
  if ((aidId === 'mindmap' || aidId === 'flowchart' || aidId === 'processbreakdown' || aidId === 'diagram') && typeof data?.mermaid === 'string' && data.mermaid) {
    return (
      <div className="space-y-3">
        <MermaidBlock source={data.mermaid} />
        {aidId === 'processbreakdown' && (data.input || data.output) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {data.input && <div className="p-2.5 rounded-lg bg-[#F3F1EC] border border-[#E4E2DD]"><span className="font-semibold text-[#1B4332] block mb-1">Input</span>{data.input}</div>}
            {data.output && <div className="p-2.5 rounded-lg bg-[#F3F1EC] border border-[#E4E2DD]"><span className="font-semibold text-[#1B4332] block mb-1">Output</span>{data.output}</div>}
          </div>
        )}
        {data.caption && <p className="text-[11px] text-[#71717A]">{data.caption}</p>}
        {Array.isArray(data.branches) && data.branches.length > 0 && (
          <div className="space-y-1">
            {data.branches.map((branch: any, i: number) => (
              <div key={i} className="p-2.5 rounded-lg bg-[#FAF9F6] border border-[#E4E2DD] text-xs text-[#18181B]">
                <span className="font-semibold">{branch.name || branch.title}</span>
                {(branch.subtopics || branch.children || []).length > 0 && (
                  <span className="text-[#52525B]"> — {(branch.subtopics || branch.children || []).map((s: any) => (typeof s === 'string' ? s : s.name || s.title)).join(', ')}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ---- ELI age-adapted explanations ----
  if (aidId === 'eli' && Array.isArray(data?.levels)) {
    return <EliViewer data={data} />;
  }

  // ---- Flashcards: active recall ----
  if (aidId === 'flashcards') {
    if (subjectId === 'mathematics' && chapterId === 'real-numbers') return <ItsRealNumbersFlashcards />;
    return <FlashcardDeck cards={data?.cards || (Array.isArray(data) ? data : [])} />;
  }

  // ---- QuizMe: MCQ / true-false / fill-blank / scenario ----
  if (aidId === 'quizme' && (Array.isArray(data?.questions) || Array.isArray(data?.scenario))) {
    return <QuizMeRunner data={data} />;
  }

  // ---- Generic structured rendering ----
  if (Array.isArray(data)) {
    return (
      <div className="space-y-2">
        {data.map((item: any, i: number) => (
          <div key={i} className="p-3 rounded-lg bg-[#FAF9F6] border border-[#E4E2DD] text-xs text-[#18181B] leading-relaxed">
            {typeof item === 'string' ? item : item.summary || item.title || item.statement || item.description || item.explanation || item.content || item.detail || item.method || item.reason || JSON.stringify(item)}
          </div>
        ))}
      </div>
    );
  }

  if (typeof data === 'object') {
    const entries = Object.entries(data).filter(([k, v]) => v != null && v !== '' && !['id', 'chapterId', 'subjectId'].includes(k));
    return (
      <div className="space-y-2">
        {entries.map(([key, val]) => {
          const formattedKey = key.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
          return (
            <div key={key} className="p-2.5 rounded-lg bg-[#FAF9F6] border border-[#E4E2DD] text-xs">
              <span className="font-semibold text-[#1B4332] block mb-1">{formattedKey}:</span>
              {Array.isArray(val) ? (
                <ul className="list-disc pl-4 space-y-1 text-[#3F3F46]">
                  {val.map((v: any, j: number) => (
                    <li key={j}>{typeof v === 'string' ? v : v.title || v.name || JSON.stringify(v)}</li>
                  ))}
                </ul>
              ) : typeof val === 'object' ? (
                <pre className="text-[11px] text-[#3F3F46] whitespace-pre-wrap">{JSON.stringify(val, null, 2)}</pre>
              ) : (
                <span className="text-[#18181B] leading-relaxed">{String(val)}</span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return <p className="text-xs text-[#18181B] leading-relaxed">{String(data)}</p>;
}

const PERSONA_OPTIONS = [
  { id: 'student', label: 'Student' },
  { id: 'teacher', label: 'Teacher' },
  { id: 'parent', label: 'Parent' },
];

function humanizeKey(key: string) {
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

function PersonaViewBlock({ view }: { view: any }) {
  if (!view || typeof view !== 'object') return null;
  const entries = Object.entries(view).filter(([key]) => key !== 'persona');
  return (
    <div className="space-y-1">
      {entries.map(([key, value]) => {
        if (value == null || value === '') return null;
        const text = Array.isArray(value) ? value.filter(Boolean).join(' · ') : String(value);
        if (!text) return null;
        return <p key={key}><strong>{humanizeKey(key)}:</strong> {text}</p>;
      })}
    </div>
  );
}

function AidAskBox({
  aidId,
  aidLabel,
  subjectId,
  chapterId,
  persona,
}: {
  aidId: string;
  aidLabel: string;
  subjectId: string;
  chapterId: string;
  persona: string;
}) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Array<{ role: string; content: string }>>([]);
  const [asking, setAsking] = useState(false);
  const [stages, setStages] = useState<Array<{ name: string; status?: string; elapsedMs?: number; detail?: unknown }>>([]);
  const [lastQuestion, setLastQuestion] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const [answer, setAnswer] = useState<{
    text: string;
    simpleExplanation?: string;
    stepByStep?: string[];
    keyPoints?: string[];
    followUp?: boolean;
    followUpDepth?: number;
    expandedExplanation?: string;
    followUpStepByStep?: string[];
    example?: string;
    whyItMatters?: string;
    followUps?: string[];
    sources?: Array<{ title: string; type?: string; chapter?: string; page?: number; book?: string }>;
    okfTopics?: Array<{ id: string; name: string }>;
    evidence?: Array<{ chunkId?: string; title?: string; type?: string; chapter?: string; page?: number | null; book?: string; text: string }>;
    agentTrace?: { observe: string[]; think: string[]; act: string[] };
    traceability?: LearningAidAnswer['traceability'];
    provider?: LearningAidAnswer['provider'];
  } | null>(null);
  const [error, setError] = useState('');

  const runAsk = async (raw: string) => {
    const q = raw.trim();
    if (!q || asking) return;
    const prior = history;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLastQuestion(q);
    setAsking(true);
    setError('');
    setStages([]);
    try {
      const res = await api.learningAidsAskStream(
        { subjectId, chapterId, aidId, question: q, persona, history: prior },
        {
          signal: controller.signal,
          onStage: (stage) => {
            if (controller.signal.aborted) return;
            setStages((prev) => {
              const next = [...prev];
              const index = next.findIndex((entry) => entry.name === stage.name);
              if (index >= 0) next[index] = { ...next[index], ...stage };
              else next.push(stage);
              return next;
            });
          },
        },
      );
      if (controller.signal.aborted) return;
      const text = res.answer || 'No answer returned.';
      setAnswer({
        text,
        simpleExplanation: res.simpleExplanation,
        stepByStep: res.stepByStep,
        keyPoints: res.keyPoints,
        followUp: res.followUp,
        followUpDepth: res.followUpDepth,
        expandedExplanation: res.expandedExplanation,
        followUpStepByStep: res.followUpStepByStep,
        example: res.example,
        whyItMatters: res.whyItMatters,
        followUps: res.followUps,
        sources: res.sources,
        okfTopics: res.okfTopics,
        evidence: res.evidence,
        agentTrace: res.agentTrace,
        traceability: res.traceability,
        provider: res.provider,
      });
      setHistory([...prior, { role: 'user', content: q }, { role: 'assistant', content: text }]);
      setQuestion('');
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
      setError(err instanceof Error ? err.message : 'Unable to ask this skill right now.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setAsking(false);
      }
    }
  };

  const stopAsk = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setAsking(false);
  };

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAsk(question);
  };

  const inputId = 'ask-' + aidLabel.replace(/\s+/g, '-').toLowerCase();

  return (
    <div className="p-3 rounded-xl bg-[#F3F1EC] border border-[#E4E2DD] space-y-2">
      <form onSubmit={ask} className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor={inputId}>
          Ask {aidLabel} about a topic
        </label>
        <input
          id={inputId}
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={'Ask ' + aidLabel + ' about any topic in this chapter.'}
          className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-[#E4E2DD] bg-[#FAF9F6] text-xs text-[#18181B]"
        />
        <Button type="submit" variant="secondary" size="sm" disabled={asking || !question.trim()}>
          {asking ? 'Asking.' : 'Ask this skill'}
        </Button>
        {asking && (
          <Button type="button" variant="secondary" size="sm" onClick={stopAsk}>
            Stop
          </Button>
        )}
      </form>
      {stages.length > 0 && (
        <div className="flex flex-wrap gap-1 text-[11px] text-[#52525B]" aria-live="polite">
          {stages.map((stage) => (
            <span key={stage.name} className="px-2 py-0.5 rounded-full border border-[#E4E2DD] bg-[#FAF9F6]">
              {stage.name.replace(/_/g, ' ')}{typeof stage.elapsedMs === 'number' ? ` ${stage.elapsedMs}ms` : ''}
            </span>
          ))}
        </div>
      )}
      {history.length > 0 && (
        <p className="text-[11px] text-[#52525B]">Follow-ups expand your previous answer and keep the current topic in focus.</p>
      )}
      {error && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#B91C1C]" role="alert">
          <span>{error}</span>
          {lastQuestion && (
            <Button type="button" variant="secondary" size="sm" onClick={() => { void runAsk(lastQuestion); }}>
              Retry
            </Button>
          )}
        </div>
      )}
      {answer && (
        <div className="p-3 rounded-lg bg-[#FAF9F6] border border-[#E4E2DD] space-y-2 text-xs text-[#18181B]">
          <div><RichText text={answer.text} /></div>
          {answer.simpleExplanation && (
            <p><strong>In simple words:</strong> {answer.simpleExplanation}</p>
          )}
          {answer.keyPoints?.length ? (
            <div>
              <strong>Key points:</strong>
              <ul className="list-disc pl-5 space-y-1">
                {answer.keyPoints.map((point, idx) => <li key={idx}>{point}</li>)}
              </ul>
            </div>
          ) : null}
          {answer.stepByStep?.length ? (
            <div>
              <strong>Step by step:</strong>
              <ol className="list-decimal pl-5 space-y-1">
                {answer.stepByStep.map((step, idx) => <li key={idx}>{step}</li>)}
              </ol>
            </div>
          ) : null}
          {answer.expandedExplanation && (
            <p><strong>More detail:</strong> {answer.expandedExplanation}</p>
          )}
          {answer.followUpStepByStep?.length ? (
            <div>
              <strong>Deeper step ladder:</strong>
              <ol className="list-decimal pl-5 space-y-1">
                {answer.followUpStepByStep.map((step, idx) => <li key={idx}>{step}</li>)}
              </ol>
            </div>
          ) : null}
          {answer.example && <p className="text-[#1B4332]"><strong>Example:</strong> {answer.example}</p>}
          {answer.whyItMatters && <p><strong>Why it matters:</strong> {answer.whyItMatters}</p>}
          {answer.okfTopics?.length ? (
            <p className="text-[#52525B]"><strong>Syllabus metadata:</strong> {answer.okfTopics.map((t) => t.name).join(' ? ')}</p>
          ) : null}
          {answer.sources?.length ? (
            <p className="text-[#52525B]">
              <strong>Grounded in:</strong>{' '}
              {answer.sources.map((s) => s.title + (s.page ? ' (p. ' + s.page + ')' : '')).join(' ? ')}
            </p>
          ) : null}
          {answer.traceability && (
            <details className="rounded-lg border border-[#E4E2DD] bg-white p-2">
              <summary className="cursor-pointer text-[11px] font-medium text-[#52525B]">
                Traceability ({answer.traceability.syllabus.topics.length} topics, {answer.traceability.alignedSources.length} sources)
              </summary>
              <div className="mt-2 space-y-1 text-[11px] text-[#52525B]">
                {answer.traceability.syllabus.topics.length > 0 && (
                  <p><strong className="text-[#18181B]">Syllabus:</strong> {answer.traceability.syllabus.topics.map((topic) => topic.name).join('; ')}</p>
                )}
                {answer.traceability.textbook.pages.length > 0 && (
                  <p><strong className="text-[#18181B]">Textbook pages:</strong> {answer.traceability.textbook.pages.join(', ')}</p>
                )}
                {answer.traceability.sourceReferences.length > 0 && (
                  <div>
                    <p className="font-medium text-[#18181B]">Reference books:</p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {answer.traceability.sourceReferences.map((ref) => (
                        <li key={ref.id}>{ref.title}{ref.chapter ? ` - ${ref.chapter}` : ''}{ref.pages ? ` (${ref.pages})` : ''}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {answer.traceability.webReferences.length > 0 && (
                  <div>
                    <p className="font-medium text-[#18181B]">Official links:</p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {answer.traceability.webReferences.map((ref) => (
                        <li key={ref.url}>
                          <a className="underline break-all" href={ref.url} target="_blank" rel="noreferrer">{ref.title}</a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {answer.provider?.validation && (
                  <p>
                    <strong className="text-[#18181B]">Provider grounding:</strong>{' '}
                    {answer.provider.validation.checkedClaims - answer.provider.validation.droppedClaims}/{answer.provider.validation.checkedClaims} claims kept
                  </p>
                )}
              </div>
            </details>
          )}
          {answer.evidence?.length ? (
            <details className="rounded-lg border border-[#E4E2DD] bg-white p-2">
              <summary className="cursor-pointer text-[11px] font-medium text-[#52525B]">
                Evidence ({answer.evidence.length})
              </summary>
              <div className="mt-2 space-y-2">
                {answer.evidence.map((item, idx) => (
                  <div key={item.chunkId || idx} className="space-y-1 border-t border-[#E4E2DD] pt-2 first:border-t-0 first:pt-0">
                    <p className="text-[11px] font-medium text-[#18181B]">
                      {item.title || item.chunkId || 'Source'}{item.page ? ` (p. ${item.page})` : ''}
                    </p>
                    <p className="whitespace-pre-wrap break-words text-[11px] text-[#52525B]">{item.text}</p>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
          {answer.agentTrace && (
            <details className="rounded-lg border border-[#E4E2DD] bg-white p-2">
              <summary className="cursor-pointer text-[11px] font-medium text-[#52525B]">Agent trace</summary>
              <div className="mt-2 space-y-2 text-[11px] text-[#52525B]">
                {(['observe', 'think', 'act'] as const).map((phase) => (
                  answer.agentTrace?.[phase]?.length ? (
                    <div key={phase}>
                      <p className="font-medium capitalize text-[#18181B]">{phase}</p>
                      <ul className="list-disc pl-4 space-y-0.5 break-words">
                        {answer.agentTrace[phase].map((step, idx) => <li key={idx}>{step}</li>)}
                      </ul>
                    </div>
                  ) : null
                ))}
              </div>
            </details>
          )}
          {answer.followUps?.length ? (
            <div className="flex flex-wrap gap-1">
              {answer.followUps.map((followUp) => (
                <button
                  key={followUp}
                  type="button"
                  onClick={() => { setQuestion(followUp); void runAsk(followUp); }}
                  className="px-2 py-1 rounded-md border border-[#E4E2DD] bg-white text-[11px] text-[#18181B]"
                >
                  {followUp}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default function LearningAids() {
  const { subjectId: sId, chapterId: cId } = useParams<{ subjectId?: string; chapterId?: string }>();
  const navigate = useNavigate();
  const { curriculum, progress } = useApp();

  const subjectId = sId || 'mathematics';
  const chapterId = cId || 'real-numbers';

  const [data, setData] = useState<LearningAidsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [expandedAid, setExpandedAid] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [persona, setPersona] = useState('student');
  const [topicFocus, setTopicFocus] = useState('all');

  const loadData = () => {
    setLoading(true);
    setFetchError(false);
    api.learningAids(subjectId, chapterId, {
      userId: progress?.userId,
      persona,
      topic: topicFocus,
      mode: topicFocus === 'weak' ? 'weak' : undefined,
    }).then((payload) => {
      if (payload && payload.aids && payload.aids.length > 0) {
        setData(payload);
        setFetchError(false);
        if (payload.aids.some((a: { id: string }) => a.id === 'tldr')) setExpandedAid('tldr');
      } else {
        setFetchError(true);
      }
      setLoading(false);
    }).catch((err) => {
      console.error('LearningAids load error:', err);
      setFetchError(true);
      setLoading(false);
    });
  };

  useEffect(() => {
    loadData();
  }, [subjectId, chapterId, persona, topicFocus]);

  useEffect(() => {
    setTopicFocus('all');
  }, [subjectId, chapterId]);

  const currentSubject = curriculum?.subjects?.find((s) => s.id === subjectId);
  const currentChapter = currentSubject?.chapters?.find((c) => c.id === chapterId);

  if (loading) return <div className="page-loading"><div className="loader-ring" /><span>Compiling Learning Aids…</span></div>;

  if (fetchError || !data) {
    return (
      <div className="page space-y-6">
        <Card className="empty-state p-10">
          <AlertTriangle size={36} className="text-[#B45309] mb-2" />
          <h2>Learning Aids Temporarily Unavailable</h2>
          <p>We encountered a brief hiccup loading learning aids for <strong>{currentChapter?.name || chapterId}</strong>.</p>
          <div className="flex gap-3 mt-4">
            <Button variant="primary" onClick={loadData}>Retry Loading</Button>
            <Button variant="secondary" onClick={() => navigate('/learning-aids/mathematics/real-numbers')}>
              Explore Real Numbers
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const { aids, aidsWithContent } = data;

  // Filter aids by group and search
  const filteredAids = aids.filter((aid) => {
    const matchesGroup = selectedGroup === 'all' || aid.group === selectedGroup;
    const matchesSearch = !searchFilter ||
      aid.label.toLowerCase().includes(searchFilter.toLowerCase()) ||
      aid.id.toLowerCase().includes(searchFilter.toLowerCase());
    return matchesGroup && matchesSearch;
  });

  return (
    <div className="page space-y-6">
      {/* Header */}
      <div className="page-head">
        <div>
          <div className="eyebrow light flex items-center gap-2">
            <Compass size={14} className="text-[#1B4332]" />
            <span>Class X · CBSE, DSC &amp; UPSC Foundation Companion</span>
          </div>
          <h1>{aids.length} Learning Aids</h1>
          <p>
            Master <strong>{data.chapterName || chapterId}</strong> across {aids.length} cognitive formats — from TL;DR quick cards and examiner cheat sheets to teacher-grade walkthroughs.
          </p>
        </div>
        <div className="flex gap-2">
          <Badge tone="mint" className="text-xs font-bold">{aidsWithContent.length} / {aids.length} Ready</Badge>
          <Badge tone={data.hasLesson ? 'forest' : 'neutral'} className="text-xs">{data.hasLesson ? 'Complete Lesson' : 'Syllabus Map'}</Badge>
        </div>
      </div>

      {/* Chapter Selector & Search Toolbar */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
        <ChapterSwitcher basePath="learning-aids" subjectId={subjectId} chapterId={chapterId} />

        <div className="search-box max-w-xs">
          <Search size={16} />
          <input
            type="text"
            placeholder="Search by aid name or skill…"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
          />
        </div>
      </Card>

      {/* Persona & Topic Focus */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#52525B]">View as</span>
          {PERSONA_OPTIONS.map((option) => (
            <button
              key={option.id}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border ${persona === option.id ? 'bg-[#1B4332] text-[#FAF9F6] border-[#1B4332]' : 'bg-[#F3F1EC] border-[#E4E2DD] text-[#52525B] hover:bg-[#EAE7E0]'}`}
              onClick={() => setPersona(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>

        {data.topics && data.topics.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#52525B]">Focus</span>
            {[{ id: 'all', name: 'Whole chapter' }, { id: 'weak', name: 'My weak topics' }, ...data.topics.filter((t) => t.id !== 'all' && t.id !== 'weak')].map((topic) => (
              <button
                key={topic.id}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border ${topicFocus === topic.id ? 'bg-[#1B4332] text-[#FAF9F6] border-[#1B4332]' : 'bg-[#F3F1EC] border-[#E4E2DD] text-[#52525B] hover:bg-[#EAE7E0]'}`}
                onClick={() => setTopicFocus(topic.id)}
              >
                {topic.name}
              </button>
            ))}
          </div>
        )}

        {data.topic && (
          <p className="text-[11px] text-[#71717A]">
            Showing <strong className="text-[#1B4332]">{data.topic.name}</strong>
            {data.topic.basedOn ? ` · ${data.topic.basedOn}` : ''}
            {data.personaLabel ? ` · ${data.personaLabel} lens` : ''}
          </p>
        )}
      </Card>

      {/* Group Switcher Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border ${selectedGroup === 'all' ? 'bg-[#1B4332] text-[#FAF9F6] border-[#1B4332]' : 'bg-[#F3F1EC] border-[#E4E2DD] text-[#52525B] hover:bg-[#EAE7E0]'}`}
          onClick={() => setSelectedGroup('all')}
        >
          All {aids.length} Aids
        </button>
        {Object.entries(GROUP_LABELS).map(([key, info]) => {
          const count = aids.filter((a) => a.group === key && a.hasContent).length;
          const Icon = info.icon;
          const active = selectedGroup === key;
          return (
            <button
              key={key}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border whitespace-nowrap ${active ? 'bg-[#1B4332] text-[#FAF9F6] border-[#1B4332]' : 'bg-[#F3F1EC] border-[#E4E2DD] text-[#52525B] hover:bg-[#EAE7E0]'}`}
              onClick={() => setSelectedGroup(key)}
            >
              <Icon size={14} className={active ? 'text-[#FAF9F6]' : info.color} />
              <span>{info.label}</span>
              <span className="text-[10px] opacity-70">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Special Sections (if data present) */}
      {data.scienceExperiments && data.scienceExperiments.length > 0 && (
        <Card className="p-5 border-[#E4E2DD] bg-[#F3F1EC]">
          <SectionHeader
            title="Science Experiments & Lab Activities"
            description="Prescribed NCERT practical activities and hands-on demonstrations"
            action={<Badge tone="forest" className="text-xs">Lab Portfolio</Badge>}
          />
          {renderAidData(data.scienceExperiments, 'scienceExperiments')}
        </Card>
      )}

      {data.mcqAnswers && data.mcqAnswers.length > 0 && (
        <Card className="p-5 border-[#E4E2DD] bg-[#F3F1EC]">
          <SectionHeader
            title="Diagnostic MCQ Solutions & Explanations"
            description="Verified exam-oriented questions with step explanations"
            action={<Badge tone="mint" className="text-xs">CBSE Standard</Badge>}
          />
          {renderAidData(data.mcqAnswers, 'mcqAnswers')}
        </Card>
      )}

      {/* 30 Aids Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
        {filteredAids.map((aid) => {
          const isExpanded = expandedAid === aid.id;
          const groupInfo = GROUP_LABELS[aid.group] || { label: aid.group, icon: Menu, color: 'text-[#52525B]' };
          const GroupIcon = groupInfo.icon;

          return (
            <Card
              key={aid.id}
              className={`transition-colors min-w-0 ${isExpanded ? 'border-[#1B4332] md:col-span-2 lg:col-span-3' : ''}`}
            >
              <div
                className="flex items-start justify-between gap-3 cursor-pointer p-4 min-w-0"
                onClick={() => setExpandedAid(isExpanded ? null : aid.id)}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#FAF9F6] border border-[#E4E2DD] flex items-center justify-center shrink-0 mt-0.5">
                    <GroupIcon size={18} className={groupInfo.color} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1 min-w-0">
                      <span className="text-sm font-bold text-[#18181B] break-words">{aid.label}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#FAF9F6] border border-[#E4E2DD] text-[#52525B] uppercase">{aid.id}</span>
                    </div>
                    <span className="text-xs text-[#52525B] block break-words">{groupInfo.label}</span>
                    {!isExpanded && aid.hasContent && aidPreview(aid.data) && (
                      <span className="text-xs text-[#3F3F46] block break-words mt-1 line-clamp-2">{aidPreview(aid.data)}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge tone={aid.hasContent ? 'mint' : 'neutral'} className="text-[10px]">
                    {aid.hasContent ? 'Ready' : 'Pending'}
                  </Badge>
                  <Button variant="ghost" size="sm" className="p-1">
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </Button>
                </div>
              </div>

              {/* Collapsed Preview */}
              {!isExpanded && aid.hasContent && (
                <div className="px-4 pb-4 pt-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full text-xs font-semibold"
                    onClick={() => setExpandedAid(aid.id)}
                  >
                    <span>Inspect {aid.label}</span>
                    <ArrowRight size={13} />
                  </Button>
                </div>
              )}

              {/* Expanded Accordion Body */}
              {isExpanded && (
                <div className="px-4 pb-5 pt-2 border-t border-[#E4E2DD] mt-1 space-y-3">
                  <div className="flex justify-between items-center text-xs text-[#52525B] pt-2">
                    <span className="font-semibold text-[#1B4332]">Detailed Cognitive Aid Content:</span>
                    <span className="text-[11px]">Click title to collapse</span>
                  </div>
                  {(aid.whyItHelps || aid.personaView || aid.grounding) && (
                    <div className="p-3 rounded-xl bg-[#F3F1EC] border border-[#E4E2DD] space-y-2 text-xs text-[#3F3F46]">
                      {aid.whyItHelps && <p className="text-[#1B4332] font-medium">{aid.whyItHelps}</p>}
                      {aid.personaView && <PersonaViewBlock view={aid.personaView} />}
                      {aid.grounding && (
                        <div className="space-y-1 border-t border-[#E4E2DD] pt-2">
                          {aid.grounding.syllabusTopics?.length > 0 && (
                            <p><strong>Syllabus:</strong> {aid.grounding.syllabusTopics.join(' · ')}</p>
                          )}
                          {aid.grounding.sources?.length > 0 && (
                            <p><strong>Sources:</strong> {aid.grounding.sources.map((s) => `${s.book}${s.pages ? ` p.${s.pages}` : ''}`).join(' · ')}</p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="p-4 rounded-xl bg-[#FAF9F6] border border-[#E4E2DD] overflow-hidden">
                    {renderAidData(aid.data, aid.id, subjectId, chapterId)}
                  </div>
                  <AidAskBox
                    aidId={aid.id}
                    aidLabel={aid.label}
                    subjectId={subjectId}
                    chapterId={chapterId}
                    persona={persona}
                  />
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
