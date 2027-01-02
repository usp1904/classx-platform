# ClassX Platform - Acceptance and Engineering Specification

**Document version:** 2.7
**Date:** 2027-01-02
**Status:** As-built + roadmap specification
**Owner:** ClassX Platform maintainers
**Source of truth:** This file for automated checks and acceptance behavior. `AGENTS.md` and `INSTRUCTIONS.md` remain the operating and recovery guides.

This file is the source of truth for automated checks. Every E2E assertion and data gate maps to a spec ID below. Update the spec before changing behavior; never weaken a check to make a failure disappear.

## Document control and usage

- **Preserve IDs.** Existing `SPEC-01` through `SPEC-25` IDs are retained because tests, docs, and engagement-layer specs reference them. New requirements use `SPEC-26` onward.
- **Status labels.** `Implemented`, `Partial`, `Planned`, `Blocked`, `Out of scope`.
- **Evidence rule.** A passing compile is not proof. Acceptance requires tests, logs, metrics, traces, or a reproducible check.
- **Change rule.** For behavior changes: update this spec first, add or update a failing test, implement the fix, run the relevant gates, then update `AGENTS.md` and `INSTRUCTIONS.md` if capability or phase status changed.
- **No weakening.** Do not skip tests, delete assertions, lower thresholds, or hide failures to get green.
- **Honesty rule.** Never describe a syllabus map as a full lesson. Never invent lesson notes, question answers, citations, or coverage.
- **Brand rule.** No commercial edtech platform, coaching institute, or third-party creator names in authored content, prompts, docs, or UI. `tests/originality-guardrail.test.js` enforces this.

## Status legend

| Status | Meaning |
|---|---|
| Implemented | Code and verification exist; acceptance is covered by tests or documented smoke evidence. |
| Partial | Some behavior exists, but a named gap remains. |
| Planned | Designed or requested, not implemented. |
| Blocked | Implementation or verification is blocked by an external or approval dependency. |
| Out of scope | Explicitly excluded from this deployment. |

---

## 1. Executive summary and project charter

### 1.1 Product summary

ClassX Platform is a CBSE Class X (2026-27) study platform for Indian boards, English medium. It combines:

- 4 subjects, 67 chapters, 76 official topics, and 67 fully authored lessons.
- 3,079 questions: 1,655 MCQs (including 60 assertion-reason items) and 1,424 subjective questions.
- A grounded tutor and RAG pipeline with citations, answerability refusal, persona depth floors, and an offline extractive fallback.
- Practice, official-blueprint mock exams with self-marked written answers, a 15-week Mathematics planner, progress, library, search, and revision tools.
- 32 Learning Aids per chapter across 7 groups, including ELI, flashcards, Mermaid visuals, QuizMe, science experiments, and ask/stream checkpoints.
- An interactive engagement layer: video lessons, adaptive practice, gamification, parent dashboard, doubt tutor, and offline/PWA support.
- A single-deployment control plane: roles, quotas, moderation, audit, rate limits, security headers, and optional Redis.

### 1.2 Project charter

| Charter item | Definition |
|---|---|
| Objective | Deliver an honest, grounded, board-focused Class X study platform that works offline by default and degrades honestly without paid AI or infrastructure. |
| Sponsor / product owner | Repository owner. Approves scope, security changes, commits, pushes, and deployment actions. |
| Primary users | CBSE Class X students (2026-27), parents/guardians, and future tutors. |
| Engineering owner | Maintainers and agent sessions working under `AGENTS.md` and `INSTRUCTIONS.md`. |
| Success criteria | All gates in SPEC-15 pass; 4/67/76 curriculum shape; 67/67 authored lessons; 3,079 questions; 32 aids; grounded citations; cross-browser E2E; Docker/Render parity where available. |
| Non-negotiables | No invented content; no fake answers; no commercial brand names; no secrets in tracked files; no weakened checks; no false claims about RAG layers. |
| Constraints | Single-fork deployment; optional Redis; no required external database; provider keys optional; offline fallback mandatory; Render free-tier memory limits; no paid infrastructure required. |
| Authority | Owner approves scope changes, security fixes, dependency changes, commits, pushes, and production deploys. |
| Review cadence | Every behavior change, every phase closure, and every deployment parity check. |

### 1.3 Current shape (as of 2026-12-25)

| Area | Current state |
|---|---|
| Curriculum | 4 subjects, 67 chapters, 19 units, 76 official topics. Mathematics 15, Science 15, Social Science 22, English 15. |
| Lessons | 67 full authored lessons; 0 starter packs; 0 syllabus maps. |
| Questions | 3,079 total: 1,655 MCQ + 1,424 subjective. Subject splits: Mathematics 830 (425/405), Science 855 (480/375), Social Science 1,199 (660/539), English 195 (90/105). |
| Learning Aids | 32 aids across 7 groups, with agent registry, shared context, persona/topic/mode lenses, ask/stream, checkpoints, and validation gate. |
| RAG | Local hybrid BM25 + 512-dim hashed vectors + RRF + graph boost; optional provider embeddings/rerank/planner; Python LangGraph worker with JS fallback; citation subset gate; answerability gate; claim verifier; telemetry; evals. |
| Engagement | Video lessons, adaptive practice, gamification, parent dashboard, doubt tutor, offline/PWA. Some engagement items are partial; see SPEC-16 through SPEC-21. |
| Deployment | Express API + built SPA on `:8787`; Docker multi-stage; compose with nginx; Render Docker config; static GitHub Pages/Cloudflare builds; optional Redis. |
| Verification | Last recorded full gates: `npm test` 557/557, typecheck 0, `npm run check` ok, coverage 0 warnings, build clean, E2E Chrome 56 / Edge 34 / Firefox 34. Python suite documented at 29 tests. |
| Repository | Branch `main`; mirror `Siri_ClassX-Platform`; last recorded HEAD `bb5c3ab763fe`; tree clean before this spec revision. |

---

## 2. Scope

### 2.1 In scope

- CBSE Class X 2026-27 curriculum map for Mathematics, Science, Social Science, and English.
- Authored lessons, notes, formula sheets, worked examples, exercises, misconceptions, visuals, and question banks.
- Grounded tutor, RAG search, citations, answerability refusal, persona modes, and offline fallback.
- Practice sessions, adaptive practice, mock exams, official 2026-27 blueprints, written self-marking, and review.
- Mathematics planner, progress, library, bookmarks, search, command palette, and revision tools.
- 32 Learning Aids per chapter, including ELI, flashcards, Mermaid visuals, QuizMe, science experiments, and ask/stream.
- Video lesson tiles, resume/bookmarks, YouTube embeds, keyless metadata validation, and local catalog search.
- Gamification XP, badges, streaks, and leaderboard surface.
- Parent read-only dashboard surface.
- Offline/PWA service worker caching and static mock fallback.
- Single-deployment control plane: roles, quotas, moderation, audit, rate limits, security headers, and optional Redis.
- Docker, compose/nginx, Render, GitHub Pages, and Cloudflare static build targets.
- Tests, coverage, E2E, sync verification, docs, and traceability.

### 2.2 Out of scope

- Live classes or real-time concurrency infrastructure.
- Paid funnel, checkout, subscriptions, or payment provider integration.
- Native mobile applications; the web PWA is the mobile target.
- Self-hosted video hosting or MP4 delivery.
- SaaS multi-tenancy, KMS, external moderation providers, or multi-instance quota/audit persistence.
- LMS/S3/Drive connectors, webhook/batch ingestion, OCR, layout/table/figure/equation extraction, audio transcripts, and bbox provenance.
- Vector database or object store; the index is in-memory.
- Learned entity/relation extraction graph; the graph is authored concept maps plus one-hop chapter-neighbor boost.
- Query decomposition, tool routing, and provider-backed planner evaluation.
- Multimodal image/table indices.
- Full Recall@K dashboard, external trace backend, A/B testing, and drift detection.
- Commercial brand references or third-party creator names.

### 2.3 Deferred or partial

| Item | Current state | Target |
|---|---|---|
| Video chapter gating | Payload returns `gating.requiredMastery: 80`; enforcement not implemented/verified. | Enforce chapter N+1 unlock from chapter N mastery. |
| Adaptive practice | Implemented 3-level variant: simple/medium/complex with 80%/60% transitions. | Reconcile with PRD wording (simple -> medium on correct streak, incorrect -> simple). |
| Leaderboard | API/UI exist; backend returns seeded peers plus guest. | Real opt-in class-scope weekly leaderboard. |
| Parent dashboard | Route/UI exist; backend `getParentView` returns placeholder zeros. | Read-only real child XP, streak, chapters, mock history. |
| Weekly digest | Placeholder only; no SMTP. | Email or export digest. |
| Offline IndexedDB sync | Service worker cache and offline fallback exist; IndexedDB progress sync not verified/implemented. | IndexedDB progress store with reconnect sync. |
| PWA install prompt | Manifest and service worker exist; install prompt not verified. | Explicit install prompt and QA. |
| RAG connectors/OCR/vector DB | Not implemented. | Production multimodal GraphRAG layers. |
| Multi-tenant/KMS | Not implemented; single-deployment tenant only. | Only if scope changes. |

---

## 3. Stakeholders and responsibilities

| Stakeholder | Interest | RACI |
|---|---|---|
| Repository owner / product owner | Scope, quality, security, deployment | Accountable for scope, security, commits, pushes, deploys. |
| Students | Learn, practice, test, track progress | Consulted; primary user. |
| Parents / guardians | Read-only progress and weekly view | Consulted; read-only user. |
| Future tutors | Doubt answers and class support | Informed; future user. |
| Engineering maintainers / agents | Implementation, tests, docs | Responsible for code, tests, sync, and evidence. |
| QA / E2E track | Cross-browser, responsive, regression | Responsible for E2E and acceptance evidence. |
| Security / control plane | Auth, moderation, quotas, audit, secrets | Responsible for security checks and incident escalation. |
| Operations / deployment | Docker, Render, static targets, parity | Responsible for deployment and parity checks. |

---

## 4. Statement of work

| Work package | Scope | Key deliverables | Acceptance IDs | Status |
|---|---|---|---|---|
| WP1 Curriculum and content | Syllabus map, lessons, notes, questions, supplements, planner, video catalog, knowledge hub | 4 subjects, 67 chapters, 76 topics, 67 lessons, 3,079 questions, 14 supplement packs, 15-week plan | SPEC-02, SPEC-03, SPEC-04, SPEC-14 | Implemented |
| WP2 Data and API | Generated data, Express routes, auth, practice, exams, progress, library, search, video, learning aids | API routes, data access, session/progress stores, static SPA fallback | SPEC-01, SPEC-05 through SPEC-11, SPEC-25 | Implemented; some engagement routes partial |
| WP3 RAG and tutor | Hybrid retrieval, Python LangGraph, JS fallback, citations, answerability, personas, visuals, evals, telemetry | Grounded tutor, RAG analyze, search, citations, fallback, evals, telemetry | SPEC-08, SPEC-26, SPEC-27 | Implemented local subset; production layers partial |
| WP4 Frontend | React SPA, routes, screens, components, theme, responsive shell, command palette, offline status | 18 lazy screens + Tutor screen, 13 components, learning-aid components, CSS modules | SPEC-05, SPEC-10 through SPEC-13, SPEC-16 through SPEC-23 | Implemented; engagement partial items noted |
| WP5 Engagement layer | Video, adaptive practice, gamification, parent dashboard, doubt tutor, offline/PWA | Screens, APIs, service worker, manifest, tests | SPEC-16 through SPEC-21 | Partial for gating, leaderboard, parent, IndexedDB |
| WP6 Security and control plane | Auth, roles, quotas, moderation, audit, rate limits, headers, sanitizer, secrets | `control-plane.js`, `security.js`, `response-guard.js`, env templates | SPEC-25, SPEC-28 | Implemented single-deployment |
| WP7 Deployment and operations | Docker, compose/nginx, Render, static builds, sync verification | Dockerfile, compose, nginx, render.yaml, build-static, sync-verify | SPEC-24, SPEC-30 | Implemented; Render smoke and exact Docker SHA pending |
| WP8 QA and documentation | Unit, integration, E2E, coverage, docs, traceability | Tests, scripts, `COVERAGE.md`, `AGENTS.md`, `INSTRUCTIONS.md`, this spec | SPEC-14, SPEC-15, SPEC-31 | Implemented; keep docs in sync |

---

## 5. SDD lifecycle

### 5.1 Initiation

- Define problem, users, promise, non-negotiables, scope, and out-of-scope.
- Identify source of truth (`SPEC.md`), operating rules (`AGENTS.md`), recovery guide (`INSTRUCTIONS.md`), and engagement PRD/decision log.
- Record assumptions, constraints, risks, and owner approvals.
- Gate: scope and acceptance IDs are written before implementation.

### 5.2 Planning

- Break work into small, testable slices with spec IDs.
- Map each slice to data lineage, API contract, UI route, tests, and gates.
- Identify dependencies: provider keys, Redis, Docker, browsers, Render, Cloudflare, YouTube allowlist.
- Gate: plan names evidence, rollback, and stop conditions.

### 5.3 Execution

- Write a failing test first for bugs and behavior changes.
- Implement the narrowest responsible change.
- Regenerate data with `npm run sync` when `source/**` changes; never hand-edit generated data.
- Build the SPA after frontend changes.
- Gate: targeted tests pass before broad gates.

### 5.4 Monitoring and control

- Run `npm run typecheck`, `npm run check`, `npm run coverage`, `npm test`, `npm run build`, `npm run e2e`, and `npm run verify` as applicable.
- Run `npm run verify:sync` and `npm run verify:sync:docker` before deploy.
- Inspect `/api/health`, `/api/admin/status`, `/api/admin/traces`, `/api/admin/audit`, `/api/eval/persona`, `/api/eval/outcome`, and `ragTelemetry`.
- Gate: no red gate is waived; failures are reproduced and fixed at root cause.

### 5.5 Closure

- Update `SPEC.md` first, then `AGENTS.md` capability rows and `Last verified`, and `INSTRUCTIONS.md` phase status.
- Commit and push only when the owner requests it; keep `main` and `Siri_ClassX-Platform` aligned.
- Run Docker parity and report live Render smoke if deployed.
- Gate: evidence recorded; remaining gaps and blockers listed honestly.

### 5.6 Change control

- Behavior change: spec update -> failing test -> implementation -> gates -> docs -> commit/push if approved.
- Security finding: stop, escalate, rotate exposed secrets, do not commit secrets.
- Ambiguous scope or unexpected red gate: stop and ask; do not guess.
- Never weaken a gate to pass.

---

## 6. End-to-end architecture

### 6.1 Runtime topology

```text
Browser SPA (React 18 + Vite 6)
  -> BrowserRouter routes, ThemeProvider, AppDataProvider
  -> lazy screens + RouteErrorBoundary + service worker + static mock fallback
  -> /api proxy in dev; same-origin API in production

Express API (Node 26, server/index.js, :8787)
  -> security headers, CORS opt-in, JSON 256kb limit, rate limits
  -> session/auth, control plane, audit, quota, moderation
  -> data access (server/data JSON + lessons)
  -> practice/exam in-memory TTL sessions
  -> progress (Redis optional; memory/file fallback)
  -> RAG/tutor/search/learning-aids/video/YouTube/hub
  -> static SPA from server/public + SPA fallback

RAG
  -> JS: rag.js + rag-multimodel.js + rag-planner.js + agentic-rag.js + ai.js
  -> Python: backend/rag LangGraph worker (optional; JS fallback)
  -> response-guard.js + grounding-verifier.js + rag-telemetry.js
  -> checkpoint-store.js (memory + optional Redis write-through)

Deployment
  -> Docker multi-stage image; compose API + nginx; optional Redis
  -> Render Docker service; GitHub Pages/Cloudflare static builds
```

### 6.2 Frontend architecture

- `web/src/App.tsx`: `BrowserRouter`, `ThemeProvider`, `AppDataProvider`, `RouteErrorBoundary`, `Suspense`, lazy screens, redirects, 404.
- 18 lazy screens in `App.tsx` plus `Tutor.tsx` screen file (19 screen files total).
- Components: `ChapterSwitcher`, `CommandPalette`, `ConceptMap`, `ConceptVideoPlayer`, `Layout`, `OfflineStatus`, `PipelineStatus`, `PracticeRunner`, `RichText`, `StudyWorkspace`, `ui`, `VisualBlock`, `YouTubePlayer`.
- Learning-aid components: `EliViewer`, `FlashcardDeck`, `MermaidBlock`, `QuizMeRunner`.
- State: `web/src/lib/store.tsx` for curriculum, progress, plan, bookmarks, toasts; `web/src/lib/theme.tsx` for light-default theme and cross-tab sync.
- API client/types: `web/src/api.ts`, `web/src/types.ts`; static mock: `web/src/services/mockApi.ts`.
- CSS order in `main.tsx`: `katex`, `App`, `styles.css`, `dashboard.css`, `courses-chapter.css`, `tools.css`, `responsive.css`. Do not reorder; mobile media queries depend on it.
- Chunk-load recovery: `RouteErrorBoundary` reloads once on chunk-load errors using `sessionStorage` key `classx_chunk_reload_at`; then shows manual reload fallback.
- Theme: default light; `data-theme` on `<html>`; `storage` listener syncs tabs; `meta[name="theme-color"]` and manifest updated; pre-paint bootstrap in `web/index.html`.

### 6.3 Backend architecture

- `server/index.js`: Express app, middleware, routes, static SPA fallback, error middleware, optional Redis init, background RAG warmup.
- Middleware order: security headers -> CORS -> JSON limit -> JSON content-type guard -> API rate limit -> auth throttle -> session -> compression -> auth routes -> API no-store -> routes -> static/SPA -> API 404 -> error handler.
- Security headers: CSP, COOP, CORP, nosniff, frame, referrer, permissions, `X-Robots-Tag: noindex, nofollow`, HSTS when `COOKIE_SECURE=true`.
- CORS: opt-in via `CORS_ORIGIN`; default same-origin (`false`); `true` reflects; comma list allowed.
- Rate limits: API 180/min/IP (health skipped), tutor 24/min/IP, learning-aids ask 24/min/IP, RAG analyze 30/min/IP, auth 20/min/IP; process-local.
- Auth: bcryptjs; `classx_sid` cookie; `/api/auth/register`, `/login`, `/logout`, `/me`; roles guest/user/admin.
- Control plane: `server/lib/control-plane.js`; identity-scoped quota; moderation; capped audit; admin-only status/audit/traces.
- Data: `server/lib/data.js` loads `curriculum.json`, `questions.json`, `plan.json`, `sources.json`, `supplements.json`, and per-chapter lessons with cache.
- Practice/exam: `server/lib/practice.js`; in-memory TTL sessions (3h); official blueprints; self-marking.
- Progress: `server/lib/progress.js`; Redis optional; memory fallback via `session-store.js`; file fallback `server/data/progress.json` when Redis unavailable.
- Sessions: `express-session` MemoryStore for cookie sessions; auth user records and progress use `session-store.js` memory or Redis; practice/exam sessions are in memory.
- Static: `server/public`; `index.html` no-cache; asset misses 404 JSON; SPA fallback for non-asset paths; API 404 JSON.
- Warmup: background RAG warmup 2s after listen unless `RAG_WARMUP=false`; health stays lazy/fast until built.

### 6.4 Data architecture

- `source/**` is the imported content snapshot and upstream authoring source.
- `npm run sync` regenerates `server/data/curriculum.json`, `questions.json`, `sources.json`, `plan.json`, `supplements.json`, and `server/data/lessons/**`.
- `server/data/okf-textbooks/` is a gitignored textbook OKF bundle; `source/textbooks/manifest.json` is committed.
- `server/data/video-catalog.json` and `server/data/knowledge-hub*.json` support video/hub UI.
- Generated files must not be hand-edited when the fix belongs upstream.
- Data counts and invariants are enforced by `scripts/check.mjs`, `scripts/coverage.mjs`, and tests.

### 6.5 Deployment architecture

- Dockerfile: multi-stage `node:26-alpine`; builder heap 1024; `npm ci`; `VITE_API_BASE_URL=/api`; `npm run build && npm prune --omit=dev`; runner heap 512; `GIT_SHA`/`VERSION` args; OCI labels; rootless runtime.
- `docker-compose.yml`: `classx-api` on `127.0.0.1:8787`; `classx-nginx` on `0.0.0.0:80`; optional internal Redis; `COOKIE_SECURE=false` for local HTTP.
- `render.yaml`: Docker service `classx-platform`, region `singapore`, branch `main`, health `/api/health`, `NODE_ENV=production`, `COOKIE_SECURE=true`, generated `SESSION_SECRET`, `NODE_OPTIONS=--max-old-space-size=512`, `OPENAI_BASE_URL`, `TUTOR_MODEL`, `RAG_EMBEDDING_PROVIDER=local`, `RAG_RERANK_PROVIDER=none`, `YOUTUBE_ORIGIN`, `OPENROUTER_API_KEY` sync false.
- Static builds: `scripts/build-static.mjs` targets `gh-pages`, `cloudflare`, `all`; sets `VITE_STATIC_MOCK=true`; client-side mock dispatch; 404 fallback for deep links.
- Sync contract: Git commit SHA is the join key; `/api/health.commit` prefers `RENDER_GIT_COMMIT`, then `GIT_SHA`, then `dev`.
- `npm run verify:sync` checks tree, Git, contract, secrets; `npm run verify:sync:docker` adds Docker build/run/health commit match.

### 6.6 Observability and security architecture

- `/api/health`: ok, service, version, commit, uptime, curriculum stats, RAG stats, session store, videos, AI provider boolean, persona eval, outcome eval, checkpoint store, RAG telemetry.
- `/api/admin/status`: role, quota, tutor cache, trace window, audit, checkpoint store, session store, uptime.
- `/api/admin/audit`: capped audit entries.
- `/api/admin/traces`: capped RAG trace ring (hashed keys, no raw text).
- `/api/eval/persona`: cached persona metrics with drift floors.
- `/api/eval/outcome`: cached outcome metrics with drift floors.
- Security: input sanitizer, prompt-injection flags, moderation, rate limits, auth throttle, bcrypt, secrets in `.secrets`/env, `.secrets` gitignored and Docker-ignored, no tracked secrets.
- Privacy: guest identity uses hashed IP for quota; admin traces use hashed keys; no raw student text in traces.
- Offline: service worker cache `classx-v4`; static mock; offline API GET structured payload; navigation fallback to cached index.

---

## 7. Tools, skills, repositories, and MCP

### 7.1 Runtime and tooling

| Tool | Use |
|---|---|
| Node 26 / npm | Runtime, scripts, tests, build. `package.json` engines `>=22.18.0`. |
| Express 4 | API server. |
| React 18 + Vite 6 + TypeScript 5 | SPA, lazy routes, build. |
| KaTeX + lucide-react | Math rendering and icons. |
| `playwright-core` 1.64.1 | E2E with installed Chrome/Edge and Playwright Firefox. |
| Python 3.12 + LangGraph | Python RAG worker (`backend/rag`); JS fallback when unavailable. |
| Docker + compose | Local parity and production image. |
| Git + GitHub | Branch sync, deploy triggers, Pages. |
| Render | Docker web service. |
| `graphify` 0.9.49 | Code graph in `graphify-out/`; offline code extraction. |
| `npm audit` | Dependency advisory check. |

### 7.2 Skills

| Skill | Location | Use |
|---|---|---|
| `spec-driven-development` | `C:\Users\Admin\.agents\skills\spec-driven-development` | Spec-first structure and acceptance framing. |
| `graphify` | `C:\Users\Admin\.agents\skills\graphify` | Architecture/code graph queries and artifacts. |
| `webapp-testing` | Project `.agents/skills/webapp-testing`; locked in `skills-lock.json` | Browser testing workflow. |
| Available libraries | `C:\Users\Admin\ECC`, `C:\Users\Admin\.agents\skills`, `C:\Users\Admin\.config\opencode\skills\google-skills\skills`, `C:\Users\Admin\.claude\skills` | Offline authoring, review, verification, and curriculum aids. |

Project `.agents/skills` contains only `webapp-testing`. `skills-lock.json` records source `anthropics/skills`, commit `719bc4d770751e89b8937629f83a2f87bcdef070`, path `skills/webapp-testing/SKILL.md`.

### 7.3 Local repositories

Under `C:\Users\Admin\src`:

- `classx-platform` (this project)
- `elephant-goldfish` (Elephant/Goldfish workflow reference)
- `awesome-spec-driven-development` (SDD reference list)
- `backend`, `frontend`, `rea`, `n8n`, `OpenDots`, `OpenIntelligentUI`
- `ECC`, `obsidian-skills`, `claude-obsidian`, `superpowers`, `deepseek-harness`, `jev-ultrafast`, `Agensh`, `logs`, `.markdown-collab`, `.pytest_cache`

Relevant to this spec: `classx-platform`, `elephant-goldfish`, `awesome-spec-driven-development`, and the local skill libraries.

### 7.4 MCP

- No project `.mcp.json` found.
- `C:\Users\Admin\.config\opencode\opencode.jsonc` configures provider `omniroute` and plugin `./plugins/caveman/plugin.js`; no MCP server block.
- `C:\Users\Admin\.mcp-auth` contains `mcp-remote-0.1.37` and `mcp-remote-v1`; `C:\Users\Admin\.mcpjam` contains `skills`.
- No MCP server was configured or used for this specification. Treat MCP inventory as not configured for this project.

### 7.5 Graph artifacts

`graphify-out/` contains `.graphify_analysis.json`, `.graphify_labels.json`, `.graphify_root`, `graph.html`, `graph.json`, `GRAPH_REPORT.md`, `manifest.json`, dated directories through `2026-12-16`, and `cache/`. Use `GRAPH_REPORT.md` and `graph.json` for architecture orientation; refresh with `graphify update .` when needed.

---

## 8. Feature and acceptance specifications

### SPEC-01 Launch and health

- `npm start` serves the built SPA and API on `http://localhost:8787`.
- `GET /api/health` returns `ok: true`, 4 subjects, 67 chapters, non-zero questions, non-zero RAG chunks, commit SHA, session store, video stats, AI provider boolean, persona eval, outcome eval, checkpoint store, and RAG telemetry.
- SPA deep links such as `/courses/mathematics/real-numbers` return the app shell, not a 404.
- One-click launcher opens the app in the default browser; `-AllBrowsers` opens Chrome, Edge, and Firefox when installed.
- `server/public/index.html` is served with `Cache-Control: no-cache`; missing asset paths return 404 JSON, not HTML.

### SPEC-02 Curriculum completeness

- Exactly 4 subjects and 67 chapters.
- Every chapter belongs to an existing unit and has a non-empty name, summary, order, and stats.
- Chapter ids are unique within a subject; no orphan question or plan references.
- Every one of the 76 official topics is attached to exactly one chapter; no orphan or duplicate topic.
- Every subject exposes coverage counts: total, authored, syllabus-only, partial.
- Current shape: 67 authored, 0 syllabus-only, 0 partial.

### SPEC-03 Honest content depth

- A chapter is labelled Full lesson only when it has authored concepts, at least one worked example or exercise, a practice bank, and revision material.
- Any chapter without an authored pack must be labelled Syllabus map or Starter notes; the UI must not describe it as a full lesson.
- Current shape: 67 full authored lessons, 0 starter packs, 0 syllabus maps.
- Coverage gaps are reported in `COVERAGE.md`, never hidden.
- Full-lesson gate: at least 3 concepts, at least 3 combined worked examples/exercises, at least 5 MCQs, at least 1 misconception, and at least 1 visual/concept map/mind map.

### SPEC-04 Mathematics depth gate

- All 15 Mathematics chapters are authored.
- Each Mathematics lesson contains concepts, at least one theorem or worked example, exercises, MCQs with valid answer indexes, common misconceptions, and a concept map or visualization.
- Model answers agree with their solution steps.
- Known content defect `987/10500` is terminating (`47/500 = 0.094`); keep model answers consistent with steps.

### SPEC-05 Chapter reader

- Opening a chapter shows title, unit, marks, coverage badge, and Learn content.
- The tabs Learn, Theorems, Examples, Practice, Revision, and Visuals render without console errors.
- Math chapters expose at least one theorem, worked example, practice set, revision block, and visual/concept map where the lesson provides them.
- Authored chapters expose their official topic breakdown in the chapter rail.
- Any future syllabus-only chapter shows the official summary/unit topics and a clear "not authored yet" notice.
- No chapter tab may render a raw object (`[object Object]`); object-shaped topics must be unwrapped to names.
- Notes tab is available for all 67 chapters; `available.notes` reflects actual notes/exam questions.

### SPEC-06 Practice

- A student can choose subject, chapter, difficulty, and length, then start a set.
- Every practice question has 2-4 options and a valid correct index.
- Selecting an option marks it; submitting produces score, accuracy, review, explanations, and updates progress.
- Unanswered submissions require confirmation.
- No negative marking.
- Practice sessions are in-memory with 3-hour TTL; restarting the API invalidates active sessions.

### SPEC-07 Mock exams

- A student can generate a blueprint (quick/standard/full) for selected authored chapters.
- Official 2026-27 blueprints are used when no custom counts are passed: Mathematics 38Q, Science 39Q, Social Science 38Q + map, English Reading 20 / Writing+Grammar 20 / Literature 40, all 80 theory marks.
- Generation returns sections, instructions, duration, and marks.
- Blueprint shortfalls are recorded in `blueprintShortfalls`; never invent missing questions.
- The written answer key is hidden until "Reveal & self-mark".
- After reveal, each written question shows model steps/answer and a bounded self-mark input.
- Submit combines auto-scored MCQs with self-marks and returns a review.
- A paper cannot be submitted with an invalid/expired id.

### SPEC-08 Tutor grounding

- Every answer includes the retrieval provider mode and citations.
- Returned `sources` citations are derived from and are a subset of the chunks actually used by the active pipeline (Python or JS): `sources.map(s => s.chunkId) subset of retrieval.usedChunkIds`.
- Answers whose retrieved evidence falls below the answerability threshold (`0.6` coverage) return an explicit insufficient-evidence response with the nearest grounded concept and missing topics; they never emit a thin four-layer answer.
- Persona answers meet minimum depth floors: the validator rejects answers below the role's required word count and worked-step count, with ELI5 using a shorter no-steps floor.
- With no AI key, answers are labelled `grounded-fallback` and contain only retrieved curriculum material.
- Questions outside the retrieved syllabus return an explicit boundary message, not fabricated facts.
- Lexical overlap is a ranking boost, not a hard requirement. A chunk with no lexical overlap is admitted only when its vector similarity reaches `vectorOnlyThreshold` (`0.27`), so hashed-vector collisions do not dominate.
- Synonym and stem-prefix expansion maps paraphrase queries (for example slope/gradient/steepness) to the expected chapter.
- Per-chapter result caps are parameterised (`maxPerChapter`, `maxTextbookPerChapter`; defaults 3/1) so callers can request deeper context.
- Supplement packs from `source/supplements/**` are indexed with `type: supplement` and audience-aware source types (`teacher -> CBSE_SQP`, `dsc/upsc -> NCERT_EXEMPLAR`, `english -> NCERT_TEXTBOOK`). They are authored seed material, not parsed source documents.
- Multimodel retrieval stays local/offline by default (`RAG_EMBEDDING_PROVIDER=local`, `RAG_RERANK_PROVIDER=none`). An OpenAI-compatible embedding provider and a provider reranker are used only when explicitly configured with credentials; failures fall back to local hashed vectors and lexical rerank without throwing.
- When configured, the provider endpoint is actually called and its output differs from `local`; `hyde_passage` is embedded with the retrieval query.
- A per-persona golden set (student/teacher/parent/DSC/UPSC, minimum 10 questions; currently 14) checks expected chapter hits, depth floors, first-layer order, and out-of-syllabus refusals. `GET /api/eval/persona` exposes the metrics and `/api/health` includes the last snapshot.
- Grounded answers return a renderable `visualAid` block when the chapter has one: a lesson visualization, a concept-map fragment, or a worked-step visual. The answer text includes an `Inline Visual` section. Tutor answers never attach longer videos or clips cut from longer videos; the only tutor video is a curated concept short under `SPEC-36`.
- The fallback never presents the student's question as the answer; it gives a grounded skeleton and discloses the limit.
- Citation links open the correct subject/chapter/anchor.
- Out-of-syllabus claims in the UI are prohibited.
- Post-generation claim verifier drops unsupported claims; input moderation blocks prohibited tutor/analyze input while leaving curriculum biology untouched.

### SPEC-09 Planner

- The plan shows 15 Mathematics weeks with phase, target, resource, and time.
- The page title reflects the actual number of weeks.
- Marking a week persists locally and through the progress API.
- Chapter and practice links from a week open the correct destination.
- The plan is Mathematics-only; do not present it as a four-subject timetable.

### SPEC-10 Progress and library

- Progress shows XP, streak (grammatically correct for 1 day), accuracy, completed chapters, mock history, and recent activity.
- Progress shows video resume/bookmark state where available.
- Library exposes formula sheet, shortcuts, and flashcards with subject filters and search.
- Empty states are actionable and do not crash.
- Theme defaults to light; user choice persists; cross-tab sync works; no dark flash on first paint.

### SPEC-11 Search and command palette

- `Ctrl+K` opens the palette; Escape closes it.
- Queries under 2 characters show quick navigation; longer queries show grounded results.
- Selecting a result opens the matching chapter and tab/anchor.
- Header search, mobile search, and palette are the only search entry points.
- `/api/search` caches results for 60 seconds, defaults to 10 results, and returns mapped result fields.

### SPEC-12 Responsive and accessible shell

- 1440x1000 and 390x844 viewports have zero horizontal overflow on all routes.
- Mobile drawer opens, navigates, and closes via scrim, close button, and route change.
- Primary controls have accessible names; inputs are labelled; images have alt text or are decorative.
- No duplicate visible controls (for example, two search icons on desktop).
- Console errors, page errors, and failed same-origin responses are zero.
- CSS import order and breakpoints 1240 / 1080 / 900 / 780 / 560 remain intact.

### SPEC-13 Cross-browser

- The smoke matrix passes in installed Chrome, Edge, and Playwright Firefox:
  home, courses, chapter tabs, practice start, tutor answer, mobile overflow.
- Browser-specific failures are blocking; "works in Chrome" is not enough.
- `npm run e2e` starts its own fresh API on `:8799` and does not touch a running dev server.

### SPEC-14 Data integrity

- `npm run check` passes.
- All JS and Python tests pass.
- Every MCQ answer index is in range.
- Every subjective question has steps and a final answer.
- Every source PDF exists and metadata matches disk.
- Every supplement pack has a unique `id`, valid `audience`/`exam`, an existing `chapterId`, and non-empty `text` (>= 80 chars); `server/data/supplements.json` is deterministic.
- Every planner week points at an existing chapter; the plan has 15 Mathematics weeks.
- `COVERAGE.md` is regenerated from data, never hand-written.
- `npm run sync` is idempotent; generated data is not hand-edited.
- Every RAG chunk has `docId`, `sectionPath`, `chunkIndex`, and SHA-256 `checksum`; no duplicate `(docId, chunkIndex)` pairs.
- Textbook chunks carry `page`, `pdfPage`, and `book` where available.
- Current counts: 4 subjects, 67 chapters, 76 topics, 3,079 questions, 14 supplement packs, 67 lessons, 15 plan weeks.

### SPEC-15 Regression gate

Run before declaring work done:

```powershell
npm run typecheck
npm run check
npm run coverage
npm test
npm run build
npm run e2e
```

`npm run verify` runs typecheck, check, coverage, tests, and e2e; e2e builds first, so standalone build is not repeated. Additional gates:

```powershell
npm run coverage:strict
npm run test:mock
npm run test:e2e-deploy
npm run verify:sync
npm run verify:sync:docker
```

- `npm run e2e` uses port `8799` and stops its own server.
- Do not weaken, skip, or delete checks to pass.
- Report exact pass counts and any blocked gate honestly.

### SPEC-16 Video lessons (Engagement layer)

- Status: **Partial**. Tile, resume, bookmarks, YouTube embed, keyless oEmbed validation, local catalog search, and error fallback exist. Chapter gating is metadata only (`gating.requiredMastery: 80`); enforcement is not implemented/verified. Account-side YouTube allowlist and browser QA remain.
- Authored chapter shows a video tile (embed or placeholder) with resume position.
- Resume position persisted per student/chapter; bookmark timestamp + note supported.
- Chapter gating: chapter N+1 unlocks when chapter N mastery >= threshold (default 80%).
- Video source: YouTube embed initially; no self-hosted MP4 without bandwidth review.
- Keyless oEmbed validates existence/title/author; 401/403/404 blocks as `not-found`; network failure degrades to `validation-unavailable`.
- Player maps errors 150/153/101/100/2 to actionable fallback; never blank frame.
- Education mode is opt-in only with partner base/token; no fake referer or fake Education URL.
- No `YOUTUBE_API_KEY`, scraping, or third-party proxy.

### SPEC-17 Adaptive practice (Engagement layer)

- Status: **Implemented variant; reconcile PRD**. Current 3-level behavior: simple/medium/complex; 80%+ moves up, below 60% moves down, 60-79% stays; server transitions simple->medium at >=0.8, medium->complex at >=0.8, medium->simple at <0.5, complex->medium at <0.5.
- Practice starts at `simple`; correct streak -> `medium`, incorrect -> `simple` (PRD wording; current implementation uses the 3-level variant above).
- Question pool drawn from chapter MCQs/subjective; valid answer indexes.
- Session summary: accuracy, time, weak topics; updates progress.

### SPEC-18 Gamification (Engagement layer)

- Status: **Partial**. XP, badges, streaks, and leaderboard UI/API exist. Leaderboard currently returns seeded peers plus guest, not a real opt-in class-scope weekly leaderboard.
- XP for lesson complete, practice, mock, streak day.
- Badges: first lesson, 7-day streak, perfect mock, 50 questions; additional Scholar badge exists.
- Leaderboard: top XP this week (class scope, opt-in).
- Progress store supports XP, streak, badges, completed chapters, practice, exams, recent, plan checks, bookmarks.

### SPEC-19 Parent dashboard (Engagement layer)

- Status: **Partial / placeholder**. Route and UI exist; backend `getParentView` returns placeholder zeros; weekly digest is a placeholder with no SMTP.
- Read-only: child's XP, streak, completed chapters, mock history.
- Weekly digest email placeholder (no SMTP yet).
- Parent link endpoint returns linked metadata; no real parent auth model yet.

### SPEC-20 Doubt tutor bubble (Engagement layer)

- Status: **Implemented** through the grounded tutor workspace.
- Ask question -> grounded-fallback with chapter citations.
- Disclose fallback mode; no fabricated answers.
- Citation links open correct subject/chapter/anchor.
- Uses the same citation-subset, answerability, moderation, quota, and validation contracts as SPEC-08.

### SPEC-21 Offline / PWA (Engagement layer)

- Status: **Partial**. Service worker cache `classx-v4`, manifest, offline API fallback, and static mock exist and are tested. IndexedDB progress sync and PWA install prompt are not verified/implemented.
- Service worker caches chapter assets, questions, plan.
- IndexedDB stores progress; sync on reconnect.
- PWA install prompt.
- Offline API GET returns structured offline payload; navigations fall back to cached index.
- Static builds set `VITE_STATIC_MOCK=true` and dispatch directly to client-side mock.

### SPEC-22 Explain Like I'm 5 (ELI5) - all subjects

- Tutor supports `eli5` mode alongside `socratic`, `board`, `competitive`.
- ELI5 answers use tiny words, short sentences, real-life examples a 5-year-old knows (toys, food, games, family).
- Works across Mathematics, Science, and Social Science: fractions like sharing chocolate, photosynthesis like a plant kitchen, democracy like choosing a class monitor.
- No jargon without an immediate simple explanation.
- Ends with one check-for-understanding question in child-friendly language.
- Grounded in curriculum citations; no fabricated facts.
- Learning Aids ELI supports levels 5/10/15/18 with sentence caps, jargon replacement/glossing, and concrete examples.

### SPEC-23 Learning Aids - 32 understanding features per chapter

- Status: **Implemented** with 32 aids across 7 groups.
- Every authored chapter exposes 32 learning aids: TLDR, KeyIdeas, BigPicture, ChapterOverview, WhyItMatters, CheatSheet, Recap, ExamNotes, MindMap, ConceptMap, FlowChart, Diagram, VisualSummary, FormulaSheet, SolveLikeATeacher, ShortcutMethods, MistakeGuide, ProblemPatterns, WorkedExamples, CauseEffect, ProcessBreakdown, Mechanism, ScientificStory, BreakItDown, LearnFromScratch, TutorMode, StoryMethodwithMemoryHooks, ConceptConnections, LearningPath, QuizMe, ELI, FlashCards.
- Each aid is an independent agent skill (`server/lib/agents/registry.js`): declared pedagogical goal, reasoning strategy, inputs, output schema, and handoffs. All agents receive the shared foundation context (`server/lib/agents/context.js`): topic, subject, curriculum structure, learning history, and proficiency derived from the progress store (guest defaults when anonymous).
- Each aid must be grounded in authored data or degrade honestly; no invented content. Chapters expose the 32-aid catalog.
- Aids render in the existing unified Learning Aids viewer accessible from the chapter reader (no separate page per aid).
- QuizMe generates practice questions from the chapter's question bank in MCQ, true/false, fill-blank, and scenario modes, with adaptive target difficulty from proficiency.
- ELI adapts explanation complexity across levels 5/10/15/18; FlashCards serve basic, cloze, and reverse active-recall modes.
- MindMap/FlowChart/Diagram/ProcessBreakdown emit deterministic Mermaid sources rendered as SVG visuals; ConceptMap edges carry relation labels (causes/influences/depends-on).
- FormulaSheet extracts theorems, shortcuts, and key formulas.
- ExamNotes and CheatSheet are concise revision summaries.
- SolveLikeATeacher walks through a worked example step by step.
- ShortcutMethods lists speed tricks and competitive shortcuts.
- MistakeGuide lists common misconceptions and corrections.
- TutorMode opens the grounded AI tutor for the chapter.
- LearningPath shows the chapter's position in the subject curriculum.
- Science Experiments are authored chapter-specific investigations: aim, materials, do/watch steps, observation table, expected result, ELI10, teacher answer + marking scheme, conclusion, real-life link, safety note, and a verified catalog video.
- Ask outcomes use `tutor-understanding.js` + `outcome-synthesizer.js` + optional `aid-provider.js`: query intent (`compare|why|how|exam|mistake|example|define|parent-help|teach|follow-up|explain`), requested marks, persona, and focus formula/concept/worked-example/misconception selection drive the answer. Response includes `intent`, `depth`, `marks`, `focusConcept`. Provider success sets `mode: 'provider-expert'` with `provider.mode: 'openai-compatible'`; no-key/failure stays `mode: 'grounded-metadata'` with `provider.mode: 'grounded-fallback'` and a normalized error. Deterministic synthesis remains grounded and never pastes raw source passages into `answer`.
- Ask outcomes keep an observe/think/act fact packet, persona-specific synthesized answers, `evidence` for full source passages, and `agentTrace`. Student/teacher/parent answers must be specific to the asked focus (for example cone CSA `πrl` and TSA `πr(l+r)`, not a neighbouring chapter slogan). Raw source passages stay in `evidence`, never pasted into `answer`.
- TL;DR/Chapter Overview/Learn From Scratch use polished orientation summaries; Chapter Overview keeps raw authored summary in `sourceSummary`.
- Content alignment gate: `assessContentAlignment()` requires `topicCoverage === 1` and zero uncovered topics; `buildLearningAids()` throws on gate failure; `scripts/check.mjs` fails on uncovered topics.
- Persona/topic/mode lenses: `?persona=student|teacher|parent`, `?topic=<syllabus|concept id>`, `?mode=weak`; response carries topic index and persona label; selectors hidden in static mock.
- `/api/learning-aids/ids` returns aid IDs, labels, groups, and agent specs; `/api/learning-aids/group/:group` returns group aids.
- `/api/learning-aids/ask` and `/ask/stream` share rate limit, moderation, quota, history-free hybrid cache, audit, and consistent errors; `/api/learning-aids/checkpoints` and `/checkpoints/:id` expose checkpoint state.
- Validation gate withholds invalid learning-aid answers; `retrieval.usedChunkIds` is present.

### SPEC-24 Deployment and port configuration

- API binds to `PORT` env var, default `8787` (`server/index.js`). Port `10000` is never a network port; it appears only as UID/GID in Agensh compose. Do not configure the app to listen on `10000`.
- Dockerfile runner stage does **not** set `ENV PORT=8787`; HEALTHCHECK resolves `PORT` with fallback `8787`. Do not claim the Dockerfile sets `ENV PORT=8787`.
- `render.yaml` declares branch `main`, Docker runtime, health check `/api/health`, `NODE_ENV=production`, `COOKIE_SECURE=true`, generated `SESSION_SECRET`, `NODE_OPTIONS=--max-old-space-size=512`, `OPENAI_BASE_URL=https://openrouter.ai/api/v1`, `TUTOR_MODEL=openai/gpt-4o-mini`, `RAG_EMBEDDING_PROVIDER=local`, `RAG_RERANK_PROVIDER=none`, `YOUTUBE_ORIGIN=https://classx-platform.onrender.com`, and `OPENROUTER_API_KEY` with `sync: false`.
- `CORS_ORIGIN` is intentionally unset for same-origin SPA; cross-origin is opt-in.
- `OPENROUTER_API_KEY` must be set in the Render dashboard Environment tab. Without it, tutor serves `grounded-fallback` (not a regression).
- `.env` and `.secrets` must never contain tracked real API keys; `.secrets` is gitignored and Docker-ignored. Rotate any exposed key immediately.
- Git repo must have at least one commit on the deploy branch before Render can create the service.
- `/api/health.commit` must match the deployed commit SHA; `resolveCommit()` prefers `RENDER_GIT_COMMIT`, then `GIT_SHA`, then `dev`.
- Local Docker uses `COOKIE_SECURE=false`; Render/VPS over HTTPS uses `true`.

### SPEC-25 Session and authentication

- Users can register with `userId` (3-32 chars) and password (6+ chars); passwords stored bcryptjs-hashed.
- Users can log in; session cookie `classx_sid` is httpOnly, same-site lax when secure, 3-hour max age.
- `GET /api/auth/me` returns authenticated userId or null and role.
- `POST /api/auth/logout` destroys session and clears cookie.
- Guest-first behavior: practice, exam, progress, gamify XP, and video progress accept the shared `guest` id. Logged-in users are pinned to their session id; anonymous callers cannot read another user's progress.
- Admin routes require authentication and admin role: `/api/admin/status`, `/api/admin/audit`, `/api/admin/traces`.
- Express cookie sessions use MemoryStore; restarting the API invalidates active cookie sessions.
- Auth user records and progress use optional Redis via `session-store.js`; without Redis they fall back to in-process memory. Progress also falls back to `server/data/progress.json` when Redis is unavailable.
- Practice/exam sessions are in-memory with 3-hour TTL; restarting the API invalidates them.
- Progress data (XP, streak, badges, completed chapters) is keyed `classx:progress:<userId>` in Redis when available.
- Rate limiting: API 180/min/IP, tutor 24/min/IP, learning-aids ask 24/min/IP, RAG analyze 30/min/IP, auth 20/min/IP; process-local.
- `COOKIE_SECURE` is explicit; `SESSION_SECRET` must be set in production.

### SPEC-26 RAG retrieval, lifecycle, and planner

- Status: **Implemented local subset**.
- `server/lib/rag.js` provides `HybridIndex`: BM25 postings, 512-dim hashed vectors, RRF fusion, title/chapter boosts, graph neighbor boost, parameterized per-chapter caps, lexical boost, vector-only threshold `0.27`, synonym/stem expansion, and chapter filters.
- `deleteDocument` and `upsertDocument` update postings, df, avgdl, tombstones, and active stats in memory.
- Deterministic `graphVersion`, `graphEdges`, and `documents` stats are exposed by `ragStats()` and multimodel stats.
- `server/lib/rag-multimodel.js`: 512 embedding dim, batch 32, embedding timeout 4000ms, rerank timeout 3000ms, provider fallback to local hashed vectors/lexical rerank.
- `server/lib/rag-planner.js`: opt-in OpenAI-compatible planner via `RAG_PLANNER_PROVIDER`; default `none`; timeout 4000ms; strict JSON; deterministic local fallback.
- Query understanding: tokenizer, synonyms, structured `plan { intent, chapters, needsGraph }`, capped one-hop unit expansion, chapter filters.
- `runAgenticRag()` tries Python LangGraph first unless `AGENTIC_RAG_PYTHON=false`; falls back to deterministic JS.
- Python worker: `python -m backend.rag --worker`; `PYTHON_BIN` or `python`; JSON lines protocol.
- Python `backend/rag/graph.py` StateGraph nodes: `query_analyzer`, `retriever`, `retrieval_grader`, `query_rewriter`, `pedagogical_generator`, `video_grounder`. Analyzer invalid -> END; grader PASS -> generator; otherwise rewrite/retry.
- Retrieval changes must keep `tests/tutor.test.js` grounded-citation behavior and add a test for new behavior.
- Pipeline remains dependency-free by default (`RAG_EMBEDDING_PROVIDER=local`, no network).

### SPEC-27 RAG observability, evals, and telemetry

- Status: **Implemented local subset**.
- `server/lib/rag-telemetry.js`: 200-sample window, 100-trace ring, avg/p95 latency, candidates, top score, answer rate, claim drops, engine mix, alignment coverage.
- `/api/health.ragTelemetry` exposes the snapshot.
- `/api/admin/traces` exposes capped traces with hashed keys and no raw text.
- Persona eval: 14-case golden set; Recall@1/@4; drift floors `passRate >= 0.9`, `recallAt4 >= 0.9`; `/api/eval/persona`; `/api/health.personaEval`.
- Outcome eval: 201 cases (67 chapters x 3 personas); drift floors `passRate`, `groundedRate`, `noCopyRate`, `evidenceRate`, `diversityRate` all `0.95`; `/api/eval/outcome`; `/api/health.outcomeEval`.
- Outcome eval source marker: `GOLDEN_RAW_SOURCE_MARKER_7F3C`; raw source must not appear in `answer`.
- Persona depth floors: student 80 words/1 step, teacher 120/2, parent 40/0, aspirant 100/2, ELI5 40/0.
- Claim verifier drops unsupported post-generation claims; response guard withholds invalid responses.
- No external trace backend, A/B dashboard, or full Recall@K dashboard.

### SPEC-28 Control plane, security, and moderation

- Status: **Implemented single-deployment**.
- Roles: `guest < user < admin`; admin via stored role or `ADMIN_USER_IDS`.
- Access matrix: tutor all; `admin:status`, `admin:audit`, `admin:traces` admin only.
- Identity key: `user:<userId>` or `guest:<sha256(ip) first16>`.
- Quota: `TUTOR_QUOTA_PER_DAY` default 500 per 24h; 429 with `Retry-After`.
- Audit: capped `AUDIT_LOG_MAX` default 500; records auth, moderation, quota, admin, tutor, learning-aid ask events.
- Moderation: narrow profanity/obscene block on tutor/analyze/learning-aid ask; curriculum biology remains allowed.
- Sanitizer: strips zero-width/control chars, enforces max length, escapes `<student_question>` delimiters, flags/neutralizes jailbreak patterns.
- Security headers: CSP, COOP, CORP, nosniff, frame, referrer, permissions, noindex, HSTS when secure.
- CORS opt-in; JSON content-type guard; 256kb body limit; auth throttle.
- Secrets: `.secrets` gitignored/Docker-ignored; `.secrets.example`; tracked-secret scan in `verify:sync`.
- Out of scope: SaaS multi-tenancy, KMS, external moderation providers, Redis/edge persistence of quota/audit/rate limits.

### SPEC-29 Learning Aids ask/stream and checkpoints

- Status: **Implemented**.
- `/api/learning-aids/ask` and `/ask/stream` share rate limit, moderation, quota, history-free hybrid cache, audit, and consistent errors.
- Question required; max 2000 chars -> 413; moderation block -> 400; quota -> 429; server error -> 500.
- History-free requests are cacheable; cached answers skip retrieval/synthesis; only validated `ok` responses are stored.
- `retrieval.usedChunkIds` is present; validation gate withholds invalid answers.
- Checkpoint store: memory-first TTL 30 minutes, max 200 runs; optional Redis write-through prefix `classx:checkpoint:`; `/api/learning-aids/checkpoints` and `/checkpoints/:id`.
- `/api/tutor/stream` streams checkpoint stages via SSE; `/api/learning-aids/ask/stream` streams stage+answer+done.
- Ask answers are provider-first when a provider key is configured (`provider-expert`), with an 18s timeout, structured JSON validation, and a two-failure/30s cooldown circuit (`resetAidProviderCircuit`) before deterministic grounded fallback. Provider prompt uses CBSE/Indian pedagogy, persona guidance, verified lesson facts, and `[S1]` evidence passages; it must not invent facts or paste raw evidence labels into `answer`.
- Deterministic fallback covers direct answer, why/reasoning, method ladder, focus-matched worked example, misconception, exam mark structure, teacher lesson flow, and parent home guidance. Source/evidence separation and `retrieval.usedChunkIds` validation remain unchanged.
- `summarizeTutorAlignment()` adds chapter alignment coverage to `/api/tutor` and `/api/rag/analyze`.

### SPEC-30 Deployment sync, static builds, and public access

- Status: **Implemented; live Render smoke and exact Docker SHA pending**.
- `npm run verify:sync` checks clean tree, Git alignment, contract, and tracked secrets.
- `npm run verify:sync:docker` adds Docker build/run and `/api/health.commit` match.
- `main` and `Siri_ClassX-Platform` must stay identical.
- Static targets: `build:gh-pages`/`build:gh` -> `node scripts/build-static.mjs gh-pages`; `build:cloudflare`/`build:cf` -> `node scripts/build-static.mjs cloudflare`; `build:static` -> `node scripts/build-static.mjs all`.
- Static builds set `VITE_STATIC_MOCK=true`; deep links boot via 404 fallback; mock API serves curriculum, lessons, learning aids, video, hub.
- `.github/workflows/deploy.yml` is the only deploy workflow; `docs/DEPLOYMENT.md` documents it.
- GitHub Pages and Render provide public HTTPS access; Cloudflare Pages/custom domain require account-side secrets/DNS.
- `render.yaml` branch must be `main`; `COOKIE_SECURE` explicit; secrets in env/dashboard.

### SPEC-31 Documentation and traceability

- Status: **Implemented; keep in sync**.
- `SPEC.md` is the acceptance source of truth; `AGENTS.md` is the operating/capability guide; `INSTRUCTIONS.md` is the recovery/phase guide.
- `tests/workflows-and-docs.test.mjs` asserts package script aliases and deployment docs/workflow references.
- `tests/agentic-rag-platform.test.js` asserts `INSTRUCTIONS.md` contains the exact string `Checkpoints, stores, streaming, hooks`.
- `tests/originality-guardrail.test.js` scans authored content for banned commercial names.
- `tests/verification.test.mjs` and `tests/e2e-deployment.test.mjs` cover verification and deployment contracts.
- Update `AGENTS.md` capability rows and `Last verified`, and `INSTRUCTIONS.md` phase status, at the end of every pipeline/phase change.
- Do not hand-edit generated data; fix `source/**`, then `npm run sync`.
- Do not claim a RAG layer exists because a target diagram shows it; update the capability row only after code and test exist.

### SPEC-32 Deterministic Intelligent Tutoring System vertical slice

- Status: **Implemented (Real Numbers slice); uncommitted pending explicit approval**.
- First slice is limited to CBSE Class X English-medium **Mathematics -> Real Numbers**. It must not add a new screen, navigation entry, or tab; it refines existing Tutor, Chapter Practice, Revision, Examples, Learning Aids, Progress, and ConceptMap surfaces only.
- No LLM, external AI API, agent service, or invented curriculum facts. Seed content is derived only from existing authored Real Numbers lesson/question data (`server/lib/its/seed.js`), with source references retained; unsupported or out-of-syllabus questions return an honest low-confidence/out-of-syllabus fallback.
- Implemented deterministic engine behavior: query normalization; explain/example/analogy/hint/quiz/why-wrong/next-step/revision intents; BM25/TF-IDF + synonyms + fuzzy retrieval (`server/lib/its/retrieval.js`, `tutor.js`); concept, answer, source IDs, confidence, clarification/fallback states; follow-ups and a hint ladder that does not reveal the answer at level 1. ITS ask responses use a 5-minute memory + optional Redis cache (`classx:itscache:`) invalidated by learner-state updates.
- Implemented learner model (`server/lib/its/mastery.js`): per-user/per-concept attempts, correct answers, hints, repeated misconceptions, transparent mastery score, last practised/next revision dates, states `locked|learning|practising|mastered|needs revision`, prerequisite gating, and next-best-skill reason; persisted through `session-store` (Redis or memory fallback).
- Implemented existing-surface reuse: adaptive quiz in the Practice tab, mistake notebook and SM-2 revision queue in the Revision surface, flashcards/SRS through FlashcardDeck/Learning Aids, worked examples in Examples, and skill map via ConceptMap/Progress (`web/src/components/learning-aids/ItsRealNumbers.tsx`, ITS helpers in existing screens).
- Tutor UI reuse: existing Ask Tutor panel handles ITS-enabled Real Numbers requests through `/api/its/*`; if ITS returns `out_of_syllabus`, `Tutor.tsx` falls back to the general free-form `/api/tutor` path so arbitrary Class X questions still work. ITS itself never calls the provider.
- Free-form tutor upgrades accompanying this slice: `server/lib/question-routing.js` routes arbitrary questions to the best curriculum/lesson chapter (weighted tokens, aliases, phrase bonus, follow-up history, explicit-context preservation) and is wired into `analyzeQuery`/`runAgenticRag`; OKF metadata now correlates syllabus topics with OKF v0.2 textbook manifest entries (`textbook` + `okfVersion` in alignment/learning-aid/tutor responses); textbook ingest mapping for Mathematics chapters 8-14 was corrected and the bundle regenerated.
- Acceptance gates: `tests/its-deterministic.test.js` (seed provenance, intents/confidence, hint ladder, follow-ups/out-of-syllabus/determinism, mastery/SM-2/mistake notebook, adaptive quiz/flashcards/skill map, 50-question golden eval 50/50, service shapes, static UI/API wiring); `tests/tutor-routing-okf.test.js` (routing, follow-ups, OKF textbook correlation, ITS cache hit/invalidation/UI fallback). Full `npm test`, `npm run typecheck`, `npm run check` gate remains.
- Update `INSTRUCTIONS.md` and this spec at every implementation checkpoint with planned, ongoing, completed, expected, unattended, and validation map entries.

### SPEC-33 Grounded tutor framing and explicit-navigation reliability

- Status: **Partial (implemented locally; uncommitted; full verification and Render live check pending)**.
- Question-framing words such as `clear`, `statement`, `proof` and `outline` must not count as missing curriculum evidence. They are excluded from answerability coverage and retrieval scoring without removing real curriculum terms.
- An explicitly supplied subject/chapter route must be preserved by question routing; alias keys must resolve for their authored chapter slugs (including `human-eye-and-colourful-world` and `bpt` for Triangles).
- JS and Python answerability paths must stay aligned on framing-term exclusions.
- Acceptance evidence: `tests/agentic-rag-answerability.test.js` (BPT theorem query), `tests/tutor-routing-okf.test.js` (rainbow/selected-chapter preservation), `tests/test_agentic_rag.py` (`test_b3_framing_words_do_not_block_grounded_answerability`). Latest targeted run: JS 11/11, Python 30/30. Full `npm test`, typecheck, check, build, commit/push and Render smoke remain pending.

### SPEC-34 Subject-wise chapter notes completeness and solved-problem visibility

- Status: **Completed locally (2026-12-28; all 67 packs regenerated, UI/tests/build green, full JS suite 585/585; uncommitted, E2E/Docker/commit/Render pending)**.
- All 67 chapters across Mathematics (15), Science (15), Social Science (22) and English (15) must expose complete chapter notes built from original authored content. Repair order: Mathematics → Science → Social Science → English.
- Every chapter's notes must include:
  - authored concept overview, key points and memory hooks;
  - every worked example and exercise problem represented as specific solved Q&A with question text, step-by-step working, final answer, and marks/difficulty where available;
  - practice sets where the source provides them;
  - teacher-facing explanation/marking guidance and student-facing answer/solution content in the existing Notes tab; no new navigation or page is required.
- Shared Byju's URLs supplied by the owner are reference/quality benchmarks only. Do not copy third-party wording; authored notes must be original and must pass the existing originality guardrail.
- Generated notes and rendered notes must contain no generic filler such as `Read the question statement carefully`, `Write the standard formula`, or `draw a rough diagram`.
- Notes must remain synced from `source/**` through `scripts/sync-content.mjs`; do not hand-edit generated `server/data/**`.
- Implemented root-cause fixes and behavior:
  - `scripts/build-notes-solutions.mjs` deterministically preserves authored concept sections and generates solved `problems` for every worked example/exercise plus `practiceSets` from model papers for all subjects; `scripts/generate-maths-exercise-solutions.mjs` is now a thin wrapper.
  - `scripts/sync-content.mjs` now calls `matchLesson(lessons, chapter.name)` once instead of `lessons.find((l) => matchLesson([l], ...))`; the old per-file shortcut let substring `development` hijack `resources-and-development`, mis-assigning Development content to the Geography chapter.
  - `web/src/types.ts` adds `NoteProblem`/`NotePracticeSet`; `web/src/screens/Chapter.tsx` renders solved problems and practice sets with student/teacher Notes views, board tips and final-answer chips; `web/src/courses-chapter.css` styles them.
- Acceptance evidence: `tests/notes-completeness.test.js` passes (all 67 chapters, every worked/exercise problem matched with nonempty steps/final answer, exercise answers equal source, zero banned filler, section depth/key points/memory hook, UI schema); `tests/notes-schema.test.js` + `tests/sync.test.js` pass 7/7; sync regenerates 4/67/3079; typecheck 0; check ok; build succeeded; final full `npm test` **585/585 pass**. E2E, Docker parity, commit/push and Render smoke pending.

### SPEC-35 Syllabus-scoped explanations with additional foundation notes

- Status: **Implemented; gates and synchronization recorded in `INSTRUCTIONS.md`**.
- Ask Tutor and Learning Aids answers must not be artificially limited to four lines. The core answer must be complete enough to explain the exact question, method, example, misconception and exam framing for the requested persona, marks and depth, while staying strictly within the CBSE Class X syllabus for the named subject and chapter.
- Every Ask Tutor/Learning Aids answer must include an `Additional notes` section with three explicit parts:
  - **Why it is required:** connects the focus to the Class X subject/chapter syllabus and the board answer expectation.
  - **How it helps:** explains the beyond-the-textbook reasoning skill, such as changing a condition/value, predicting the effect and checking why the method works, with a student or teacher use.
  - **Foundation for +1/+2 (intermediate):** explains how the idea supports Classes XI-XII study, and explicitly says this is a foundation link that does not add any extra topic to the Class X exam syllabus.
- Deterministic generation and the optional provider path must both produce `additionalNotes`. The provider prompt must require `additionalNotes` as separate JSON, forbid higher-class methods in the core answer, and adopt provider notes only after grounded validation; missing or unsupported provider notes fall back to the deterministic notes.
- The rendered answer must contain the `Additional notes` heading once, must not duplicate the section, and must not leak intermediate-class content into the core Class X explanation.
- `web/src/types.ts` exposes optional `additionalNotes`; existing answer rendering displays the section through the normal rich-text answer body.
- `server/lib/agents/outcome-eval.js` adds `additionalNotesRate` to the 201-case golden evaluation with a drift floor; every case must retain the section while existing persona headings, grounding, evidence, no-copy and trace checks stay green.
- Quality bar: responses must be original, specific and demonstrably stronger than the owner-cited benchmark set without copying benchmark wording or naming commercial benchmarks in authored content. The representative subject/persona rubric requires at least 250 words, at least three steps, a concrete example, misconception/reasoning sections, the full additional notes, grounded sources/evidence and syllabus traceability.
- Documentation contract: every implementation/update checkpoint must be logged in `INSTRUCTIONS.md`; requirement changes must be reflected in this spec. Local, Docker, Git and Render copies must be kept in sync; nginx changes are limited to those actually required for runtime behavior.
- Acceptance evidence: `tests/learning-aids-grounding-hardening.test.js` (deterministic depth/generality/quality, provider grounding, Additional Notes, scope guard), `tests/outcome-eval.test.js` (201/201 with notes rate), `tests/learning-aids-expert-tutor.test.js`, plus typecheck, check, build, full suite and sync checks recorded in `INSTRUCTIONS.md`.

### SPEC-36 Unlimited tutor detail expansion and 8-20s concept shorts

- Status: **Implemented; gates and synchronization recorded in `INSTRUCTIONS.md`**.
- Ask Tutor (`/api/tutor`, `runAgenticRag`) answers have no artificial word or sentence cap. Explicit mark-weighted questions keep exact `[N Mark]` totals (exam fidelity); open-ended questions and detail-intent questions additionally expand with the matched worked example steps, further grounded lesson sentences and concept purpose, so measured answers reach roughly 400-580 words with specific proof/value-point content instead of a 3-step outline. ELI5 mode stays deliberately simple and is exempt from expansion.
- Expansion must stay grounded and conflict-safe: detail sentences come only from the already-filtered lesson step pool and the overlap-matched worked example; worked-example selection refuses conflicting actions (for example a withdraw example for a launch question).
- Ask Tutor may attach a YouTube concept short only when **all** of these hold: total duration is between 8 and 20 seconds inclusive, the video is a curated catalog entry (`server/lib/youtube-shorts.js`) verified for duration and oEmbed existence, and the entry matches the resolved subject/chapter (relevance ranked by question keywords). Longer videos — including 10-20s clips cut from longer videos — must never be attached to a tutor answer at any cost. Chapters without a qualifying short show no video block; nothing is substituted.
- The web player re-enforces the cap at runtime: with `maxDurationSec={20}` it reads the real duration via the IFrame API `getDuration()` before playback and swaps a longer video out without playing it. (The opt-in education embed mode relies on the server catalog gate, since a plain iframe exposes no duration API.)
- `visualAidVideo` in tutor responses is always `null` under this spec; the legacy `VideoGroundingCatalog`/`ConceptVideoPlayer` remain for their own surfaces/tests but are no longer fed by Ask Tutor.
- Video Lessons and other non-tutor surfaces are unchanged and may still use longer lesson videos.
- Acceptance evidence: `tests/tutor-detail-expansion.test.js` (open/detail expansion, explicit-mark fidelity, ELI5 exemption), `tests/tutor-shorts.test.js` (catalog invariant 8-20s, relevance picks, null-instead-of-longer-video, runtime gate source contract), `tests/answer-benchmark.test.js`, `tests/tutor-mark-weight.test.js`, plus typecheck, check, build, e2e and sync checks recorded in `INSTRUCTIONS.md`.

### SPEC-37 Optional self-hosted Qdrant vector layer

- Status: **Implemented and shipped in `1027425` (targeted tests 5/5, full unit suite 616/616, live `qdrant/qdrant:v1.21.0` smoke, build and e2e green; `verify:sync:docker` PASS at `1027425de8d4`); Render `/api/health` retry returned HTTP 429, live smoke pending; compose-stack `qdrant` service check pending (see `INSTRUCTIONS.md` §7ah)**.
- Optional and zero-dependency: when `QDRANT_URL` is set, `server/lib/qdrant-store.js` mirrors the existing in-memory index's 512-dim hashed vectors to Qdrant over REST (`fetch`), collection `classx_chunks` (overridable via `QDRANT_COLLECTION`), Cosine distance, no new npm package. When unset or unavailable, local BM25 + hashed-vector retrieval remains the default and fallback.
- Chunk identity must be unique across documents: Qdrant point ID hashes `${docId}:${chunkIndex}` (not repeated textbook `chunkId`s), payload carries `docId`/`chunkIndex`/`chunkId`/`chunkKey`; search results resolve by `chunkKey` (or `chunkId` fallback) and preserve the local chunk shape.
- Lifecycle propagation: `deleteDocument`/`upsertDocument` propagate to a ready Qdrant mirror; `syncFromIndex` skips unchanged collections, batches upserts, and recreates when point counts differ. Qdrant search hits merge into hybrid ranking (`0.78/(12+rank)`) and errors degrade silently to local retrieval.
- Observability/ops: `/api/health` exposes `qdrant: qdrantStatus()`; RAG warmup schedules sync when configured; `docker-compose.yml` adds internal-only `qdrant/qdrant:v1.21.0` with persistent `qdrant-data` volume and `QDRANT_URL=http://qdrant:6333`; `.env.production.example` documents optional vars.
- Acceptance evidence: `tests/qdrant-rag.test.js` (config/point-key stability, 512-dim batched sync with unique keys and unchanged skip, filtered search + delete by docId, RAG lifecycle propagation to ready store, MultimodelRag merge + local fallback), `docker compose config --quiet`, `node --check`, `npm run typecheck`; live `qdrant/qdrant:v1.21.0` smoke (full 7,854-chunk sync in 21.6s with defaults, unchanged resync skip 24.6ms, filtered search hits, `qdrant-hybrid` merge, upsert/delete propagation, `/api/health.qdrant` ready and `/api/search/multimodel` `qdrant-hybrid`), `npm run build`, `npm run e2e` (Chrome 56 / Edge 34 / Firefox 34), and `npm run verify:sync:docker` PASS at `1027425de8d4`; Render `/api/health` 429 pending retry (recorded in `INSTRUCTIONS.md` A7ah).

### SPEC-38 Boundary-safe semantic chunk overlap

- Status: **Implemented; gates recorded in `INSTRUCTIONS.md` §7ah**.
- Long textbook pages and oversized RAG items split on sentence boundaries where available; sentences longer than the chunk budget fall back to whole-word boundaries and never split mid-word unless a single token exceeds the chunk budget.
- Adjacent chunks repeat a trailing overlap selected from complete sentences that fit the overlap budget, otherwise complete trailing words only. The repeated context must start a continuation chunk with whole tokens so BM25 keywords and hashed-vector context remain searchable in both adjacent chunks.
- Every emitted chunk stays within the requested maximum size with no dropped words and no tail-overlap loop. Defaults remain `1200` chars / `140` overlap for textbook extraction and `500 * 1024` chars / `100` overlap for RAG item splitting call sites.
- Acceptance evidence: `tests/chunk-overlap.test.js` (sentence-boundary keyword appears as a whole token in both adjacent chunks; unpunctuated long text preserves whole words; all real textbook continuation chunks start on whole-word overlap boundaries), `tests/textbook-rag.test.js`, and the full unit suite.

---

## 9. Complete RAG model

### 9.1 Target architecture vs current code

| Layer | Current code | Status |
|---|---|---|
| 1 Sources and connectors | `source/**` JSON + 4 PDFs; no LMS/S3/Drive adapters | Partial: files only |
| 2 Ingestion | `scripts/sync-content.mjs` text normalization; no OCR, malware scan, vision, audio transcripts | Partial |
| 3 Structure-aware extraction | chapter/type/anchor chunks, OKF metadata, `docId`/`sectionPath`/`chunkIndex`/SHA-256 `checksum`, textbook `page`/`pdfPage`/`book`; no bbox/OCR coordinates | Partial |
| 4 Graph and indexes | BM25 postings, 512-dim hashed vectors, concept co-occurrence graph, deterministic `graphVersion`, in-memory document lifecycle (`deleteDocument`/`upsertDocument`); optional self-hosted Qdrant REST mirror (`qdrant-store.js`, same 512-dim vectors, point key `docId:chunkIndex`, local fallback) when `QDRANT_URL` is set; no object store or learned entity-resolution graph | Partial |
| 5 Query understanding | tokenizer, synonym expansion, structured `plan {intent, chapters, needsGraph}`, capped one-hop unit expansion, chapter filters; opt-in OpenAI-compatible LLM planner with local fallback; no query decomposition/tool routing | Partial |
| 6 Hybrid retrieval | BM25 + vector RRF fusion, title/chapter boosts, graph neighbor boost, parameterized per-chapter caps, lexical boost + vector-only threshold, expanded synonyms; opt-in embeddings + provider/HyDE rerank with local fallback | Partial |
| 7 Grounded generation | OpenAI-compatible provider call + `grounded-fallback` with citation alignment (`sources subset usedChunkIds`), answerability gate, persona depth floor, post-generation claim verifier, input moderation | Partial |
| 8 Experience and delivery | SPA search/tutor/chapter UI; inline `visualAid` block + verified video; no LMS/SSO/roles | Partial |
| Control plane | session auth (bcrypt), RBAC (guest/user/admin), per-identity tutor quota, rate limits, input moderation, capped audit trail with retention, security headers, secrets in env/`.secrets`; single-deployment tenant, no SaaS multi-tenancy/KMS/multi-instance persistence | Partial |
| Observability | `/api/health` (`ragTelemetry` 200-sample window, graph version/edges/documents), persona eval Recall@1/@4 + drift floors, admin trace ring; no external trace backend, A/B dashboards, or full Recall@K dashboard | Partial |

**Alignment verdict:** NOT fully aligned with the production multimodal GraphRAG target. It is a working local GraphRAG subset. Do not claim missing layers exist.

### 9.2 Data sources and lineage

- `source/**`: imported content snapshot; syllabus JSON, authored lessons, notes, plan, PDFs, supplements.
- `source/supplements/{teacher,dsc,upsc,english}.json`: 14 authored seed packs; not parsed source documents.
- `source/textbooks/manifest.json`: committed PDF manifest; `server/data/okf-textbooks/` is gitignored.
- `server/data/**`: generated by `npm run sync`; do not hand-edit.
- `server/data/video-catalog.json`: curated video catalog; 67 entries.
- `server/data/knowledge-hub-a.json` and `knowledge-hub-b.json`: 37 + 30 hubs; shared manifest, disjoint hub data.
- `graphify-out/`: optional code graph artifacts; not part of runtime.

### 9.3 Ingestion and chunk contract

- `scripts/sync-content.mjs` normalizes source content, attaches official topics, validates supplements, and writes generated data.
- `scripts/ingest-textbooks.py` extracts textbook OKF pages offline; `scripts/sync:textbooks` runs it.
- `backend/rag/ingest_okf.py` builds backend RAG index; `npm run sync:backend-rag` runs it.
- Chunk fields include: `chunkId`, `docId`, `sectionPath`, `chunkIndex`, `checksum` (SHA-256), `type`, `anchor`, `subjectId`, `chapterId`, `title`, `text`; textbook chunks add `page`, `pdfPage`, `book`.
- Chunk types include curriculum concepts, notes, formula rows, exam questions, textbook pages, supplements, and lesson visualizations (`visual`).
- `splitIntoChunks()` must break at the tail chunk; do not reintroduce the tail-overlap infinite loop.
- Chunk splitting uses sentence boundaries where available and whole-word boundaries otherwise; overlap repeats complete trailing sentences when they fit, else whole words only, so boundary keywords remain whole tokens in both adjacent chunks (`SPEC-38`).
- Indexing is lazy; `ensureBuilt()` builds on first `search()`/`similar()`; `/api/health` reports `rag.indexed=false` until built.
- Background warmup runs 2s after listen unless `RAG_WARMUP=false`.

### 9.4 Index and graph

- BM25 postings with document frequency and average document length.
- 512-dim hashed vectors; local embedding is deterministic and offline.
- RRF fusion of lexical and vector rankings.
- Boosts: title, chapter, graph neighbor, lexical overlap.
- Caps: `maxPerChapter` default 3; `maxTextbookPerChapter` default 1.
- Vector-only admission threshold: `0.27`.
- Synonym/stem expansion: slope/gradient/steepness and stem-prefixed keys.
- Graph: authored concept maps + one-hop chapter-neighbor boost; deterministic `graphVersion`; `graphEdges` and `documents` stats.
- Lifecycle: `deleteDocument` and `upsertDocument` update postings, df, avgdl, tombstones, and active stats in memory.
- No persisted vector DB, object store, or learned entity-resolution graph.

### 9.5 Query understanding and planning

- Tokenizer and synonym expansion.
- Structured plan: `{ intent, chapters, needsGraph }`.
- Capped one-hop unit expansion when `needsGraph` and expansion yields more than one chapter.
- Chapter filters and subject filters.
- Optional OpenAI-compatible planner: `RAG_PLANNER_PROVIDER=openai`; base URL, key, model, timeout 4000ms; strict JSON; local fallback.
- No query decomposition or tool routing.

### 9.6 Retrieval

- Hybrid BM25 + vector RRF.
- Optional provider embeddings: `RAG_EMBEDDING_PROVIDER=openai`; batch 32; timeout 4000ms; fallback to local hashed vectors.
- Optional provider rerank: `RAG_RERANK_PROVIDER`; timeout 3000ms; fallback to embedding/lexical.
- HyDE passage embedded with query when present.
- Answerability gate: coverage threshold `0.6`; low-evidence queries return explicit insufficient-evidence response with nearest grounded concept and missing topics.
- Citation subset gate: `sources.map(s => s.chunkId)` must be subset of `retrieval.usedChunkIds`.
- Per-chapter caps and vector-only threshold keep unrelated hashed-vector collisions from dominating.

### 9.7 Grounding, generation, and delivery

- Provider call: OpenAI-compatible chat completions; `OPENROUTER_API_KEY` or `OPENAI_API_KEY`/`openAI_API_KEY`; `OPENAI_BASE_URL`; `TUTOR_MODEL`/`OPENAI_MODEL`; `TUTOR_TEMPERATURE` clamped 0.1-0.3.
- Provider streaming: SSE token streaming via `onToken`/`stream: true`; deterministic fallback.
- Python LangGraph: `query_analyzer`, `retriever`, `retrieval_grader`, `query_rewriter`, `pedagogical_generator`, `video_grounder`.
- JS fallback: deterministic `grounded-fallback` / `curriculum-ranker`; never presents the student question as the answer.
- Persona composer: student/teacher/parent/DSC/UPSC/ELI5; depth floors; first-layer order.
- Claim verifier: drops unsupported post-generation claims.
- Response guard: validates citations/layers/blocked coherence; withholds invalid responses as `ok:false`; caches validated answers.
- Visual aid: lesson visualization, concept-map fragment, or worked-step visual; `Inline Visual` section; verified video clip attached.
- Delivery: `/api/tutor`, `/api/tutor/stream`, `/api/rag/analyze`, `/api/search`, `/api/search/multimodel`, `/api/learning-aids/ask`, `/api/learning-aids/ask/stream`.
- Evidence: full source passages stay in `evidence`; `agentTrace` records observe/think/act; raw passages are not pasted into `answer`.

### 9.8 Control plane and observability

- Control plane: roles, quota, moderation, audit, rate limits, security headers, secrets.
- Observability: `/api/health`, `/api/admin/status`, `/api/admin/audit`, `/api/admin/traces`, `/api/eval/persona`, `/api/eval/outcome`, `ragTelemetry`.
- Telemetry: 200-sample window; 100-trace ring; avg/p95 latency, candidates, top score, answer rate, claim drops, engine mix, alignment coverage.
- Evals: persona 14 cases; outcome 201 cases; drift floors; no raw source marker in answer.
- No external trace backend, A/B dashboard, or full Recall@K dashboard.

### 9.9 RAG gaps

| Missing layer | Why missing today |
|---|---|
| Connectors (LMS/S3/Drive, webhook/batch) | Static `source/**` snapshot; no cloud SDKs or tenant credentials in scope. |
| OCR, layout parsing, table/figure/equation extraction, audio transcripts | Lessons are authored JSON; PDFs are catalogued, not parsed. Offline, dependency-free constraint. |
| Page/bbox/checksum provenance | Phase 1/2 text provenance exists; visual `bbox`/OCR layout coordinates missing. |
| Vector DB/object store, entity-resolution graph | In-memory BM25 + hashed vectors + authored concept maps; no persistence or learned graph. |
| Query decomposition, tool routing, planner hardening | Local plan + opt-in planner; no decomposition/tool routing/provider planner eval. |
| Image/table indices | No multimodal assets in index. |
| Multi-tenant/RBAC, KMS, quotas, audit, retention | Single-deployment tenant implemented; SaaS multi-tenancy/KMS/Redis-edge persistence missing by scope decision. |
| Recall@K, traces, A/B, drift | Persona/outcome evals + telemetry exist; no external trace backend, A/B, or full Recall@K dashboard. |

---

## 10. Data inventory

| Data set | Count / shape | Notes |
|---|---|---|
| Subjects | 4 | Mathematics, Science, Social Science, English. |
| Chapters | 67 | 15 / 15 / 22 / 15. |
| Units | 19 | Curriculum structure. |
| Official topics | 76 | Each attached to exactly one chapter. |
| Lessons | 67 | All full authored; 0 starter; 0 syllabus maps. |
| Questions | 3,079 | 1,655 MCQ (incl. 60 assertion-reason) + 1,424 subjective. |
| Supplement packs | 14 | Teacher 3, DSC 3, UPSC 3, English 5. |
| Planner | 15 weeks | Mathematics-only. |
| Source PDFs | 4 | Metadata checked against disk. |
| Video catalog | 67 entries | Curated, safety-filtered; keyless oEmbed validation. |
| Knowledge hub | 67 hubs | 37 in `knowledge-hub-a.json` + 30 in `knowledge-hub-b.json`. |
| Learning Aids | 32 aids / 7 groups | Agent registry is catalog source of truth. |
| Science experiment recipes | 33 | Authored chapter-specific practicals. |
| RAG chunks | Active: 7,854 local (6,073 curriculum incl. notes/formula/examq + 1,767 textbook + 14 supplements); ~5,816 Render | Textbook OKF bundle is gitignored and not redistributed. |
| Tests | 557 JS tests recorded; 29 Python tests documented | Re-run gates for current counts. |
| E2E | Chrome 56 / Edge 34 / Firefox 34 checks recorded | `npm run e2e` uses port 8799. |

---

## 11. API contract

### 11.1 Route groups

| Area | Endpoints | Notes |
|---|---|---|
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | bcryptjs; `classx_sid`; roles. |
| Health/system | `GET /api/health` | ok, commit, curriculum, rag, sessionStore, videos, aiProvider, evals, checkpoints, telemetry. |
| Admin | `GET /api/admin/status`, `GET /api/admin/audit`, `GET /api/admin/traces` | Admin only; 401 guest, 403 non-admin. |
| Evals | `GET /api/eval/persona`, `GET /api/eval/outcome` | Cached metrics; `?refresh=1`. |
| Curriculum | `GET /api/curriculum`, `GET /api/subjects/:subjectId`, `GET /api/chapters/:subjectId/:chapterId` | Chapter returns lesson, graph, related, available. |
| Search/RAG | `GET /api/search`, `GET /api/search/multimodel`, `POST /api/tutor`, `POST /api/tutor/stream`, `POST /api/rag/analyze` | Grounded citations; SSE; moderation/quota/rate limits. |
| Practice/exam | `POST /api/practice/start`, `POST /api/practice/submit`, `POST /api/practice/adaptive`, `POST /api/exam/generate`, `GET /api/exam/:paperId/key`, `POST /api/exam/submit` | In-memory TTL sessions; official blueprints; self-marking. |
| Plan/progress | `GET /api/plan`, `GET /api/progress`, `PUT /api/progress`, `GET /api/sources` | Guest-first; progress store. |
| Gamification | `GET /api/gamify/badges`, `GET /api/gamify/leaderboard`, `POST /api/gamify/xp` | Leaderboard partial. |
| Parent | `GET /api/parent/:childUserId`, `POST /api/parent/link` | Placeholder backend. |
| Video/YouTube/hub | `GET /api/video/:subjectId/:chapterId`, `GET /api/knowledge-hub/:subjectId/:chapterId`, `GET /api/youtube/player-config`, `GET /api/youtube/validate/:videoId`, `GET /api/youtube/search`, `POST /api/video/progress` | Video 404/503; gating metadata; keyless oEmbed. |
| Learning Aids | `GET /api/learning-aids/ids`, `GET /api/learning-aids/group/:group`, `GET /api/learning-aids/:subjectId/:chapterId`, `POST /api/learning-aids/ask`, `POST /api/learning-aids/ask/stream`, `GET /api/learning-aids/checkpoints`, `GET /api/learning-aids/checkpoints/:id` | Static routes registered before `:subjectId/:chapterId`. |
| Graph/library | `GET /api/graph/:subjectId/:chapterId`, `GET /api/library` | Concept graph; formula/shortcut/flashcard library. |
| OKF | `GET /api/okf/stats`, `GET /api/okf/topics` | Metadata stats/topics. |
| Static/SPA | `GET *` non-API | `index.html` no-cache; asset misses 404 JSON; SPA fallback. |

### 11.2 Tutor response contract

`POST /api/tutor` and `POST /api/rag/analyze` return:

- `ok`: boolean.
- `answer`: grounded answer text.
- `sources`: citations; each `chunkId` must be in `retrieval.usedChunkIds`.
- `retrieval`: engine, usedChunkIds, strategy, candidates, latencyMs, diagnostics.
- `provider`: mode and model; `grounded-fallback` when no provider.
- `answerLayers`: coreIntuition, boardAnswer, competitiveBridge, examinersTrap when layered.
- `graderVerdict`: PASS, REWRITE_QUERY, or INSUFFICIENT_EVIDENCE.
- `visualAid`: renderable visual block when available.
- `visualAidVideo`: verified video metadata or null.
- `pipelineStages`: stage list.
- `agentTrace` / `evidence` where applicable.
- `alignment`: chapter alignment coverage summary where applicable.

### 11.3 Error and status contract

- 400: missing/invalid input, moderation block, invalid video id, invalid YouTube query.
- 401: admin route without auth.
- 403: non-admin admin route; disallowed identity.
- 404: missing subject/chapter/checkpoint/API route/asset.
- 409: duplicate user registration.
- 413: question too long.
- 415: non-JSON body on POST/PUT/PATCH.
- 422: practice start cannot satisfy request.
- 429: rate limit, auth throttle, or daily tutor quota; includes `Retry-After` where applicable.
- 500: server error; production hides provider error details.
- 503: no validated educational video for chapter.

---

## 12. Frontend routes

| Route | Screen / behavior |
|---|---|
| `/` | Dashboard. |
| `/courses` | Courses. |
| `/courses/:subjectId/:chapterId` | Chapter reader. |
| `/practice` | Practice. |
| `/mock-tests` | Mock tests. |
| `/mock-exams` | Redirect to `/mock-tests`. |
| `/tutor` | Doubt tutor workspace. |
| `/doubt` | Redirect to `/tutor`. |
| `/planner` | Planner. |
| `/study-plans` | Redirect to `/planner`. |
| `/progress` | Progress. |
| `/library` | Library. |
| `/video` | Redirect to `/video/mathematics/real-numbers`. |
| `/video/:subjectId/:chapterId` | Video lesson / knowledge hub. |
| `/adaptive-practice` | Adaptive practice. |
| `/daily-quizzes` | Redirect to `/adaptive-practice`. |
| `/concept-map` | Redirect to `/concept-map/mathematics/real-numbers`. |
| `/concept-map/:subjectId/:chapterId` | Concept map visualizer. |
| `/okf-metadata` | OKF metadata browser (hidden from nav; direct URL). |
| `/offline-status` | Offline/PWA status. |
| `/rag-search` | RAG search viewer (hidden from nav; direct URL). |
| `/gamification` | Gamification. |
| `/parent` | Parent dashboard. |
| `/analytics` | Redirect to `/parent`. |
| `/learning-aids` | Redirect to `/learning-aids/mathematics/real-numbers`. |
| `/learning-aids/:subjectId/:chapterId` | Learning Aids. |
| `/dashboard` | Redirect to `/`. |
| `*` | NotFound. |

---

## 13. Non-functional requirements

### 13.1 Performance

- Initial JS ~319 kB raw / ~97 kB gzip; lazy screens and lazy knowledge-hub/video data.
- No chunk over 500 kB; current max `mermaid.core` ~481.14 kB.
- RAG index lazy; background warmup 2s after listen; first search may build index once.
- Chapter GET must not build the RAG index; related chapters come from curriculum neighbors.
- Tutor cache: memory 5 minutes/200 entries; optional Redis L2; history-free repeat hits skip retrieval/synthesis.
- Search cache: 60 seconds; max 300 entries.

### 13.2 Security

- No tracked secrets; `.secrets` gitignored and Docker-ignored.
- Security headers and CSP; CORS opt-in; JSON content-type guard; 256kb body limit.
- Auth throttle; API/tutor/learning-aid/RAG rate limits; bcryptjs; httpOnly cookie.
- Prompt sanitizer and moderation; no raw student text in traces.
- Rootless Docker runtime; `npm audit` checked before dependency changes.
- Security findings stop work and escalate.

### 13.3 Accessibility and responsive

- 1440x1000 and 390x844 zero horizontal overflow on all routes.
- Accessible names for primary controls; labelled inputs; alt text or decorative images.
- Mobile drawer scrim/close/route-change behavior.
- No duplicate visible controls.
- Zero console/page/same-origin errors in E2E.

### 13.4 Offline and static

- Service worker cache `classx-v4`; manifest; offline API GET payload; navigation fallback.
- Static builds set `VITE_STATIC_MOCK=true`; client-side mock dispatch; 404 fallback for deep links.
- No API 404 console noise on static targets.

### 13.5 Observability

- `/api/health` includes commit, RAG stats, evals, checkpoints, telemetry.
- Admin status/audit/traces gated by admin role.
- Telemetry window 200 samples; trace ring 100.
- Evals have drift floors; failures surface as `ok:false`.

### 13.6 Maintainability

- Small, one-concern changes; no drive-by refactors.
- Generated data from `source/**`; no hand edits.
- CSS module import order preserved.
- Tests map to spec IDs; no weakened checks.
- Docs updated at phase closure.

---

## 14. Verification and traceability matrix

| Spec | Primary evidence | Notes |
|---|---|---|
| SPEC-01 | `tests/data.test.js`, `tests/verification.test.mjs`, E2E | Health, launch, deep links. |
| SPEC-02 | `tests/coverage.test.js`, `scripts/check.mjs` | 4/67/76 shape. |
| SPEC-03 | `tests/coverage.test.js`, `scripts/coverage.mjs` | Full-lesson gate; 67/0/0. |
| SPEC-04 | `tests/coverage.test.js`, `tests/notes-schema.test.js` | Maths depth; model answers. |
| SPEC-05 | E2E, `tests/defect-fixes.test.js` | Chapter tabs; no `[object Object]`. |
| SPEC-06 | `tests/practice.test.js`, E2E | Practice flow; no negative marking. |
| SPEC-07 | `tests/exam-blueprint.test.js`, `tests/practice.test.js` | Blueprints; self-marking. |
| SPEC-08 | `tests/tutor.test.js`, `tests/agentic-rag-*.test.js`, `tests/test_agentic_rag.py`, `tests/persona-eval.test.mjs`, `tests/retrieval-relax.test.js`, `tests/rag-multimodel-provider.test.js`, `tests/grounding-verifier.test.js`, `tests/answer-benchmark.test.js` | Grounding, citations, answerability, personas, visuals. |
| SPEC-09 | `tests/phase4-planner.test.js`, E2E | 15-week planner. |
| SPEC-10 | E2E, `tests/data.test.js` | Progress/library/theme. |
| SPEC-11 | E2E | Palette/search entry points. |
| SPEC-12 | E2E | Overflow, drawer, a11y, console. |
| SPEC-13 | `scripts/e2e.mjs` | Chrome/Edge/Firefox. |
| SPEC-14 | `scripts/check.mjs`, `tests/coverage.test.js`, `tests/corpus-expansion.test.js`, `tests/sync.test.js`, `tests/rag-provenance.test.js` | Data integrity/provenance. |
| SPEC-15 | `package.json`, `npm run verify` | Regression gate. |
| SPEC-16 | `tests/youtube.test.js`, `tests/video-grounding.test.js`, `tests/concept-video-player.test.js`, E2E | Video; gating partial. |
| SPEC-17 | `tests/practice.test.js`, E2E/manual | Adaptive variant. |
| SPEC-18 | E2E/manual | Leaderboard partial. |
| SPEC-19 | E2E/manual | Parent placeholder. |
| SPEC-20 | `tests/tutor.test.js`, E2E | Doubt tutor. |
| SPEC-21 | `tests/offline-cache.test.js` | SW cache; IndexedDB partial. |
| SPEC-22 | `tests/tutor.test.js`, `tests/agentic-rag-persona.test.js`, `tests/persona-eval.test.mjs` | ELI5. |
| SPEC-23 | `tests/learning-aids-*.test.js`, `tests/science-experiments.test.js`, `tests/content-alignment-gate.test.js`, `tests/outcome-eval.test.js`, `tests/checkpoint-store.test.js` | 32 aids; ask/stream; alignment. |
| SPEC-24 | `tests/workflows-and-docs.test.mjs`, `tests/runtime-info.test.js`, `scripts/sync-verify.mjs` | Deployment/port. |
| SPEC-25 | `tests/security.test.js`, `tests/security.test.mjs`, `tests/session-store.test.js`, `tests/control-plane.test.js` | Auth/session/guest-first. |
| SPEC-26 | `tests/rag-lifecycle.test.js`, `tests/rag-provider-planner.test.js`, `tests/rag-multimodel-provider.test.js`, `tests/retrieval-relax.test.js`, `tests/rag-provenance.test.js`, `tests/textbook-rag.test.js` | RAG retrieval/lifecycle/planner. |
| SPEC-27 | `tests/rag-telemetry.test.js`, `tests/persona-eval.test.mjs`, `tests/outcome-eval.test.js`, `tests/grounding-verifier.test.js` | Telemetry/evals. |
| SPEC-28 | `tests/control-plane.test.js`, `tests/security.test.js`, `tests/security.test.mjs`, `tests/response-guard.test.js` | Control plane/security. |
| SPEC-29 | `tests/learning-aids-*.test.js`, `tests/checkpoint-store.test.js`, `tests/response-guard.test.js` | Ask/stream/checkpoints. |
| SPEC-30 | `tests/workflows-and-docs.test.mjs`, `tests/e2e-deployment.test.mjs`, `tests/mock-api.test.js`, `tests/mock-resilience.test.js`, `tests/knowledge-hub-halves.test.js`, `tests/nav-la-video-regressions.test.js` | Sync/static/deploy. |
| SPEC-31 | `tests/workflows-and-docs.test.mjs`, `tests/agentic-rag-platform.test.js`, `tests/originality-guardrail.test.js`, `tests/verification.test.mjs` | Docs/traceability/brand. |
| SPEC-32 | `tests/its-deterministic.test.js`, `tests/tutor-routing-okf.test.js` | Deterministic Real Numbers ITS slice; 50/50 golden eval; ITS cache; free-form fallback; OKF v0.2 textbook correlation. |
| SPEC-33 | `tests/agentic-rag-answerability.test.js`, `tests/tutor-routing-okf.test.js`, `tests/test_agentic_rag.py` | Framing-term answerability and explicit chapter routing; targeted JS 11/11, Python 30/30; uncommitted. |
| SPEC-34 | `tests/notes-completeness.test.js`, `tests/notes-schema.test.js`, `tests/sync.test.js` | Subject-wise solved notes for all 67 chapters; implemented locally, notes-completeness 2/2 + schema/sync 7/7 green. |
| SPEC-35 | `tests/learning-aids-grounding-hardening.test.js`, `tests/outcome-eval.test.js`, `tests/learning-aids-expert-tutor.test.js` | Syllabus-scoped core answers, Additional Notes with beyond-textbook and +1/+2 foundation, provider parity, quality rubric, docs and sync contract. |
| SPEC-36 | `tests/tutor-detail-expansion.test.js`, `tests/tutor-shorts.test.js` | Unlimited detailed tutor expansion with explicit-mark fidelity; curated 8-20s concept shorts only in Ask Tutor, runtime duration gate, longer videos never attached. |
| SPEC-37 | `tests/qdrant-rag.test.js` | Optional self-hosted Qdrant REST mirror (zero npm deps, 512-dim vectors, `docId:chunkIndex` point keys, lifecycle propagation, hybrid merge + local fallback, `/api/health.qdrant`, compose service); targeted 5/5, live Qdrant smoke, build and e2e green; `verify:sync:docker` PASS at `1027425`; Render smoke 429 pending. |
| SPEC-38 | `tests/chunk-overlap.test.js`, `tests/textbook-rag.test.js` | Boundary-safe sentence/whole-word chunk overlap; whole-token duplicated boundary context for hybrid keyword + vector retrieval; fixed-size chunks with no dropped words or tail loop. |

---

## 15. Assumptions, constraints, and risks

### 15.1 Assumptions

- Academic year is 2026-27; audience is CBSE Class X, Indian boards, English medium.
- `source/**` is the upstream content snapshot; generated data comes from `npm run sync`.
- Node 26 is the canonical runtime; `package.json` requires Node >=22.18.0.
- Python 3.12 is available for the Python RAG worker; if unavailable, JS fallback is used.
- No provider key is required; without one, `grounded-fallback` is the contract.
- No Redis/Postgres is required; Redis is optional and memory/file fallbacks apply.
- Deployment is a single fork; in-memory sessions/practice/exam state is acceptable.
- Docker is available for parity checks; Render free tier has memory and cold-start limits.
- Installed Chrome/Edge and Playwright Firefox are available for E2E.
- No commercial brand names are allowed in authored content.
- Data counts are as of 2026-12-25 and must be re-verified by gates.

### 15.2 Constraints

- Offline-first, dependency-free default RAG; external providers opt-in.
- No paid infrastructure required; Render free tier and static targets.
- No invented content; no fake answers; no false coverage claims.
- No secrets in tracked files; `.secrets` excluded from Git and Docker.
- No weakening of tests or thresholds.
- Single-deployment tenant; no SaaS multi-tenancy/KMS.
- No self-hosted video; YouTube embed only.
- No live classes, payments, or native apps.

### 15.3 Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Content/data drift | Wrong counts, broken links, stale docs | `npm run sync`, `npm run check`, `npm run coverage`, `tests/sync.test.js`, `verify:sync`. |
| RAG hallucination or citation mismatch | Trust loss | Answerability gate, citation subset gate, claim verifier, response guard, evals. |
| Provider outage or missing key | Tutor unavailable | Deterministic `grounded-fallback`; provider timeout; fallback tests. |
| Redis unavailable | Session/progress loss | Memory/file fallback; optional Redis; document single-instance limits. |
| Render cold start/429 | Live smoke failure | Retry; health check; report blocked honestly; no false parity claim. |
| Docker cache invalidation | Long rebuilds | Use cached image for docs-only changes; exact SHA rebuild only when required. |
| Security advisories | Vulnerability exposure | `npm audit`; escalate; approve fix; re-run gates. |
| YouTube embed restrictions | Video unavailable | Curated catalog; oEmbed validation; error mapping; allowlist setup; Education opt-in. |
| Browser differences | Broken UI | Cross-browser E2E; blocking failures. |
| Mobile overflow | Unusable mobile | Responsive CSS order; 390x844 E2E. |
| Bundle growth | Slow load | Lazy routes/data; chunk checks; review >750 kB. |
| Single-instance state loss | Lost sessions | Documented; Redis optional; no multi-instance claim. |
| Placeholder engagement features | Misleading users | Mark Partial in spec; implement or label honestly. |
| Commercial brand leakage | Originality failure | Guardrail test; generic wording. |
| Docs drift | Wrong operating guidance | Update `AGENTS.md`/`INSTRUCTIONS.md` at phase closure; docs tests. |

---

## 16. Incomplete, blocked, and uncommitted work

### 16.1 Blocked or pending

| Item | Status | Action |
|---|---|---|
| Render live smoke | Blocked by `429 Too Many Requests`; keepalive workflow shipped in `8eac9c2`, scheduled/manual check still pending | Retry later; report status; do not claim live parity. |
| Subject-wise chapter notes repair | Completed locally: all 67 packs regenerated with solved problems/practice sets, UI renders student/teacher views, sync matcher bug fixed; uncommitted | Review diff; run final full gates; commit/push/deploy after explicit approval. |
| Critical `vite` advisory | Pending owner approval | Approve fix; update lockfile; run gates/build; push; rebuild Docker if needed. |
| Cloudflare Pages / custom domain | Account-side secrets/DNS missing | Add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, optional zone/domain; run workflow. |
| YouTube allowlist / Education mode | Account-side setup | Set `YOUTUBE_ORIGIN`; allow production domains; partner agreement/base/token for Education. |
| Browser/public smoke | Pending | Verify public routes, theme, lazy routes, video embed, offline states. |
| Docker exact SHA parity | Docs-only mismatch | Current image commit `40cef7f` vs HEAD `bb5c3ab`; only `AGENTS.md`/`INSTRUCTIONS.md` differ; exact rebuild ~40 min if required. |

### 16.2 Partial features to finish or label

- Video chapter gating enforcement (currently metadata only).
- Real opt-in class-scope weekly leaderboard (currently seeded peers + guest).
- Real parent read-only data (currently placeholder zeros); weekly digest email.
- IndexedDB progress sync and PWA install prompt.
- Adaptive practice PRD wording vs 3-level implementation.
- Public/browser QA for video, offline, and static targets.

### 16.3 Out-of-scope RAG work

- Connectors, OCR/layout/table/figure/equation extraction, audio transcripts, bbox provenance.
- Vector DB/object store, learned entity/relation graph, query decomposition/tool routing, multimodal indices.
- Multi-tenant/KMS/external moderation/Redis-edge persistence.
- Full Recall@K dashboard, external trace backend, A/B testing, drift detection.

### 16.4 Uncommitted work

- Current uncommitted tutor/routing changes: `server/lib/agentic-rag.js`, `server/lib/question-routing.js`, `backend/rag/analyzer.py`, `backend/rag/grader.py`, and their tests `tests/agentic-rag-answerability.test.js`, `tests/tutor-routing-okf.test.js`, `tests/test_agentic_rag.py`.
- Current uncommitted docs: `SPEC.md`, `INSTRUCTIONS.md` (checkpoint update).
- Untracked local artifacts exist (`.markdown-collab/`, `.mcp.json`); do not stage unless explicitly intended.
- Commit/push only when the owner requests it; keep `main` and `Siri_ClassX-Platform` aligned. Latest pushed commit: `8eac9c2`.

---

## 17. Open questions and decisions

### 17.1 Open questions

- Should video chapter gating be enforced now, or remain metadata until mastery model is finalized?
- Should leaderboard be real class-scope opt-in, or remain a seeded demo surface?
- Should parent dashboard read real child progress, and what parent auth model is acceptable?
- Should offline IndexedDB sync and PWA install prompt be implemented?
- Should adaptive practice follow PRD wording or keep the 3-level variant?
- Should the critical Vite advisory be fixed now?
- Should Docker be rebuilt for exact SHA parity after docs-only changes?
- Should MCP servers be configured for this project, or remain unconfigured?
- Should production RAG connectors/OCR/vector DB be pursued, or stay out of scope?

### 17.2 Accepted decisions

- Initial JS ~319 kB raw / ~97 kB gzip is accepted; lazy routes/data; no chunk >500 kB; revisit only if >750 kB or load regression.
- Practice/exam sessions are in memory; restart invalidates them by design.
- Full free-form tutoring requires a provider key or compatible local provider; without one, grounded fallback is the contract.
- Content coverage is complete: 67/67 authored, 0 syllabus maps. The old "English syllabus maps" wording is stale.
- Single-deployment tenant; no SaaS multi-tenancy/KMS.
- Redis optional; no Redis/Postgres required.
- No commercial brand names; no invented content; no self-hosted video; no live classes/payments/native apps.
- `SPEC-24` corrected: Dockerfile does not set `ENV PORT=8787`; Render uses `NODE_OPTIONS=--max-old-space-size=512`; `CORS_ORIGIN` is unset for same-origin.
- `SPEC-25` corrected: guest-first access; protected-route wording replaced; session/progress fallbacks documented.

---

## 18. Document history

| Version | Date | Change |
|---|---|---|
| 2.7 | 2027-01-02 | Added `SPEC-37`: optional self-hosted Qdrant REST mirror (zero npm deps, 512-dim vectors, `docId:chunkIndex` point keys, lifecycle propagation, hybrid merge with local fallback, `/api/health.qdrant`, compose service); added `SPEC-38`: boundary-safe semantic chunk overlap with whole-sentence/whole-word overlap tokens (fixed raw character slicing that produced mid-word chunk starts and missed boundary keywords); documented the 2027-01-02 tooling inventory/ECC activation checkpoint in `INSTRUCTIONS.md` §7ah and `AGENTS.md`. |
| 2.6 | 2026-12-30 | Added `SPEC-36`: unlimited Ask Tutor detail expansion (explicit-mark fidelity, ELI5 exempt) and curated 8-20s YouTube concept shorts as the only tutor video, with server catalog gate and runtime player duration block; longer videos/clips never attached to tutor answers. |
| 2.5 | 2026-12-29 | Added `SPEC-35`: syllabus-scoped full explanations, mandatory Additional Notes (why required, beyond-textbook reasoning, +1/+2 intermediate foundation with scope guard), provider/deterministic parity, stronger quality rubric, 201-case notes evaluation, documentation and synchronization contract. |
| 2.4 | 2026-12-28 | Completed local SPEC-34 notes repair implementation: deterministic solved notes/practice sets for all 67 chapters, student/teacher Notes UI, sync matcher root-cause fix, and notes-completeness test; recorded gates and pending commit/push/Render. |
| 2.1 | 2026-12-25 | Added `SPEC-32` planned deterministic ITS Real Numbers vertical slice using existing UI surfaces and authored content only; recorded acceptance gates and doc-checkpoint rule. No runtime behavior change. |
| 2.3 | 2026-12-28 | Added `SPEC-33` (tutor framing/answerability and explicit-navigation routing) and `SPEC-34` (subject-wise solved chapter notes repair); recorded checkpoint status, audit findings, targeted green tests, and pending notes/UI/sync work. No runtime behavior change in this docs-only update. |
| 2.2 | 2026-12-26 | Marked `SPEC-32` implemented (uncommitted pending approval); recorded ITS engine/seed/learner-model/UI wiring, 50/50 golden eval, ITS cache, free-form `/api/tutor` fallback for out-of-syllabus ITS asks, question routing, OKF v0.2 textbook correlation, and corrected textbook chapter mapping. |
| 2.0 | 2026-12-25 | Comprehensive expansion: charter, scope, stakeholders, SOW, SDD lifecycle, E2E architecture, tools/skills/repos/MCP, complete RAG model, data/API/frontend contracts, NFRs, traceability, risks, gaps, open questions. Preserved `SPEC-01..25`; fixed stale claims; added `SPEC-26..31`. No runtime behavior change. |
| 1.0 | Prior | Original acceptance specification with `SPEC-01..25`; source of truth for automated checks. |
