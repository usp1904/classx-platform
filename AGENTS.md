# ClassX Platform â€” Agent Notes

## Purpose
CBSE Class X (2026-27) study platform: 4 subjects, 67 chapters, 67 fully authored lessons (all Mathematics, Science, Social Science, English skill chapters), 0 starter packs, 0 syllabus maps, practice, mock exams with self-marked written answers, Mathematics planner, progress, revision library, grounded tutor.

Project root: `C:\Users\Admin\src\classx-platform`
Repo root is `C:\Users\Admin` (the project is untracked there; do not commit unrelated home-directory files).

## Execution rules (mandatory, all agents)
1. **Assumptions first.** List assumptions before acting. If anything is unclear, stop and ask; do not guess and proceed.
2. **Minimum change.** Build only what was asked. If 200 lines can be 50, write 50; if 3 suffice, write 3. No unrequested features, files, or abstractions.
3. **Touch only the lines this needs.** Make the specific edit required. No drive-by refactors, renames, reformatting, or unrelated cleanup.
4. **Bug = test first.** Do not patch a bug directly. Write a test that reproduces it (red), then make it pass (green). Never weaken or delete an existing check to pass.
5. **Evidence over assertion.** Prefer tests, logs, metrics, traces, and reproductions over opinions. A passing compile is not proof; success is demonstrated, not declared.
6. **Root cause, not symptom.** Fix why the failure occurred; never patch to hide it. Reproduce before fix: observe the failure, capture a failing trace or case, then implement.
7. **Never weaken the gates.** No skipped tests, disabled safeguards, or lowered thresholds for convenience. Fix `source/**` or `server/lib/**` and regenerate.
8. **Stop & escalate.** Ambiguous scope, an unexpected red gate, or a security finding: stop and ask; do not guess and proceed.
9. **Leave it reviewable.** Keep reasoning explicit; prefer small, one-concern commits a human can review.

### Elephant/Goldfish loop
Elephant = this working session with full context and memory. Goldfish = a fresh-context subagent given only a problem doc, design doc, or diff. Use the asymmetry as a cheap correctness test: if a cold reader lands elsewhere, the doc or the assumption is wrong, not the goldfish. Capture a bug as a failing test before fixing; review the diff independently before commit. Source: `C:\Users\Admin\src\elephant-goldfish` (no opencode adapter is installed; map its stages onto the existing `.agents/skills` + `google-skills` routers in `INSTRUCTIONS.md` §14, do not add a parallel framework).

## Stack
- Node 26, Express 4, React 18, Vite 6, TypeScript 5, KaTeX, lucide-react.
- API: `http://localhost:8787`. Dev UI: `http://localhost:5173` with `/api` proxy.
- Production build goes to `server/public` and is served by the API.
- Tutor provider env (optional): `OPENAI_API_KEY` or `OPENROUTER_API_KEY`, plus `OPENAI_BASE_URL`, `TUTOR_MODEL` / `OPENAI_MODEL`. Without a key the `grounded-fallback` / `curriculum-ranker` extractive tutor is used. Tutor modes: `socratic`, `board`, `competitive`, `eli5` (explain like I'm 5, works across Maths/Science/Social Science).
- E2E uses `playwright-core` 1.64.1 with installed Chrome/Edge and Playwright Firefox (`npx playwright-core install firefox`, or `npm run e2e:install`). System Firefox is not compatible with Playwright's patched engine.

## Commands
```powershell
npm run dev              # API + Vite, watch mode
npm run build            # vite build -> server/public
npm start                # production API + built SPA on :8787
npm run sync             # regenerate server/data from ./source
npm run check            # structural data validation
npm run typecheck        # tsc --noEmit
npm test                 # node:test suite
npm run coverage         # regenerate COVERAGE.md from data
npm run coverage:strict  # fail if any authored chapter lacks depth
npm run e2e              # build + Chrome/Edge/Firefox smoke matrix
npm run verify:sync      # local vs Git vs runtime-contract drift check
npm run verify:sync:docker  # + docker build, run, /api/health commit match
npm run verify           # typecheck + check + coverage + tests + e2e
```
Launchers: double-click `Start-ClassX.cmd`, or run `Start-ClassX.cmd --all` to open every installed browser. The launcher starts the API, waits for health, opens the app, and logs to `%TEMP%\classx-platform.log`.

## Spec and test contract
- `SPEC.md` is the acceptance source of truth: SPEC-01 through SPEC-15 cover launch, curriculum, honest depth, maths depth, chapter reader, practice, mock exams, tutor grounding, planner, progress/library, search, responsive/a11y, cross-browser, data integrity, and the regression gate. SPEC-16 through SPEC-22 (docs/specs/engagement-layer/) add interactive engagement layer: video lessons, adaptive practice, gamification, parent dashboard, doubt tutor bubble, offline/PWA, and ELI5 tutor mode. SPEC-23 adds 30 Learning Aids per chapter (TLDR, KeyIdeas, BigPicture, ChapterOverview, WhyItMatters, CheatSheet, Recap, ExamNotes, MindMap, ConceptMap, FlowChart, Diagram, VisualSummary, FormulaSheet, SolveLikeATeacher, ShortcutMethods, MistakeGuide, ProblemPatterns, WorkedExamples, CauseEffect, ProcessBreakdown, Mechanism, ScientificStory, BreakItDown, LearnFromScratch, TutorMode, StoryMethodwithMemoryHooks, ConceptConnections, LearningPath, QuizMe).
- Every E2E assertion must map to a SPEC id. Update the spec before changing behaviour; never weaken a check to hide a failure.
- `scripts/e2e.mjs` starts its own fresh API on `:8799` (does not touch a running dev server), runs core flows in Chrome, Edge, and Firefox, then runs the full suite plus mobile overflow in Chrome. Screenshots go to `artifacts/e2e/`.
- `scripts/coverage.mjs` writes `COVERAGE.md` from generated data and validates every MCQ index, subjective steps/answer, chapter reference, official topic attachment, planner chapter reference, and source PDF. Structural failures exit 1.
- Tests now include coverage invariants, tutor grounding, provenance, textbook RAG, persona composer, citation alignment, embeddings/rerank providers, retrieval relax, persona eval, inline visuals, corpus expansion, security, YouTube embeds, mock API contract, and workflow/docs contracts (`tests/coverage.test.js`, `tests/tutor.test.js`, `tests/rag-provenance.test.js`, `tests/textbook-rag.test.js`, `tests/agentic-rag-citations.test.js`, `tests/mock-api.test.js`, `tests/rag-multimodel-provider.test.js`, `tests/retrieval-relax.test.js`, `tests/persona-eval.test.mjs`, `tests/agentic-rag-visual.test.mjs`, `tests/corpus-expansion.test.js`, `tests/phase4-planner.test.js`, `tests/youtube.test.js`, `tests/workflows-and-docs.test.mjs`): 404 JS tests total + 29 Python tests.

## Data lineage
- `./source` is the imported content snapshot (syllabus JSON, authored lessons, plan, PDFs). It is reference data only.
- `npm run sync` rewrites `server/data/curriculum.json`, `questions.json`, `sources.json`, `plan.json`, `supplements.json`, and `server/data/lessons/**`.
- Do not hand-edit generated files if the fix belongs upstream. Edit `source/**`, then run `npm run sync`.
- Math lesson chapter ids equal the lesson file slug (`pair-of-linear-equations`, `applications-of-trigonometry`). Do not revert to slugified display names: it breaks lesson output and planner chapter links.
- Difficulty is normalized to `simple | medium | complex` (`easy` -> simple, `hard` -> complex). Question `answer` falls back to the final solution step when `final_answer` is absent.
- Full-lesson gate: at least 3 concepts, at least 3 combined worked examples/exercises, at least 5 MCQs, at least 1 misconception, and at least 1 visual/concept map/mind map. All 15 Mathematics, all 15 Science, all 22 Social Science, and all 15 English skill chapters pass (67/67).
- Current shape: 4 subjects, 67 chapters, 76 official topics, 67 full authored chapters, 0 starter chapters, 0 syllabus maps, 3079 questions (1655 MCQs incl. 60 Assertion-Reason, 1424 subjective), 7596 RAG chunks locally (5802 curriculum incl. notes/formula/examq chunks + 1780 textbook + 14 supplements); deployed Render indexes 5816 (5802 curriculum + 14 supplements) because the gitignored textbook OKF bundle is not redistributed. 14 supplement packs (teacher/DSC/UPSC/English), 4 source PDFs.
- B8 supplement packs live in `source/supplements/{teacher,dsc,upsc,english}.json`. They are authored seed material, not parsed source documents; replace them with real sources before claiming broad exam coverage. Each pack must have a unique `id`, valid `audience`/`exam`, an existing `chapterId`, and `text` >= 80 chars. `buildSupplementIndex()` validates and deterministically sorts them; do not hand-edit `server/data/supplements.json`.
- Every official topic is attached to exactly one chapter. Mathematics consolidates 24 syllabus topics into 15 chapters (for example Real Numbers owns 5); other subjects map one topic per chapter.
- `attachOfficialTopics()` in `sync-content.mjs` throws if any official topic is orphaned or unattached. Do not replace it with a name heuristic.
- `COVERAGE.md` is generated and must stay honest. Do not describe a syllabus map as a full lesson. Full free-form tutoring needs a provider key; without one the tutor orients from retrieved context only.
- The plan is Mathematics-only (15 weeks). It is not a four-subject timetable; do not present it as one.

## Backend map
- `server/index.js`: API routes, static SPA fallback.
- `server/lib/data.js`: curriculum, question, lesson, plan access.
- `server/lib/rag.js`: hybrid lexical/semantic retrieval (`/api/search`, tutor citations, graph). Includes one syllabus chunk for every mapped chapter.
- `server/lib/persona-eval.js`: B9 per-persona golden set and cached metrics used by `/api/eval/persona` and `/api/health`.
- `server/lib/agents/outcome-eval.js`: deterministic student/teacher/parent synthesized-outcome golden set over all 67 chapters (201 cases), drift floors, `/api/eval/outcome`, `/api/health.outcomeEval`.
- `server/lib/agents/syllabus-align.js`: shared OKF topic <-> concept <-> chunk alignment; deduped/stemmed matching, `topicCoverage`/`conceptCoverage`/`uncoveredTopics`, and `assessContentAlignment()` hard gate (`topicCoverage === 1`, zero uncovered) used by `buildLearningAids()` and `scripts/check.mjs`.
- `server/lib/ai.js`: provider call + grounded fallback tutor; `askTutor` supports provider SSE token streaming via `onToken`/`stream: true`.
- `server/lib/learning-aids.js`: builds 32 learning aids per chapter from lesson data (TLDR, KeyIdeas, BigPicture, ..., QuizMe, ELI, FlashCards). Each aid is an independent agent skill declared in `server/lib/agents/registry.js` (goal, reasoning strategy, inputs, output schema, handoffs); `server/lib/agents/context.js` supplies the shared foundation context (topic, curriculum structure, learning history, proficiency from progress — route resolves user via `resolveUserId` + `getProgress`, guest defaults when anonymous). ELI (levels 5/10/15/18), FlashCards (basic/cloze/reverse), Mermaid sources (mindmap/flowchart/diagram/process/concept relations) and QuizMe modes (mcq/true-false/fill-blank/scenario + adaptive target) live in `server/lib/agents/{eli,flashcards,mermaid,quizmodes}.js`; the existing Learning Aids screen renders them (`MermaidBlock`, `FlashcardDeck`, `QuizMeRunner`, `EliViewer` under `web/src/components/learning-aids/`). Serves `/api/learning-aids/:subjectId/:chapterId` (optional `?userId=` for context, `?persona=student|teacher|parent`, `?topic=<syllabus|concept id>`, `?mode=weak`); every aid carries `whyItHelps`, a `personaView` and a `grounding` block, and the response carries a topic index + persona label. LearningAids screen has persona/topic selectors (hidden in static mock). Also serves `/api/learning-aids/ids` (incl. `agentSpecs`) and `/api/learning-aids/group/:group`. Includes solved exercises with step-by-step solutions, shortcut methods, mistake guides, formulasheet, science experiments, MCQ answers, bibliography/equations, social studies dates/revolts/wars. Science Experiments are authored, chapter-specific investigations (`server/lib/agents/science-experiment-recipes.js` recipes, `server/lib/agents/science-experiments.js` engine): aim, materials, do/watch steps, observation table, expected result, ELI10, teacher answer + marking scheme, conclusion, real-life link, safety note, and a video chosen only from the verified catalog. Ask-tutor outcomes use `server/lib/agents/outcome-synthesizer.js` (`synthesizeOutcome`, `polishChapterOverview`): observe/think/act fact packet from outcomes/concepts/formulas/examples/misconceptions, persona-specific synthesized answers (student/teacher/parent), `evidence` for full source passages, and `agentTrace`. `server/lib/agents/aid-compose.js` calls it; raw source passages must stay in `evidence`, never pasted into `answer`. TL;DR/Chapter Overview/Learn From Scratch use polished orientation summaries; Chapter Overview keeps the raw authored summary in `sourceSummary`.
- `server/lib/agents/aid-answer.js` + `checkpoint-store.js`: ask pipeline adds `retrieval.usedChunkIds`, applies `applyLearningAidValidationGate`, and persists checkpoint stages/alignment coverage via memory + optional Redis write-through. `/api/learning-aids/ask` + `/ask/stream` share rate limit, moderation, quota, history-free hybrid cache, audit, and consistent errors; `/api/tutor/stream` streams checkpoint stages via SSE. `summarizeTutorAlignment()` adds chapter alignment coverage to `/api/tutor` + `/api/rag/analyze`.
- `server/lib/practice.js`: in-memory practice/exam sessions (3h TTL), scoring, `getExamKey`, exam submit.
- `server/lib/progress.js`: guest/user progress persistence.
- Exam flow: generate paper -> attempt -> `GET /api/exam/:paperId/key` reveals written steps -> student self-marks written -> `POST /api/exam/submit` combines MCQ auto-score and written self-marks.
- Sessions are in memory. Restarting the API invalidates active practice/exam sessions.

## RAG pipeline — target architecture vs current code

Target reference: 8-layer production multimodal GraphRAG (connectors → ingestion → structure-aware extraction → graph/indexing → agentic query routing → hybrid retrieval → grounded validation → delivery) plus control plane and observability. This repo implements a local, in-memory subset. Owner split: this section says **what must stay true and who is responsible**; `INSTRUCTIONS.md` says **how to execute each upgrade step**. Keep the two in sync by capability, not by copy-paste.

| Layer | Current code | Status |
|-------|--------------|--------|
| 1 Sources & connectors | `source/**` JSON + 4 PDFs; no LMS/S3/Drive adapters | partial: files only |
| 2 Ingestion | `scripts/sync-content.mjs` text normalization; no OCR, malware scan, vision, audio transcripts | partial |
| 3 Structure-aware extraction | chapter/type/anchor chunks, OKF metadata, `docId`/`sectionPath`/`chunkIndex`/SHA-256 `checksum`, textbook `page`/`pdfPage`/`book`; no bbox/OCR coordinates | partial |
| 4 Graph + indexes | BM25 postings, 512-dim hashed vectors, concept co-occurrence graph, deterministic `graphVersion`, in-memory document lifecycle (`deleteDocument`/`upsertDocument` updates postings, df, avgdl, and active stats); no vector DB/object store or persistence | partial |
| 5 Query understanding | tokenizer, synonym expansion, structured `plan {intent, chapters, needsGraph}`, capped one-hop unit expansion, chapter filters; opt-in OpenAI-compatible LLM planner (`server/lib/rag-planner.js`, `RAG_PLANNER_PROVIDER=openai`) with local fallback; no query decomposition/tool routing | partial |
| 6 Hybrid retrieval | BM25 + vector RRF fusion, title/chapter boosts, graph neighbor boost, parameterised per-chapter caps, lexical boost + vector-only threshold, expanded synonyms; opt-in OpenAI-compatible embeddings + provider/HyDE rerank with local fallback | partial |
| 7 Grounded generation | OpenAI-compatible provider call + `grounded-fallback` with B6 used-chunk citation alignment (`sources ⊆ usedChunkIds`), B3 answerability gate, B10 persona depth floor, B11 post-generation claim verifier (`server/lib/grounding-verifier.js` drops unsupported claims), and Phase 7 input moderation (narrow profanity block on tutor/analyze; injection guard in sanitizer) | partial |
| 8 Experience & delivery | SPA search/tutor/chapter UI; inline `visualAid` block (lesson visual, concept map, or worked steps) + verified video; no LMS, SSO, roles | partial |
| Control plane | session auth (bcrypt), RBAC (guest/user/admin via stored role or `ADMIN_USER_IDS`), per-identity tutor quota, rate limits, input moderation, capped audit trail with retention, security headers, secrets in env/`.secrets` (`server/lib/control-plane.js`); single-deployment tenant — no SaaS multi-tenancy/KMS/multi-instance persistence | partial |
| Observability | `/api/health` (`ragTelemetry` from `server/lib/rag-telemetry.js`: avg/p95 latency, candidates, top score, answer rate, claim drops, engine mix, alignment coverage over a 200-sample window; `rag.graphVersion`/`graphEdges`/`documents`), persona eval Recall@1/@4 + drift floors, admin trace ring; no external trace backend, A/B dashboards, or full Recall@K dashboard | partial |

Rules for agents:
- Never claim a layer exists because the target diagram shows it. Update the row only after code + test exist.
- Retrieval changes must keep `tests/tutor.test.js` grounded-citation behavior and add a test for the new behavior.
- Keep the pipeline dependency-free by default (`RAG_EMBEDDING_PROVIDER=local`, no network). External providers are opt-in via env.
- Do not hand-edit generated data; fix `source/**`, then `npm run sync`.
- At the end of a pipeline change, update the `Last verified` entry and the matching phase status in `INSTRUCTIONS.md`.

### Alignment verdict (updated 2026-12-25): NOT fully aligned

The system is a working local GraphRAG subset, not the production multimodal agentic platform in the reference image. Gaps and why:

| Missing layer | Why it is missing today |
|---------------|-------------------------|
| Connectors (LMS/S3/Drive, webhook/batch) | Content is a static `source/**` snapshot; no cloud SDKs or tenant credentials in scope. |
| OCR, layout parsing, table/figure/equation extraction, audio transcripts (L2–L3) | Lessons are authored JSON; PDFs are only catalogued, not parsed. Offline, dependency-free constraint. |
| Page/bbox/checksum provenance (L3) | Phase 1 (`docId`, `sectionPath`, `chunkIndex`, `checksum`) and Phase 2 text (`page`, `pdfPage`, `book`) are implemented; only visual `bbox`/OCR layout coordinates remain missing. |
| Vector DB/object store, entity-resolution graph (L4) | Index is in-memory BM25 + 512-dim hashed vectors + chapter co-occurrence/authored concept maps. Incremental `deleteDocument`/`upsertDocument` propagation and deterministic `graphVersion` exist in memory, but there is no persistence, vector DB/object store, or learned entity-resolution graph. Qdrant was removed (undici advisories, Render free has no services). |
| Query decomposition, tool routing, planner hardening (L5) | Local `TYPE_HINTS` + `plan {intent, chapters, needsGraph}` + capped one-hop unit expansion plus opt-in OpenAI-compatible planner (`server/lib/rag-planner.js`, `RAG_PLANNER_PROVIDER=openai`) with deterministic local fallback. No query decomposition, tool routing, or provider-backed planner eval; provider keys remain optional/cost-bearing and offline fallback is mandatory. |
| Image/table indices (L6) | No multimodal assets in the index. Real embeddings + provider rerank are opt-in via `RAG_EMBEDDING_PROVIDER` / `RAG_RERANK_PROVIDER`; default remains local hashed vectors with lexical rerank. |
| Claim-citation verifier, moderation (L7) | B6 enforces `sources ⊆ usedChunkIds`, B3 refuses low-evidence answers across Python & JS pipelines, B11 (`server/lib/grounding-verifier.js`) drops unsupported post-generation claims, and Phase 7 input moderation (`control-plane.js` `moderateText`) blocks profanity/obscene tutor input while leaving curriculum biology untouched. External moderation providers remain out of scope. |
| Multi-tenant/RBAC, KMS, quotas, audit, retention (control plane) | Phase 7 DONE 2026-12-09 for the single-deployment tenant: RBAC roles, per-identity tutor quota, capped audit trail with retention (`server/lib/control-plane.js`). SaaS multi-tenancy, KMS, and Redis/edge persistence of quota/audit/rate-limits remain missing by scope decision (single fork). |
| Recall@K, traces, A/B, drift (observability) | B9 adds a per-persona golden set + `/api/eval/persona`; `/api/health.ragTelemetry` aggregates latency/candidates/top-score/answer-rate/claim-drops over a 200-sample in-memory window. No Recall@K, external trace backend, A/B, or drift detection. |

Graph harness status: authored concept maps + one-hop chapter-neighbor boost + deterministic in-memory `graphVersion`. No entity/relation extraction, persisted graph, or graph-specific evaluation. Treat "optimised graph harness" as pending, not delivered.

## Session protocol

Start of every session (paste to the agent):
1. Read `AGENTS.md` and `INSTRUCTIONS.md`.
2. Run `npm run verify:sync`, then `npm run verify:sync:docker` if Docker is healthy.
3. Read `artifacts/sync-status.json`; report drift and the next open phase from `INSTRUCTIONS.md` section 9.
4. Do not change code until the user confirms the phase.

End of every session (paste to the agent):
1. Run the gates for the touched area (`npm test`, `npm run typecheck`, `npm run check`, `npm run e2e` for UI).
2. Update `AGENTS.md` capability row + `Last verified`; update the phase status in `INSTRUCTIONS.md`.
3. Commit, push `main` and `Siri_ClassX-Platform`, run `npm run verify:sync:docker`, and report live Render smoke if deployed.

## Frontend map
- `web/src/App.tsx`: all routes + `BrowserRouter` + `AppDataProvider`. `main.tsx` renders `<App />` and owns global CSS import order.
- Screens: `Dashboard`, `Courses`, `Chapter`, `Practice`, `MockTests`, `Tutor`, `Planner`, `Progress`, `Library`, `VideoLesson`, `Gamification`, `ParentDashboard`, `AdaptivePractice`, `DoubtTutor`, `ConceptMapVisualizer`, `OKFMetadataBrowser`, `OfflineStatus`, `RAGSearchViewer`, `LearningAids`.
- Components: `Layout`, `CommandPalette`, `PracticeRunner`, `RichText`, `VisualBlock`, `ConceptMap`, `ui`.
- API client/types: `web/src/api.ts`, `web/src/types.ts`.
- State: `web/src/lib/store.tsx` (curriculum, progress, plan, bookmarks, toasts).
- `RichText` renders Markdown-ish text and KaTeX. Keep `React.ElementType`, not `JSX.IntrinsicElements`.
- Tutor discloses `grounded-fallback`; badge checks that exact mode string.

## Styling
CSS is split because one large write failed:
- `styles.css` (tokens, shell, primitives, rich text)
- `dashboard.css`
- `courses-chapter.css`
- `tools.css` -> imports `practice-mock.css`, `tutor-planner.css`, `progress-library.css`
- `responsive.css`
- `main.tsx` import order must stay: `katex`, `App`, `styles.css`, `dashboard.css`, `courses-chapter.css`, `tools.css`, `responsive.css`. Do not move module CSS back into `styles.css`; doing so overrides mobile media queries.
- Keep breakpoints at 1240 / 1080 / 900 / 780 / 560. Do not re-inline everything into one file.
- Desktop must show exactly one search control. `.topbar .mobile-search-btn { display: none }` needs the topbar specificity because `.icon-btn` sets `display: grid` later.
- Mobile drawer is `.sidebar.open` with `.mobile-scrim`; `.mobile-close` is visible only on mobile.

## Fixed issues â€” do not revisit
- [x] Initial JS shipped every screen plus the 984 kB knowledge-hub JSON (764.57 kB entry). Screens are now `React.lazy`; hub and video catalog are dynamic imports in `mockApi.ts`. Initial JS is ~319 kB raw / ~97 kB gzip; the hub chunk loads only on `/video/:subject/:chapter`. Static mock now serves the hub from `/api/video` and `/api/knowledge-hub`. Removed the unused HTMX CDN script.
- [x] Mobile horizontal overflow: module CSS import order + `.app-shell` + drawer selectors fixed. All 10 routes pass at 390x844.
- [x] Duplicate desktop search icon: `.topbar .mobile-search-btn` specificity fixed.
- [x] Planner title: now derives from `weeks.length` (15), not hardcoded 22.
- [x] Streak grammar: renders `1 day` vs `n days`.
- [x] `987/10500` terminating-decimal answer: corrected in source and generated data.
- [x] Tutor fallback badge checked `fallback`; corrected to `grounded-fallback`.
- [x] Science/Social starter packs were mislabelled Full lesson; depth gate now marks them `isPartial`.
- [x] Dashboard subject cards counted starter packs as authored; now use `hasContent && !isPartial` and show pending chapters.
- [x] Syllabus-only chapters had empty topic lists; all 76 official topics now attach to chapters and render in the map and chapter rail.
- [x] Retrieval returned hashed-vector collisions for unrelated questions. B5 relaxed this: lexical overlap is a boost, and vector-only chunks must reach `vectorOnlyThreshold` (0.27); answerability gating still blocks unrelated answers.
- [x] Tutor fallback repeated the student question as the "answer"; it now returns a grounded board/socratic/competitive skeleton with a visual anchor and disclosure.
- [x] Tutor retrieval now indexes lesson visualizations as `visual` chunks.
- [x] Chapter rail rendered RD Sharma / RS Aggarwal topic objects as `[object Object]`; `topicNames()` now unwraps names. E2E checks every chapter tab for stringified objects.
- [x] Bundle size: ~622 kB JS / ~182 kB gzip accepted. Do not revisit unless it passes 750 kB or load time regresses.
- [x] TypeScript: `ConceptMap` memo deps, `VisualBlock` max calc, Button `on-dark` variant.
- [x] RAG index infinite loop: `splitIntoChunks()` re-used `end - overlap` when `end === text.length`. Now breaks when the tail chunk is reached, and `search()` increments `id` (was `i`). Index over 4k chunks builds and tutor tests exit.
- [x] Practice/exam API was using async session helpers synchronously. `/api/practice/submit`, `/api/exam/:paperId/key`, `/api/exam/submit`, and `/api/video/progress` are now `async` + `await`. Tests updated to await `submitSession`/`getExamKey`.
- [x] `redis` package import blocked boot for 10-27s on Windows. `session-store.js` now dynamically imports `redis` inside `initRedis()`; Express imports the module without loading Redis or Qdrant clients.
- [x] Hybrid RAG index no longer builds in the constructor; `ensureBuilt()` defers it to the first `search()`/`similar()` call. `/api/health` reports `rag.indexed=false` until then, keeping boot and health checks fast.
- [x] Duplicate `cors()` + `express.json()` middleware removed from `server/index.js`.
- [x] `nginx.conf` used invalid `server_tokens { ... }` block, so `classx-nginx` restarted forever in Compose. Changed to `server_tokens off;`; proxy now serves `/api/health`.
- [x] Register/login crashed the process: `bcryptjs` is CommonJS, so `(await import()).hashSync` was undefined. Now uses `(await import('bcryptjs')).default`. Async route rejections are wrapped into the JSON error middleware instead of killing Express 4.
- [x] Auth/session silently failed without Redis (`sessionGet` always `null`, and `key()` was async). `session-store.js` now falls back to an in-process TTL map, and `key()` is synchronous.
- [x] Dependabot/`undici` advisories came from the unused Qdrant client. Removed `@qdrant/js-client-rest`, `qdrant-client.js`, and `connect-redis`; `npm audit` reports 0 vulnerabilities.
- [x] CORS reflected any origin with credentials. Cross-origin is now opt-in (`CORS_ORIGIN`), plus security headers, auth rate limiting, `trust proxy`, and rootless Docker runtime.
- [x] `OPENROUTER_API_KEY` moved from the Windows user environment into `.secrets` (gitignored, Docker-ignored); `.secrets.example` documents the format and `verify:sync` scans tracked files for key patterns.
- [x] YouTube lessons rendered an unvalidated iframe and CSP blocked the IFrame API. Videos now use a keyless oEmbed metadata check (existence/title/author), local curated-catalog search, the privacy-enhanced IFrame player with mapped 150/153/101/100/2 fallbacks, and opt-in Education mode only with a partner base/token. CSP allows `www.youtube.com` scripts and the YouTube/Education frame hosts. No API key, scraping, or third-party proxy; oEmbed does not certify embeddability/age/region, so those rely on the catalog, CSP, and runtime fallback.
- [x] GitHub Pages deploys failed after a successful artifact upload with "No artifacts named github-pages were found". The Pages job now uses `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, and `actions/deploy-pages@v5`; the old v3/v4 action pair no longer produces an artifact the deploy action can read.
- [x] Render reported `/api/health.commit = "dev"` because the Dockerfile set `GIT_SHA=dev` even when Render supplied `RENDER_GIT_COMMIT`. `server/lib/runtime-info.js` now prefers `RENDER_GIT_COMMIT`, then `GIT_SHA`, then `dev`.
- [x] Static GitHub Pages/Cloudflare builds still called `/api/*` before falling back, producing 404 console noise. `scripts/build-static.mjs` now sets `VITE_STATIC_MOCK=true` for every static target and `isMockMode()` honors it, so static builds dispatch directly to the client-side mock.
- [x] Theme only changed the current screen and defaulted to dark. `web/src/lib/theme.tsx` is now the single source of truth: default `light`, `data-theme` on `<html>` (all routes inherit), `storage` listener for cross-tab sync, and `meta[name="theme-color"]`/manifest updated. `Layout.tsx` consumes `useTheme()` instead of local state.

## Sync contract â€” local, Git, Docker, Render
Single join key is the Git commit SHA. `GIT_SHA` is baked into the Docker image, reported by `/api/health` as `commit`, and falls back to `RENDER_GIT_COMMIT` on Render.
- Run `npm run verify:sync:docker` before every deploy. It fails on dirty tree, ahead/behind upstream, tracked secrets, port/branch/version drift, or an image whose `/api/health.commit` differs from `git rev-parse HEAD`.
- `render.yaml` deploys branch `main` (must equal the current branch). `Siri_ClassX-Platform` is kept as an identical mirror branch.
- `COOKIE_SECURE` is explicit: `false` for local Docker over HTTP, `true` for Render/VPS over HTTPS.
- Sessions use an in-process store with a Redis backend when `initRedis()` is enabled; auth and progress keep working without Redis. `docker-compose.yml` starts only `classx-api` + `nginx`.
- `.env.production` is untracked; `.env.production.example` is the template. Local keys live in `.secrets` (gitignored, excluded from Docker context); `.secrets.example` is the template. Cross-origin is opt-in via `CORS_ORIGIN` (same-origin SPA needs none).
- Full narrative: `docs/SYNC.md`. Recovery checklist: `INSTRUCTIONS.md`.

## Learning-aid outcome contract (2026-12-21)
- `server/lib/agents/outcome-synthesizer.js` is the pure deterministic synthesis layer for Learning Aids ask outcomes and chapter orientation. Pass authored lesson facts (outcomes, concept purpose/key points, formula rows, worked examples, misconceptions) plus chapter/OKF topics; do not add network/fs imports.
- `answer` must be a polished, audience-aware synthesis with useful sections (student: Big idea/Why it works/How to use it/Common mistake/Exam framing/Check yourself; teacher: Teaching objective/Board-ready explanation/Reasoning and marking points/Misconception clinic/Classroom check; parent: What your child is learning/Why it matters/Simple example/How to help at home/What to ask). Never paste raw chunk or chapter-summary paragraphs into `answer`.
- Full source passages belong in `evidence` (with `chunkId`, title/type/page/book/text) and citations in `sources`; `agentTrace` records `{ observe, think, act }`. UI/types may expose these later, but they must not be truncated.
- Chapter orientation hides raw copy: TL;DR/Chapter Overview/Learn From Scratch use `polishChapterOverview`; Chapter Overview preserves the authored raw text in `sourceSummary`.
- Keep persona variants meaningfully different and free of `[object Object]`. New or changed behaviour needs a RED test first; existing copy-paste expectations should be redirected to the stronger evidence/synthesis contract, never deleted or weakened.

## Local server / rendering triage
- `localhost:8787` down usually means no `node server/index.js` process. Check `Get-NetTCPConnection -LocalPort 8787 -State Listen`, start `node server/index.js` (or `npm start`) with logs, then hit `/api/health` and `/`.
- If UI content looks stale or a lazy chunk fails after `web/src/**` edits, rebuild the SPA with `npm run build` (writes `server/public`; API serves it). Check `server/public/index.html` mtime against recent source edits.
- Smoke routes after restart/rebuild: `/`, `/courses/mathematics/surface-areas-and-volumes`, `/learning-aids/mathematics/surface-areas-and-volumes`, `/tutor`; verify `/api/health`, `/api/chapters/...`, `/api/learning-aids/...`, `POST /api/learning-aids/ask`, `POST /api/tutor`. Headless Edge (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`) via `playwright-core` works when Chrome is absent.
- API sessions/practice/exam state are in memory; restarting invalidates active sessions.

## Verification before calling work done
```powershell
npm run verify
npm run verify:sync:docker
```

Manual equivalent: `npm run typecheck`, `npm run check`, `npm run coverage`, `npm test`, `npm run e2e`.
Then smoke-test the API: `/api/health`, `/api/curriculum`, a chapter, `/api/exam/generate` + `/api/exam/:paperId/key`, `/api/practice/start` + submit, `/api/library`, `/api/plan`, `/api/tutor`.

## Gotchas
- PowerShell console may render `Â·`, `âˆš`, `Â³`, em dashes as mojibake. Files are UTF-8; verify with Node char codes before "fixing" encoding.
- `npm run check` expects exactly 4 subjects and 67 chapters. Update those expectations only with a deliberate curriculum change.
- One known content defect was fixed: 987/10500 is terminating (47/500 = 0.094). Keep model answers consistent with steps.
- `server/public` is generated; rebuild after frontend changes.
- The graph API returns `{ ok, graph }` and the plan API returns `{ ok, plan }`.
- `npm run e2e` uses port 8799 and stops its own server. Do not point it at a live user server.
- Background server PIDs/scripts live in `C:\Users\Admin\AppData\Local\Temp\opencode` during agent sessions.
- `npm install` reports 3 vulnerabilities (1 low, 2 moderate). Check with `npm audit` before changing dependencies; do not force-fix blindly.

## Last verified
2026-12-25 (ship + Docker parity): Committed and pushed `ce455ab` (answer composition fixes) and `40cef7f` (RAG document lifecycle, deterministic graph version, opt-in query planner) to `main` and `Siri_ClassX-Platform`; `npm run verify:sync:docker` PASS at `40cef7fb5429` (clean tree, local == remote, image `classx-platform:verify-40cef7fb5429` healthy, `/api/health.commit` matched HEAD, v1.0.0). All gates from 2026-12-24 stand: full `npm test` 557/557, typecheck 0, `npm run check` ok (4/67/3079), coverage 0 warnings, build clean, e2e PASS (Chrome 56 / Edge 34 / Firefox 34). Remaining: Render live smoke retry (timeout/429), account-blocked Cloudflare/YouTube setup, browser/public smoke, out-of-scope connectors/OCR/vector DB/multimodal/multi-tenant work. GitHub push reported 2 Dependabot advisories (1 critical, 1 low).
2026-12-24 (answer composition + RAG lifecycle/planner): Fixed Non-Cooperation launch composition and CaO reaction selection in `server/lib/agentic-rag.js` (matched notes sections added to candidate pool; `reactionTypeConflict` filters wrong reaction types; near-duplicate sentence dedupe; `askShapeBonus` for cause/effect/type terms); tests in `tests/answer-benchmark.test.js`. Added in-memory RAG document lifecycle (`deleteDocument`/`upsertDocument` updating postings/df/avgdl/tombstones), deterministic `graphVersion`/`graphEdges`/`documents` stats in `server/lib/rag.js` + `rag-multimodel.js`, and opt-in OpenAI-compatible query planner `server/lib/rag-planner.js` wired into `runAgenticRag` with local fallback. Gates: `tests/answer-benchmark.test.js` + `tests/tutor-exam-questions.test.js` 13/13, `tests/rag-lifecycle.test.js` 1/1, `tests/rag-provider-planner.test.js` 2/2, targeted agentic suite 122/122, full `npm test` 557/557, typecheck 0, `npm run check` ok, `npm run coverage` 0 warnings, `npm run build` succeeded (max chunk `mermaid.core` 481.14 kB; no chunk >500 kB), `node scripts/e2e.mjs` PASS (Chrome 56 / Edge 34 / Firefox 34), docs/platform suite 30/30. Remaining: Render live smoke retry (429), account-blocked Cloudflare/YouTube setup, Docker parity (clean-tree/commit pending), browser/public smoke, out-of-scope connectors/OCR/vector DB/multimodal/multi-tenant work. New changes uncommitted (no commit/push yet, per repo sync protocol pending).
2026-12-22 (content alignment hard gate): `server/lib/agents/syllabus-align.js` now dedupes OKF/chapter topics by name, stems plural words, reads full concept prose, and maps single-topic chapters; `assessContentAlignment()` requires `topicCoverage === 1` and zero `uncoveredTopics`. `buildLearningAids()` computes alignment before generation, throws on gate failure, and returns `alignmentGate`; `scripts/check.mjs` fails on any uncovered topic across all 67 chapters; `web/src/types.ts` includes the gate shape. Gate: `tests/content-alignment-gate.test.js` 5/5; full `npm test` 548/548, typecheck 0, `npm run check` ok, `npm run build` succeeded (existing >500 kB warnings). New changes uncommitted (no commit/push yet, per repo sync protocol pending). Remaining in `INSTRUCTIONS.md §7x`: Render live smoke retry, production RAG layers, ops/account blockers, >500 kB chunks, single-tenant scope.
2026-12-22 (outcome evals + provider streaming + alignment metrics + ship): Synced Git/Docker/local: commits `6d429b4`, `46f5cd7`, `2ab9f99`, `e529794` pushed to `main` + mirror; full `npm test` 540/540, `npm run e2e` PASS, `npm run verify:sync:docker` PASS at `e529794408dd`; GitHub Pages HTTP 200; Render `/api/health` returned 429/timeout pending retry. Added `server/lib/agents/outcome-eval.js`: deterministic student/teacher/parent golden set over all 67 chapters (201 cases), drift floors 0.95, `/api/eval/outcome`, `/api/health.outcomeEval`; `tests/outcome-eval.test.js` 201/201 pass. Added `askTutor` provider SSE token streaming (`stream:true`, `onToken`, `choices[0].delta.content`) with deterministic fallback; `tests/provider-streaming.test.js` 1/1 with mock provider (no live key); `/api/tutor/stream` stays stage+answer for structured JSON layers. Added `topicCoverage`/`conceptCoverage`/`uncoveredTopics` to `syllabus-align.js` and `ragTelemetry.avgAlignmentCoverage`/`alignmentSamples`; types updated. Gates: outcome+platform+provider+telemetry 22/22, typecheck 0, check ok, build succeeded (existing >500 kB warnings). Remaining in `INSTRUCTIONS.md §7x`: Render retry, content alignment hard-gating, production RAG layers, ops/account blockers, >500 kB chunks, single-tenant scope.
2026-12-22 (guard parity + streaming + alignment summary): Fixed pre-existing regressions: `agentic-rag.js` now groups matched exam-answer steps to requested marks; `ANSWERABILITY_COVERAGE_THRESHOLD` raised to `0.6` in JS + Python grader (targeted 13/13 pass). Added `checkpoint-store.js` Redis-write-through persistence (`tests/checkpoint-store.test.js` 3/3), learning-aid validation gate (`response-guard.js`, 12/12), `retrieval.usedChunkIds` in `aid-answer.js`, and guard parity on `/api/learning-aids/ask` + `/ask/stream` (rate limit, moderation, quota, history-free cache, audit, 400/413/429/500). Added `summarizeTutorAlignment()` on `runAgenticRag()`/`/api/tutor`/`/api/rag/analyze`/fallback and `TutorAlignment` type. Added `/api/tutor/stream`; `api.learningAidsAskStream()` + `AidAskBox` stage chips, Stop/Retry, collapsible Evidence/Agent trace; service-worker cache bumped `classx-v4`. Live latest API smoke passed ask/tutor SSE stage+answer+done, alignment coverage, 413 length guard; headless Edge 390x844 Learning Aids ask had overflow 0, Evidence (8), no console errors. Gates: platform+guard 18/18, metadata 7/7, learning-aid/checkpoint suites 20/20, targeted regressions 13/13, typecheck 0, `npm run check` ok, `npm run build` succeeded (existing >500 kB warnings). Remaining: full `npm test`/`e2e`/Docker parity, provider-token streaming (no key), golden outcome evals, production RAG layers, commit/push (all work uncommitted, see `INSTRUCTIONS.md` §7x).
2026-12-21 (intelligent outcomes + localhost recovery): Added `server/lib/agents/outcome-synthesizer.js` (student/teacher/parent synthesized outcomes, full `evidence` separate from `answer`, `agentTrace`, concise polished `polishChapterOverview`); `aid-compose.js` no longer pastes retrieved text/secondary raw paragraphs; TL;DR/Chapter Overview/Learn From Scratch use polished orientation and Chapter Overview preserves raw `sourceSummary`; `types.ts` exposes optional `evidence`/`agentTrace`. Redirected old copy-paste tests to the stronger contract (`tests/learning-aids-no-limits.test.js`, `tests/learning-aids-compression.test.js`) and added `tests/learning-aids-intelligent-outcome.test.js`. Localhost:8787 was down because no API process was running; started `node server/index.js`, rebuilt stale `server/public` (`npm run build`), verified health/curriculum/chapter/learning-aids/ask/tutor APIs and headless Edge render on `/`, chapter, learning-aids and tutor with 0 console/page/HTTP errors. Gates: targeted suite 99/99, chapter matrix 201/201, typecheck 0, `npm run check` ok (4/67/3079), build succeeded (existing >500 kB chunk warnings). Pre-existing unrelated failures remain `tests/persona-eval.test.mjs` (x2) and `tests/tutor-mark-weight.test.js`. All work uncommitted; full `npm test`/`verify:sync:docker`/live deploy smoke pending (see `INSTRUCTIONS.md` §7v–§7w).
2026-12-15 (science experiments authored): Science Experiments aid upgraded from textbook filler (old builder said "Read the concept", "Perform the activity described in the textbook", generic materials) to real investigations. New `server/lib/agents/science-experiment-recipes.js` holds 33 authored Class X practicals across all 15 Science chapters (chemistry 5, physics 4, biology 6 chapters): aim, materials, 6 do/watch steps, observation table, expected result, ELI10, teacher answer + marking scheme, specific conclusion, real-life link, safety note, plus chapter/concept grounding. New `server/lib/agents/science-experiments.js` is the engine (branch map, keywords, pick ranking by relevance/duration/tier, clip window validated against video duration, safe `fallbackExperiments` for unscripted chapters). `server/lib/learning-aids.js` now takes `effectiveChapterId` and delegates to the engine. `web/src/screens/LearningAids.tsx` renders branch/difficulty badges, material chips, numbered action + "watch for" cues, observation table, expected result, ELI10, teacher worked answer with marking scheme, conclusion, real life, safety and a verified catalog video through `YouTubePlayer` (privacy-enhanced, click-to-play). Video ids are only chosen from the verified local catalog; none invented, no clip past a video's duration. Gates: `tests/science-experiments.test.js` 7/7 (branch coverage, no copy-paste filler, depth/table/marking completeness, unique ids, catalog-only video with valid clip, chapter-specific practicals, renderer contract), all learning-aid suites 40/40, harness 2144/2144, science grounding audit 0 suspicious/exit 0, full suite 492/493 (1 unrelated server-start timeout in `nav-la-video-regressions` passes alone), typecheck 0, `check` ok (4/67/3079), `build` clean.
2026-12-14 (persona/topic learning-aid lens + audit fixes): Completed the previously uncommitted, backend-only persona/topic layer. `sharedContext` now returns `allConcepts`/`focusConcepts` (RED test caught the drop); `personas.js` (student/teacher/parent) and `topics.js` (whole/syllabus/concept/weak) are wired through `server/index.js` (`?persona=`, `?topic=`, `?mode=weak`) → `api.ts` → `LearningAids.tsx` selectors + `whyItHelps`/`personaView`/`grounding` render (selectors hidden in static mock). Fixed Science/Social/English grounding-audit failures at source: default flowchart title `Logical Workflow`→`Logical Flowchart`, ELI `constitution` gloss `rulebook`→authored wording. Then evaluated all 32 skills against context and hardened them: `leadSentence()` bounds Big Picture hook/overview (no more concatenated-outcome run-ons), Big Picture summary de-duplicates outcomes and always carries a concept arc, and ELI `capSentence()` drops dangling connectors/em-dashes and always terminates a sentence. Evaluation itself tightened (`aid-eval.js`): bigpicture now requires a bounded hook, real summary, non-empty concept arc and prerequisites array; eli requires terminal punctuation and no dangling connector. Gates: `tests/learning-aids-persona-topic.test.js` 8/8 + new `tests/learning-aids-quality.test.js` 4/4 (RED-first), harness 2144/2144 with stricter checks across 67 chapters, full suite 486/486, typecheck 0, `check` ok (4/67/3079), `build` clean, all 4 grounding audits 0 suspicious/exit 0.
2026-12-11 (32 agent skills): Learning Aids rebuilt as 32 independent agent skills inside the existing Learning Aids section (no new page): `server/lib/agents/registry.js` declares goal/reasoning/inputs/output-schema/handoffs per skill and is the catalog source of truth; `context.js` builds the shared foundation context (curriculum structure + proficiency/history from progress, guest defaults); new `eli.js` (deterministic levels 5/10/15/18: sentence caps, jargon replace/gloss, metrics), `flashcards.js` (basic/cloze/reverse), `mermaid.js` (mindmap/flowchart/concept-relation/diagram sources) and `quizmodes.js` (true/false + fill-blank derivations) agents; existing builders enriched additively to spec schemas (structured TLDR/BigPicture/ChapterOverview/Recap, why-it-matters exam field, exam-note kinds/frequency, concept relations with labels, cross-subject connections, 4-level LearningPath with real completion from context, TutorMode socratic prompts/gaps, QuizMe 4 modes + adaptive target). Route personalizes via `resolveUserId` + `getProgress` (optional `?userId=`); `/ids` returns `agentSpecs`. UI: `MermaidBlock` (lazy mermaid, strict + sanitized SVG, fallback), `FlashcardDeck` (flip + mode Segmented, reuses Library CSS), `QuizMeRunner` (mode tabs, checked answers with explanations, scenario reveal, adaptive badge), `EliViewer` (level pills, proficiency default) — all mounted only on card expand in the existing screen; counts dynamic; teacher-step shortcut/hook renderer bug fixed. Council-reviewed (3 parallel investigators: architecture mapping, spec audit, UI/bundle) and folded into the ongoing Learning Aids task. Gates: `tests/learning-aids-agents.test.js` 9/9 RED-first, mock regression updated 30→32, full suite 465/465, typecheck 0, `npm run check` ok, `npm run e2e` PASS (Chrome 56 / Edge 34 / Firefox 34), browser-probed API mode (Mermaid SVG, ELI pills, flashcard flip, QuizMe check/feedback) + GitHub-Pages static build (badge `32 / 32 READY`). `mermaid` added as lazy chunk (679 kB / 166 kB gzip, loads only on visual-aid expand); originality guardrail now skips generated `server/public` bundle (vendor minified chunks false-tripped brand patterns; authored sources under `web/src` still fully scanned). Committed and pushed in `8388734`.
2026-12-11 (Nav/Learning-Aids/YouTube regressions): Root causes fixed — (1) `/api/learning-aids/group/:group` shadowed by `/:subjectId/:chapterId` (routes reordered); mock/static Learning Aids was a 5-aid stub, now serves the real 30-aid catalog (generated per-chapter payloads via `scripts/build-static.mjs` + lesson-derived fallback) and the ids/group endpoints match the server catalog. (2) Back-nav blank pages: production served `index.html` with `Cache-Control: public, max-age=604800` and the SPA fallback returned HTML for missing `.js` chunks, so a stale tab's lazy import died with no ErrorBoundary — index is now `no-cache`, asset misses 404 JSON, `App.tsx` has a chunk-load boundary that reloads once, SW is `classx-v3` with scope-relative fallback, and `favicon.svg` added (the old fallback masked its absence). (3) `api.ts` auto-mock persisted `localStorage classx_mock_mode=true` after one transient failure, pinning students in stub data — now session-only. (4) `mockApi` glob loaders used a `typeof import.meta.glob` guard that survives Vite builds and discards the map in browsers (`.json` MIME failures) — direct call in try/catch now, fixing static lesson + learning-aid loads. (5) YouTube facade gated on the validation round-trip put the play button seconds behind oEmbed; facade now renders immediately (validation in background, blocked verdict swaps it out pre-play) and the IFrame API warms via IntersectionObserver as well as hover/focus. Gates: `tests/nav-la-video-regressions.test.js` 9/9 (RED first), full suite 456/456, typecheck 0, `npm run check` ok, `npm run e2e` PASS (Chrome 56 / Edge 34 / Firefox 34), browser-probed API mode + GitHub-Pages static build (LA 30/30, back-nav, stale-chunk recovery, video facade). Committed and pushed in `8388734`.
2026-12-09 (Defect fixes D1–D5): Owner-reported basics fixed in order. Root cause for stale UI (nav links visible, Notes tab missing): service-worker cache `classx-v1` never bumped + cache-first navigations served the old shell forever — bumped to `classx-v2` with network-first navigations. Learning aids API was already real (30/30); UI now auto-expands TL;DR and shows content previews on collapsed cards. Tutor prompts are chapter-aware (topics/outcomes) with explicit NCERT textbook context line. Dashboard gained the plain-language "How to use ClassX" guide (mirrored in INSTRUCTIONS §16). Gates: `tests/defect-fixes.test.js` 6/6, typecheck 0, full suite 447/447. OKF/RAG nav entries stay hidden; routes remain direct-URL only per owner decision.
2026-12-09 (Post-Phase-7: Recall@K drift + notes indexing + admin traces): Persona-eval harness now reports chapter Recall@1/@4 (real golden set: **1.0 / 1.0, pass 14/14**) with drift floors (passRate/recallAt4 ≥ 0.9) failing `ok` on breach. Lesson `notes` sections, `formula_sheet` rows and `exam_questions` are now indexed RAG chunks (7596 total; curriculum 5802) with answerability coverage measured on core chunks only so refusals stay honest. Per-query trace ring (hashed keys only, cap 100) wired into every tutor exit and exposed via admin-gated `GET /api/admin/traces` (live smoke: guest 401, ok + cache-hit outcomes, no raw text). Gates: recall/notes/trace RED→GREEN, full suite 441/441.
2026-12-09 (Blueprint + Assertion-Reason + Geometry unit): Fixed Geometry unit assignment in sync (exact-name match; triangles/circles/constructions = Geometry 15). Bank now includes notes exam_questions (dedupe-upgrade of marks/steps) + 60 authored Assertion-Reason items (Maths/Science, `questionType:'assertion-reason'`) + 22 authored SST 4-mark source-based items: 3079 questions (1655 MCQ, 1424 subjective). `EXAM_BLUEPRINTS` in `server/lib/practice.js` implements official 2026-27 papers (Maths 38Q, Science 39Q, SST 38Q+map, English Reading20/Writing+Grammar20/Literature40, all 80 marks) used when no custom counts are passed; MockTests `full` mode requests it. Shortfalls are recorded in `blueprintShortfalls`, never invented. Gates: `tests/exam-blueprint.test.js` 5/5 (RED first), full suite 437/437, typecheck 0, check ok (3079).
2026-12-09 (Answer-quality benchmark + fallback fixes, original answers only): Benchmarked own tutor against matched NCERT exercise questions (Maths HCF/square-proof, Science autotrophic/respiration, Social Non-Cooperation dates, English formal letter) — baseline failed: verbatim exercise steps never emitted, wrong-number exercise could win, authored match required explicit marks, worked steps read wrong field, flowchart garble, multi-part questions parsed as 1-markers, neighbouring-concept hijack, square-proof missing from corpus. Fixed in `server/lib/agentic-rag.js` (exercise verbatim emission grouped to target marks with SI merged into last step, distinctive-term + shared-word guards on all fuzzy tiers, title-boosted concept pick, ranked pool with concept bonuses and question-sentence exclusion, multi-part mark floors) and added the missing square-proof problem to `source/lessons/mathematics/real-numbers.json` + sync (2765 questions, 6772 chunks). New harness `tests/answer-benchmark.test.js` 6/6 (RED first); full suite 431/431. Deployed-corpus catch: Render (no textbook bundle) ranked square-proof sentences over the HCF exercise (numbers-tier threshold was corpus-weighted) — lowered to ≥2 with distinctive/shared guards kept and a chunk-free regression case added (7/7 benchmark, suite 432/432). No third-party answer text is used anywhere; expectations are own value-point keywords.
2026-12-09 (Redis L2 tutor cache): `initRedis()` was never called before (dead path, memory-only always). Shipped `createHybridTutorCache` (L1 memory always, L2 Redis `setEx` 300s when ready, promotion, silent degrade + error count) wired in `server/index.js` with fire-and-forget `initRedis` only when `REDIS_URL` set. Compose gains internal-only `redis:7-alpine` (appendonly volume, healthcheck, no published port). Proven live with two instances sharing one Redis: second instance (empty L1) answered from L2 in 0.14s vs 2.35s compute. Render free tier runs memory-only until a Redis instance is provisioned via `REDIS_URL`. Gates: hybrid tests RED→GREEN (10/10 guard suite), full suite 425/425, compose valid.
2026-12-09 (Latency + validate-twice + harness): Docker cleanup (6 orphan/exited duplicate containers + 2 stale verify images removed; running stacks untouched). Baseline fresh instance: cold search 15.1s, warm search ~0.5s, warm tutor ~2–3s, repeat tutor 3.08s. Shipped `server/lib/response-guard.js` (`validateTutorResponse` citation-subset + layers/blocked coherence, `applyValidationGate` withholding failures as ok:false, 60s tutor cache) wired into `/api/tutor` + `/api/rag/analyze` with audit on gate denial and cache/quota counters on `/api/admin/status`; background RAG warmup 2s after listen (`RAG_WARMUP=false` opts out). Measured after: first search 0.62s (index pre-built, no 15s cold hit), first tutor 2.41s (provider-bound in this env), cached repeat 37ms. Honest bound: millisecond guarantees apply to warm grounded/cache paths; first-time provider LLM answers remain network-bound. Gates: `tests/response-guard.test.js` 7/7 (RED first), full suite 422/422.
2026-12-09 (Docker verify fix + global/security audit): Docker was available all along — `docker run -d` hangs at container start on this host (`Created` state) while create+start works; `scripts/sync-verify.mjs` switched to create+start and `verify:sync:docker` PASS at HEAD. Global access already live without Cloudflare (Render API+SPA deep links 200; GitHub Pages root 200, deep links boot via 404.html fallback); nginx is only the local/VPS reverse proxy, Cloudflare (Pages/proxy/Tunnel) optional and owner-credential-gated. `npm audit` 0; compose API port bound to `127.0.0.1` (no bypass of nginx entry). Details in `INSTRUCTIONS.md` §7i item 5 + §15.5.
2026-12-09 (Ship 2: English lessons + static parity + e2e): Commits `4cb4c04` (English lessons), `3b93d9e` (static parity), `9f1d97f` (docs). Local Docker verify at `9f1d97f` BLOCKED by daemon fault (build exported, container creation hangs in `Created`; earlier PASS at `c4e1e5f` stands). Pushed `main` + mirror (0/0); Render MATCH first poll at `9f1d97f3a3429fd813522f12f793b3430a818b66` (67 authored, 2764 questions); Pages 200; deployed English chapter API serves concepts/notes/related. Remaining: Cloudflare secrets/DNS + YouTube Studio allowlist (account-side only).
2026-12-09 (Browser QA): `npm run e2e` PASS — Chrome 56 / Edge 34 / Firefox 34 checks on isolated :8799 (67 chapters / 2764 questions), incl. mobile overflow, with per-chapter lesson chunks in the production build.
2026-12-09 (Static-mock lesson parity): `web/src/services/mockApi.ts` lazy-loads real generated curriculum + per-chapter lessons (`import.meta.glob` over `server/data/lessons/**/*.json`, 67 build chunks; Node fallback via file-URL import) for chapter detail — static builds now serve real lessons/notes/graphs/related for all subjects, embedded mini-dataset only as fallback. Gates: `tests/mock-api.test.js` 3b RED→GREEN, mock suites 46/46, typecheck 0, build clean (no dynamic-import warning, no chunk >500 kB).
2026-12-09 (English full lessons 15/15): Authored `source/lessons/english/<chapter>.json` for all 15 English skill chapters (4 concepts from notes sections, 3 worked examples, 7 exercise problems, 6 quizzes, misconceptions, concept/mind maps each), superseding notes-only packs. Shape now **67 full / 0 starter / 0 maps, 2764 questions (1595 MCQ + 1169 subjective)**; `npm run sync` + `npm run coverage` regenerates (0 warnings); `tests/coverage.test.js` deliberately updated 52/0/15 → 67/0/0 (RED first). Local RAG chunks 6771 (4977 curriculum + 1780 textbook + 14 supplements); Render will index 4991. Gates: coverage+notes-schema green, `npm run check` ok.
2026-12-09 (Ship: notes/UI/YouTube/hub halves + Phase 7 + cold-start): Committed dirty tree in batches (`323b245` content 118 files, `ffce8ab` ui, `f455908` perf video/hub, `197d4d2` security Phase 7 + cold-start, `c4e1e5f` docs + follow-up docs commit). `npm run verify:sync:docker` PASS (image `verify-c4e1e5fc2e3f` healthy, commit == HEAD). Pushed `main` + mirror `Siri_ClassX-Platform` (0/0). Render smoke MATCH first poll: `/api/health` ok, commit `c4e1e5fc2e3fa64607400a9e639532559e06b763`, 67 chapters/52 authored. Full inventory + remaining guide in `INSTRUCTIONS.md` §7i.
2026-12-09 (Phase 7 control plane + cold-start gate): Phase 7 completed owner-directed — `server/lib/control-plane.js` (RBAC guest/user/admin via stored role or `ADMIN_USER_IDS`, access matrix, per-identity tutor quota `TUTOR_QUOTA_PER_DAY` with hashed-IP guests, narrow profanity moderation, capped audit/retention) wired into `server/index.js` (role on auth responses, admin-only `/api/admin/status` + `/api/admin/audit`, moderation 400 + quota 429 on tutor, moderation on analyze); env in `.env.production.example`. Cold-start gate completed next: chapter `related` from curriculum neighbours instead of `getIndex().similar()` (fresh instance first chapter GET 20.34s → 0.023s, RAG index unbuilt after GET; `available.notes` reflects actual notes). Dirty-tree inventory (75 entries/138 files, commit batches A–D) recorded in `INSTRUCTIONS.md` §7i — complete and gate-green, pending commit/push/Docker/Render. Gates: `tests/control-plane.test.js` 6/6, `npm test` 414/414, typecheck 0, check ok, build clean, live HTTP smoke (401/403/200 admin matrix, moderation, quota, audit sequence).
2026-12-09 (Knowledge-hub halves + session guide): Split single 984 kB `web/src/data/knowledge-hub.json` (768 kB chunk) into `knowledge-hub-a.json` (mathematics + social-science, 37 hubs, 478.63 kB chunk) and `knowledge-hub-b.json` (science + english, 30 hubs, 302.88 kB chunk) via `scripts/build-knowledge-hub.mjs`; `mockApi.ts` lazy-loads only the requested subject's half. Overlap = shared manifest (generatedAt/count/subjects index) in both halves, hub data disjoint — no-loss proven by `tests/knowledge-hub-halves.test.js` (union = 67 keys, zero duplicates, each half < 500 kB). No build chunk over 500 kB now. Session guide (completed / pending-commit / remaining) in `INSTRUCTIONS.md` §7i. Gates: `npm test` 408/408, typecheck 0, build clean.
2026-12-09 (YouTube latency optimization): `web/src/components/YouTubePlayer.tsx` is now click-to-play — thumbnail facade (no player/video bytes until intent), IFrame API warmup on hover/focus, preconnects in `web/index.html` (youtube-nocookie/youtube/i/s.ytimg), config+validation caches so repeat navigation is instant, `autoplay` on activation (standard + education, via `buildEmbedUrl({autoplay})` in `web/src/lib/youtube.ts`), and a Buffering overlay from YT state (`onReady`→playVideo, state 3→buffering). Educational-use comment added in `YouTubePlayer.tsx`/`server/lib/youtube.js` plus a visible no-monetary-benefit line under the player; stale "YouTube Data API" copy in `VideoLesson.tsx` corrected to oEmbed. Gates: `tests/youtube.test.js` 14/14 (new autoplay test), `npm test` 405/405, `npm run typecheck` 0, `npm run build` clean, live smoke on :8791 (health, English/Maths/Science chapter notes payloads).
2026-12-09 (Notes for every subject/lesson + nav hide): Authored Mathematics notes packs (15) in `source/notes/mathematics/**` grounded in real lesson exercises (mark bands 1/2/3/3/4/5, formula-selection sections) and English notes-only packs (15) in `source/notes/english/**`; `scripts/sync-content.mjs` attaches notes-only packs for chapters without lessons (shape unchanged 52/0/15, 2569 questions); `web/src/screens/Chapter.tsx` notes-only handling (`hasLessonBody`) enables the Notes tab on all 67 chapters; removed OKF Metadata + RAG Search from `Layout.tsx` nav (routes kept). Gates: `notes-schema` green (67 packs), `npm test` 404/404, `npm run typecheck` 0, `npm run check` ok, `npm run build` clean, `npm run verify:sync` PASS (pending commit). Remaining: full English lessons (backlog), cold-start e2e gate, static-mock lesson parity (pre-existing: only real-numbers).
2026-12-09 (Notes completion — Science 15/15 + Social Science 22/22): Finished uncommitted notes packs in `source/notes/{science,social}/**` (6 remaining Science + 22 Social Science chapters); expanded 24 under-90-word sections in `consumer-rights`, `development`, `globalisation-and-the-indian-economy`, `money-and-credit`, `outcomes-of-democracy`, `sectors-of-the-indian-economy` after RED `tests/notes-schema.test.js` failure on `consumer-rights`; removed stale `fix-*.cjs` scripts; `npm run sync` regenerated lessons for 28 chapters (idempotent). Gates: `notes-schema` green, `npm test` 404/404, `npm run typecheck` 0, `npm run check` (4/67/2569 + 14 packs), `npm run build` clean, `npm run verify:sync` PASS (pending commit). Remaining §8.7: English authoring (0/15), cold-start e2e gate.
2026-12-09 (B6 Citation Alignment — Iteration 2): Resolved edge-case and fallback citation alignment defects across `server/lib/agentic-rag.js` (removed `: okfChunks` fallback when `gradeResult.passed_chunks` is empty; fixed `score === 0` falsy coercion), `web/src/components/StudyWorkspace.tsx` (included `response` in `fallbackCitations` `useMemo` deps), `web/src/services/mockApi.ts` (added `retrieval.usedChunkIds` and SHA-256 provenance on `/api/tutor` & `/api/rag/analyze`), `server/lib/ai.js` + `server/index.js` (aligned `askTutor` and `/api/tutor` catch fallback `sources` with `retrieval.usedChunkIds`), and `tests/verification.test.mjs` (`90000`ms CLI timeouts matching `verify-rag.mjs`), plus `tests/test_agentic_rag.py` exercising real `_maybe_llm_synthesize_with_used`. Gates: `npm test` 404/404, `pytest` 29/29, `npm run typecheck` (0 errors), `npm run check` (4/67/2569 + 14 packs), `npm run build` clean, `npm run verify:sync` + `npm run verify:sync:docker` (Docker image `classx-platform:verify-ce23fd4` healthy, commit `ce23fd431bcc` == HEAD, v1.0.0).
2026-12-08 (notes pipeline + tutor mark-weighting + concept backfill): Delivered the A+B content feature. (A) 6-concept backfill for the 4 Science lessons that had bare stubs (`biology`, `chemistry`, `control-and-coordination`, `how-do-organisms-reproduce`). (B) New `source/notes/<subject>/<chapter>.json` packs merged by `readNotes()` in `scripts/sync-content.mjs`; `web/src/types.ts` + `web/src/screens/Chapter.tsx` add a Notes tab (overview, sections, formula sheet, mark-weighted exam Q&A); `server/lib/agentic-rag.js` adds `MARK_VERB_RULES`/`parseTargetMarks`, proportional board answers, numerical-only SI conclusion, and authored `exam_questions` matching; `server/lib/learning-aids.js` reads `real_life_example` (was `real_life_application`) and grounds cause/effect, memory hooks, and exam notes. 9/15 Science chapters ship notes (all 5 Chemistry + 4 Biology). Tests: `tests/notes-schema.test.js`, `tests/tutor-mark-weight.test.js`, `tests/tutor-exam-questions.test.js`, `tests/learning-aids-value.test.js`. Gates: `npm test` 399/399, `npm run typecheck`, `npm run check` (4/67/2569 + 14 packs), `npm run build`. `npm run sync` regenerated `server/data/**` (reconciled drift: source_references book titles NCERT→Arihant/RD Sharma/RS Aggarwal). Remaining: 6 Science, 22 Social Science, 15 English notes packs; cold-start chapter e2e still open (INSTRUCTIONS.md §8.7). See `INSTRUCTIONS.md` §8.7 + §15.5.
2026-12-08 (Phase 4 planner + capped graph traversal): `analyzeQuery` now returns `plan { intent, chapters, needsGraph }`; `server/lib/rag.js` adds `expandGraphChapters(subjectId, chapterIds, maxNeighbors=2)` (same-unit neighbours, deduped, capped) and `HybridIndex.search` accepts a `chapters` scope; `rag-multimodel.js` forwards it; `runAgenticRag` broadens retrieval only when `needsGraph` and expansion yields >1 chapter. Tests: `tests/phase4-planner.test.js` (4 cases). Gates: `npm test` 389/389, `npm run typecheck`, `npm run check` (4/67/2569 + 14 packs). Commit `b4dcacd` pushed to `main` and `Siri_ClassX-Platform`. Docker parity, Render smoke, and e2e were not run for this slice.
2026-12-08 (docs reconciled to HEAD `c00fc63`, docs-only): Reconciled capability docs with code shipped after the previous entry. `59dd9d8` adds the post-generation claim verifier (`server/lib/grounding-verifier.js`, `tests/grounding-verifier.test.js`) and RAG telemetry (`server/lib/rag-telemetry.js`, `tests/rag-telemetry.test.js`, surfaced as `/api/health.ragTelemetry`); `c3307d4` dedupes shared UI/logic and adds a11y landmarks; `c00fc63` pins the Docker base digest, adds OCI labels, and hardens containers. Updated Layer 7, Observability, and Alignment-verdict rows here; phase status moved in `INSTRUCTIONS.md` §8.5/§10/§15.5. Source behaviour unchanged; gates were not re-run for this read-only docs reconcile, so do not read this entry as gate or Docker/Render parity proof.
2026-12-04 (Docker parity + Render smoke): Pushed `21fc749`; `npm run verify:sync:docker` all PASS (`classx-platform:verify-21fc7496f878` healthy, commit `21fc7496f878`, version 1.0.0). Render `https://classx-platform.onrender.com/api/health` and `/` return 200 at commit `21fc7496f878`; `POST /api/rag/analyze` returns `graderVerdict=PASS` with 3 sources, and health reports 4391 chunks (4377 curriculum + 14 supplements; the gitignored textbook OKF bundle is not deployed). Remaining gaps: Phase 4/5/6 partial, Cloudflare secrets/DNS, full browser QA.
2026-12-04 (B8 corpus expansion): Added `source/supplements/{teacher,dsc,upsc,english}.json` with 14 authored packs (teacher 3, DSC 3, UPSC 3, English 5). `scripts/sync-content.mjs` now exports `buildSupplementIndex(curriculum)`, validates audience/exam/chapter/text, and writes deterministic `server/data/supplements.json`. `server/lib/rag.js` indexes packs as `supplement` chunks (6171 total); `backend/rag/grader.py` loads the same packs and maps `teacher→CBSE_SQP`, `dsc/upsc→NCERT_EXEMPLAR`, `english→NCERT_TEXTBOOK`. `scripts/check.mjs` validates the packs. Tests: `tests/corpus-expansion.test.js` (4 cases) + Python B8 case, 375 JS / 28 Python. Idempotent `npm run sync` produces the same supplements hash. Gates: `npm test` 375/375, `npm run typecheck`, `npm run check` (4/67/2569 + 14 packs), `verification.test.mjs` 22/22, `npm run verify` green (Chrome/Edge/Firefox e2e). Also fixed 15px mock-rail mobile overflow via `minmax(0,1fr)` + `min-width:0` in `web/src/responsive.css`. Next canonical step: §15.2 step 11 Docker parity (blocked by uncommitted tree).
2026-12-03 (B7 inline visual composition): `buildAnswerVisual` in `server/lib/agentic-rag.js` selects a renderable lesson visualization, else a concept-map fragment, else a worked-step visual; grounded answers now return `visualAid` plus an `Inline Visual` section and the verified video clip. `VisualBlock` renders `concept_map` through `ConceptMap` and `step_visual` as numbered steps; `StudyWorkspace` displays it under the active answer layer. Tests: `tests/agentic-rag-visual.test.mjs` (4 cases). Gates: `npm test` 371/371, `npm run typecheck`, `npm run check` (4/67/2569). Next canonical step: B8 corpus expansion (§15.2 step 10).
2026-12-03 (B9 persona golden set): `server/lib/persona-eval.js` defines 14 cases across student/teacher/parent/DSC/UPSC, checking chapter hits, answerability refusals, depth floors, and first-layer order. `tests/persona-eval.test.mjs` gates it; `GET /api/eval/persona` returns cached metrics and `/api/health` exposes `personaEval`. Gates: `npm test` 367/367, `npm run typecheck`, `npm run check` (4/67/2569). Next canonical step: B7 inline visual composition (§15.2 step 9).
2026-12-03 (B5 retrieval relax): `server/lib/rag.js` no longer hard-drops non-lexical chunks; lexical overlap is a boost and vector-only chunks need similarity ≥ `0.27`. Per-chapter caps are `maxPerChapter` / `maxTextbookPerChapter` (defaults 3/1). Synonym expansion adds `slope` / `gradient` / `steepness` and matches stem-prefixed keys. Tests: `tests/retrieval-relax.test.js` (2 cases). Also refactored `server/lib/rag-multimodel.js` to share one timed JSON POST helper. Gates: `npm test` 365/365, `npm run typecheck`, `npm run check` (4/67/2569). Next canonical step: B9 golden-set eval (§15.2 step 8).
2026-12-03 (B4 real embeddings + rerank): `server/lib/rag-multimodel.js` now resolves `RAG_EMBEDDING_PROVIDER` per search and calls an OpenAI-compatible `/embeddings` endpoint for `openai` with batching, timeout, and local hashed-vector fallback. `RAG_RERANK_PROVIDER` calls a Cohere/Jina-compatible `/rerank` endpoint with embedding/lexical fallback. `hyde_passage` is embedded with the query, and `search()` is async across `server/index.js`, `server/lib/ai.js`, and `server/lib/agentic-rag.js`. Tests: `tests/rag-multimodel-provider.test.js` (4 cases: batching/non-local output, failure fallback, HyDE + endpoint call, rerank provider + fallback). Gates: `npm test` 363/363, `npm run typecheck`, `npm run check` (4/67/2569). Next canonical step: B5 retrieval relax (§15.2 step 7).
2026-12-03 (B10 persona depth floor): Added `PERSONA_DEPTH_FLOORS` and `ELI5_DEPTH_FLOOR` to `backend/rag/synthesizer.py`; `validate_answer_layers(..., persona=...)` now rejects answers below the role's minimum words and worked steps (student 80/1, teacher 120/2, parent 40/0, aspirant 100/2, ELI5 40/0). The LLM synthesis path validates against the active persona before accepting output, falling back to deterministic synthesis when shallow. Tests: `tests/test_agentic_rag.py` +3 B10 cases, 27/27 green. Next canonical step: B4 real embeddings + rerank (§15.2 step 6).
2026-12-03 (B3 answerability gate): Added coverage-based answerability refusal to JS (`assessAnswerability` in `server/lib/agentic-rag.js`) and Python (`assess_answerability` in `backend/rag/grader.py`; `answerability` on `AgentState`; gates in `synthesizer.py` and `run_pipeline`). Low-evidence answers now return `ok:false`, `answerLayers:null`, `usedChunks:[]`, `graderVerdict=INSUFFICIENT_EVIDENCE`, nearest grounded concept, and explicit missing topics instead of a thin four-layer answer. Threshold is `0.5` coverage. Tests: `tests/agentic-rag-answerability.test.js` (2) + `test_b3_run_pipeline_refuses_low_evidence`. Fixed Python worker JSON to `ensure_ascii=True` (Windows cp1252 crash on Unicode primes) and made the worker citation test deterministic with `CLASSX_OFFLINE_MODE=1`. Gates: `npm test` 359/359, `tests/test_agentic_rag.py` 24/24, `npm run typecheck`, `npm run check` (4/67/2569). Next canonical step: B10 depth floor (§15.2 step 5).
2026-11-27 (B6 citation alignment): Aligned `sources` with active-pipeline used chunks (`sources.map(s => s.chunkId) ⊆ retrieval.usedChunkIds`) across Python LangGraph (`backend/rag/{schema,grader,synthesizer,graph}.py`), JS (`server/lib/agentic-rag.js`), and React (`web/src/types.ts`, `web/src/components/StudyWorkspace.tsx`). Python `grader.py` now extracts printed book `page` (`pdf_page`, `book`); `buildSupplementalLessonChunks()` emits full `Citation` + SHA-256 provenance; `StudyWorkspace.tsx` no longer fabricates `page: 1` when `response.sources` is `[]`. New `tests/agentic-rag-citations.test.js` (7 cases) + `tests/test_agentic_rag.py` (+3 cases, 23/23 green). Next canonical step: B3 answerability gate (§15.2 step 3).
2026-11-26 (B2 persona composer): Added `server/lib/persona-composer.js` with per-role section shapes and per-depth directives; `buildAnswerPlan()` now returns `composition`. New `tests/persona-composer.test.js` (8 cases). Gate: agentic suite 76/76 green, `node --check` clean. Next canonical step: B3 answerability gate (§15.2 step 3).
2026-11-24 (OKF v0.2 textbook RAG): Added `scripts/ingest-textbooks.py` (PyMuPDF, offline) which extracts 49 CBSE Class X NCERT chapters (Maths 14, Science 13, Social Science 22) into an OKF v0.2 bundle at `server/data/okf-textbooks/` (gitignored) plus a committed `source/textbooks/manifest.json` (sha256, pages). Added `server/lib/textbook-okf.js` and indexed 1780 page-anchored textbook chunks into the hybrid RAG; citations now carry `page`, `pdfPage`, `book`. Added `backend/rag/ingest_okf.py` (FAISS, 2538 chunks) and fixed `rerank.py` paths. New `npm run sync:textbooks` / `npm run sync:backend-rag`; `tests/textbook-rag.test.js`. Gates: `npm run typecheck`, `npm run check` (4/67/2569), `npm test` (170/170). Tutor multimodel retrieval now propagates `page`; citation cards show `p. N`; `generatedAt` derives from source PDF mtimes so re-runs are deterministic. Backend smoke: `rerank.py` returns textbook pages for the laws of reflection.
2026-11-24 (deployment sync + docs audit): `.github/workflows/deploy.yml` is the only deploy workflow; the standalone GitHub Pages and Cloudflare workflow files remain deleted. `docs/DEPLOYMENT.md` now references only `deploy.yml`, records the current GitHub Pages/Render/Cloudflare/Docker status, and the workflow/docs test asserts the deleted workflow files cannot reappear in the guide. Fixed the GitHub Pages artifact mismatch by upgrading to `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, and `actions/deploy-pages@v5`; the `d0246f3` run deployed successfully. Fixed Render's `commit: "dev"` by preferring `RENDER_GIT_COMMIT` over the Docker `GIT_SHA` default in `server/lib/runtime-info.js`; `/api/health.commit` now returns `d0246f3bdba498d792fd405fa17a0ac1c1e3a231`. `INSTRUCTIONS.md` pending items were reconciled: duplicate CI is complete, permanent public access is covered by GitHub Pages + Render, while Cloudflare secrets/DNS, Docker parity, and browser QA remain incomplete. Live checks: `https://usp1904.github.io/classx-platform/` HTTP 200 and `https://classx-platform.onrender.com/api/health` HTTP 200. Docker daemon unavailable locally, so `npm run verify:sync:docker` was not run. `npm run typecheck`, `npm run check`, `npm test` (166/166), and `npm run build:static` are the gates for this pass.
2026-11-23 (keyless YouTube education embeds): Removed the Google API key path. `server/lib/youtube.js` now uses the public oEmbed endpoint (5s timeout, 10-minute cache) for existence/title/author and degrades to `validation-unavailable` on network failure; 401/403/404 blocks as `not-found`. `GET /api/youtube/search` is backed by `searchCatalog()` over the curated, safety-filtered `video-catalog.json` (deduped, max 25, 120-char input cap). `web/src/components/YouTubePlayer.tsx` keeps the privacy-enhanced `youtube-nocookie.com` IFrame player, mapped 150/153/101/100/2 fallbacks, seek support, and opt-in Education mode. `YOUTUBE_API_KEY` is gone from env examples and `render.yaml`; only `YOUTUBE_ORIGIN` and the optional Education base/token remain. `npm run typecheck`, `npm run check` (4/67/2569), `npm test`, `npm run build`, and `npm run build:static` pass. Remaining: set `YOUTUBE_ORIGIN`, allow production domains in YouTube Studio for 150/153, and run browser QA.
2026-11-23 (performance split + durable Cloudflare access): `App.tsx` lazy-loads all 18 screens; `mockApi.ts` dynamically imports `knowledge-hub.json` and `video-catalog.json` with chunk caching and now serves the hub in static mode; `vite.config.ts` splits React/Router/Lucide vendors and keeps KaTeX inside the lazy `RichText` chunk; unused HTMX CDN script removed. Added `scripts/cloudflare-setup.mjs` (`npm run setup:cloudflare`) plus a CI step that ensures the Pages project, creates/repairs a proxied CNAME, attaches a custom domain, and verifies HTTPS; `docs/DEPLOYMENT.md` documents the stable `pages.dev` URL. `npm run typecheck`, `npm run check`, `npm test` (151/151), and both static builds pass. Initial JS ~319 kB raw / ~97 kB gzip (was 764.57 kB / 221.75 kB); `knowledge-hub` stays a lazy 764.57 kB chunk. Remaining: Cloudflare secrets/zone must be added on the account side before `classx-platform.pages.dev` resolves.
2026-11-23 (light default + app-wide theme): Added `web/src/lib/theme.tsx` as the single theme source (default light, `<html>`-level `data-theme`, cross-tab `storage` sync, `theme-color` updates), wrapped routes in `ThemeProvider`, and switched `Layout.tsx` to `useTheme()`. `web/index.html` now applies the stored theme before paint (light default, no dark flash); manifest uses light colors; `.text-muted`/`.text-dim`/`.bg-canvas`/`.border-border` read theme variables. Fixed JSON import attributes so Node 26 can load `mockApi.ts`. `npm run typecheck` (0 errors), `npm run check` (4 subjects, 67 chapters, 2569 questions), `npm test` (full suite green), `npm run build` clean; JS bundle 764.57 kB (includes the knowledge-hub JSON payload, crosses the 750 kB review line).
2026-11-20 (UI/UX Redesign & Broken Screen Fixes): Modern Neumorphic + Glassmorphic UI redesign across styles.css, dashboard.css, courses-chapter.css, practice-mock.css, tutor-planner.css, and progress-library.css. Fixed broken screens: Learning Aids (server payload restoration, accordion views, category filters, solved examples, experiment breakdown), Gamification (Award icon collision fix, ProgressRing, cohort leaderboard, async route fix), Concept Maps (replaced Tailwind class names in SVG stroke/fill with valid hex/rgba colors, added node inspector and subject/chapter dropdowns), and Video Lessons (curriculum-wide chapter switcher, 16:9 theater embed, 10s skip, XP rewards, fallback masterclass payloads). Increased Docker health poll limit to 90s in scripts/sync-verify.mjs. typecheck (0 errors), check (4 subjects, 67 chapters, 2569 questions), npm test (22/22 pass), npm run build (672 kB JS) green.
2026-11-19 (UI + pipeline mapping): Restored guest-first practice/exam/progress access (the SPA defaults to `guest`; anonymous callers cannot read other users' progress). Fixed 64px mobile overflow on `.chapter-quick-actions` and stabilized two E2E flakiness sources (exact Practice link, drawer detach wait). Added the RAG target-vs-current capability matrix and the phase runbook (`INSTRUCTIONS.md` section 9). E2E green: Chrome 56, Edge 34, Firefox 34; `npm test` 22/22; live Render asset parity checked.
2026-11-19 (security pass): Moved the OpenRouter key out of the Windows user environment into gitignored `.secrets`; verified no key in working tree or Git history. Removed unused Qdrant/connect-redis dependencies (`npm audit`: 0 vulnerabilities), fixed the `bcryptjs` CommonJS import that crashed register/login, added a TTL memory fallback to `session-store.js`, wrapped async Express 4 handlers, made CORS opt-in, added security headers, auth rate limiting, `trust proxy`, and a rootless Docker runtime. `.dockerignore`/`.gitignore` exclude `.secrets`; `verify:sync` scans tracked files for key patterns and requires `.secrets.example`. `typecheck`, `check`, `npm test` (22/22), `build`, auth smoke (register/login/logout/me with `sessionStore=memory`), and rate limiting (20 ok then 429) green.
2026-11-19: Sync hardening pass on `main` @ `b59ff2b`. Fixed RAG `splitIntoChunks`/`search` infinite loops (tutor tests previously hung), async practice/exam/video routes, lazy `redis` import (boot ~14s -> ~5s locally), lazy RAG index, duplicate middleware, tracked `.env.production` -> `.env.production.example`, compose/service alignment, `render.yaml` branch `main`, Docker `GIT_SHA` stamp. Added `scripts/sync-verify.mjs`, `npm run verify:sync[:docker]`, `docs/SYNC.md`, `INSTRUCTIONS.md`. `typecheck`, `check`, `coverage` (0 warnings/0 failures), `npm test` (19/19), `npm run build` green. Docker parity PASSED: image builds, container healthy, `/api/health.commit == HEAD`. Compose stack PASSED: `classx-api` healthy, `classx-nginx` proxies `/api/health` with matching commit. Pushed `main` + mirror `Siri_ClassX-Platform`.
2026-11-13: Deployment fixes applied and verified: `npm install` (0 vulnerabilities), `npm run typecheck` (pass), `npm run check` (ok: 4 subjects, 67 chapters, 2569 questions), `npm run coverage` (0 warnings, 0 failures), `npm test` (17 tests pass), `npm run build` (665.62 kB JS / 193.27 kB gzip). Dockerfile `ENV PORT=8787` added; `render.yaml` updated with PORT, NODE_OPTIONS, all required env vars; `.env` key removed (security). Git commit `9cc5c94` on `Siri_ClassX-Platform`.
2026-11-10: `npm run verify` passes end to end after mass authoring Science (all 15 chapters) and Social Science (all 22 chapters), plus ELI5 tutor mode: TypeScript, `check`, `coverage` (0 warnings, 0 failures), 19 unit tests, production build (648.60 kB JS / 187.07 kB gzip), E2E (Chrome 56, Edge 34, Firefox 34). Shape: 4 subjects / 67 chapters / 76 topics / 52 full / 0 starter / 15 maps / 2569 questions.
- 2026-11-10: Fixed SPEC-23 learning aids engine with `addChunkedItems` helper extracting ~200 lines of repetitive chunking logic into ~10 lines. Added OKF metadata alignment with `source_references` (Arihant/RD Sharma/RS Aggarwal references) and `web_references`. Added science experiments, MCQ answers with explanations, bibliography/equations, social studies dates/revolts/wars. Added YouTube video catalog with ratings and safety filter. Added video error handling with fallback UI. Fixed ConceptMapVisualizer.tsx and VideoLesson.tsx TypeScript errors. Changed brand from "Peak" to "SiriLearnings".

## Tooling and offline capability
- `graphify` 0.9.49 CLI is installed; code graph lives in `graphify-out/` (728 nodes / 1332 edges / 41 communities as of 2026-11-19). Refresh with `graphify update .` â€” code-only extraction needs no key or network.
- Local skill/tool libraries: `C:\Users\Admin\ECC` (71 agents, 311 skills, 97 legacy commands, hooks, orchestration workflows), `C:\Users\Admin\.agents\skills` (64), `C:\Users\Admin\.config\opencode\skills\google-skills\skills` (25), `C:\Users\Admin\.claude\skills` (11).
- Best offline authoring aids: `.agents/skills/curriculum-guard`, `master-architectural-system-prompt`, `dual-mode-router`, `math-formatter`, `viz-generator`; ECC `article-writing`, `verification-loop`, `docs-governance`; Google `constraint-driven-development`, `test-driven-development`, `code-review-and-quality`.
- `playwright-core` 1.64.1 is project-local with Chrome, Edge, and cached Playwright Firefox. `npm run verify` is fully offline.
- `jev-ultrafast` needs `TYPESAFE_API_KEY` + `TEXT_MODEL_API_KEY` and has no `.venv`; not usable offline. `supermemory` CLI has no API key; not usable offline. Existing `n8n` workflows need OpenAI/vector-store credentials.
- Tutor env keys are present (`openAI_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_BASE_URL`) but provider calls fail with `fetch failed`; the tutor correctly serves `grounded-fallback`. Do not treat that as a code regression.

## Deployment (free, no credit card) â€” READ THIS FIRST

### Pre-deployment fixes (updated 2026-11-19)
- `Dockerfile`: does **not** set `PORT` (Render injects its own). HEALTHCHECK falls back to `process.env.PORT || 8787`. Builder prunes dev deps; `ARG/ENV GIT_SHA` stamps the build.
- `render.yaml`: branch `main`, `COOKIE_SECURE=true`, `SESSION_SECRET` generated, `NODE_OPTIONS=--max-old-space-size=512`, `OPENAI_BASE_URL`, `TUTOR_MODEL`, `RAG_EMBEDDING_PROVIDER=local`, `RAG_RERANK_PROVIDER=none`, `OPENROUTER_API_KEY` (sync: false â€” set in Render dashboard).
- `.env.production` is untracked; `.env.production.example` is the template. Never commit real keys.
- Git sync: `Dockerfile` + `render.yaml` committed to `classx-platform` repo (branch `main`; `Siri_ClassX-Platform` mirrors it).

### Prerequisites
- GitHub account
- Render.com account (free tier, no credit card required)
- Repo pushed to GitHub: `https://github.com/usp1904/classx-platform` (branch `main`)

### Predicted failure causes and fixes (fixed before deploy)

| Cause | Symptom | Fix |
|-------|---------|-----|
| HEALTHCHECK `$PORT` unset in Dockerfile | Container marked unhealthy, restart loop | HEALTHCHECK already falls back to `process.env.PORT || 8787` |
| Build OOM on Render free tier | "JavaScript heap out of memory" | `NODE_OPTIONS=--max-old-space-size=256` env var |
| Missing `OPENROUTER_API_KEY` | Tutor returns `grounded-fallback` only | Add key in Render dashboard â†’ Environment tab |
| Missing `OPENAI_BASE_URL` / `TUTOR_MODEL` | AI tutor misconfigured | Add both in Render dashboard |
| `.env` committed with real key | Security exposure, key likely revoked | Removed from `.env`; set via Render dashboard instead |
| No commits on branch | Render cannot deploy | Commit + push to GitHub before creating service |
| Port 10000 confusion | 10000 is UID/GID in Agensh, not a network port | App listens on `8787` only; do not use 10000 as app port |

### Step 1: Create Render Web Service
1. Go to **render.com** and sign in with your GitHub account
2. Click **New +** â†’ **Web Service**
3. Connect your GitHub account if prompted
4. Select repo: **`usp1904/classx-platform`**, branch: **`main`**
5. Render will detect `render.yaml` â€” click **"Use existing configuration"** or confirm:
   - **Name**: `classx-platform` (or `classx-platform-2` if taken)
   - **Runtime**: Docker
   - **Region**: Singapore (closest to India)
   - **Instance type**: Free
   - **Auto deploy**: Yes
6. Click **Create Web Service**

### Step 2: Add Environment Variables (REQUIRED)
In the Render dashboard, go to your service â†’ **Environment** tab. Add these variables:

| Key | Value |
|-----|-------|
| `NODE_OPTIONS` | `--max-old-space-size=256` |
| `OPENROUTER_API_KEY` | Your OpenRouter API key (get from openrouter.ai) |
| `OPENAI_BASE_URL` | `https://openrouter.ai/api/v1` |
| `TUTOR_MODEL` | `openai/gpt-4o-mini` |

`NODE_ENV=production`, `COOKIE_SECURE=true`, `SESSION_SECRET` (auto), `RAG_EMBEDDING_PROVIDER=local`, `RAG_RERANK_PROVIDER=none` are already in `render.yaml`. `CORS_ORIGIN` is intentionally unset (the SPA is same-origin).

**Important**: `NODE_OPTIONS=--max-old-space-size=256` is **mandatory** â€” without it, the build will crash with "JavaScript heap out of memory" on Render's free tier.

### Step 3: Deploy
1. Click **Create Web Service**
2. Wait for build to complete (5-10 minutes)
3. Your app will be live at: `https://classx-platform.onrender.com` (or whatever name you chose)
4. Health check: `https://classx-platform.onrender.com/api/health`

### Step 4: Verify
- Open `https://classx-platform.onrender.com/api/health` â€” should return `{"ok":true,...}`
- Open `https://classx-platform.onrender.com` â€” should show the ClassX Platform homepage
- Test: `/api/curriculum`, `/api/chapters/mathematics/real-numbers`, `/api/exam/generate`, `/api/practice/start`, `/api/tutor`

### Troubleshooting
| Issue | Fix |
|-------|-----|
| Build fails with "JavaScript heap out of memory" | Add `NODE_OPTIONS=--max-old-space-size=256` env var |
| Build fails with "Module not found" | Ensure all files are committed and pushed to GitHub |
| App shows 404 | Wait 2-3 minutes for build to complete, then refresh |
| Tutor returns fallback only | Add `OPENROUTER_API_KEY` env var |
| Container unhealthy / restart loop | Check `/api/health` locally with `npm run verify:sync:docker`; ensure container gets `PORT` or defaults to 8787 |


## Alternative: Self-hosted VPS (recommended for 500-1000 concurrent users)

Render free tier spins down after inactivity and has 512MB RAM â€” not suitable for 500+ students. For a trustworthy, always-on platform serving Class X students, self-host on a VPS.

### Recommended stack
- **VPS**: Hostinger KVM 2+ (2 vCPU, 4GB RAM, Ubuntu 22.04) â€” ~$6-12/month
- **Domain**: .in or .com via Hostinger/Namecheap â€” ~$10-15/year
- **SSL**: Let's Encrypt (Certbot) â€” free
- **Process manager**: PM2 (cluster/fork mode, auto-restart)
- **Reverse proxy**: Nginx (gzip, static caching, rate limiting, SSL termination)

### Production config files (added)
- `nginx.production.conf` â€” Nginx reverse proxy, rate limiting, gzip, static asset caching, SPA fallback
- `ecosystem.config.js` â€” PM2 process manager (fork mode, single instance keeps in-memory sessions intact)
- `.env.production` â€” Production environment template (copy to `.env`, replace placeholders)

### VPS deployment steps
1. Buy VPS (Ubuntu 22.04), note IP + root password.
2. Buy domain, point A record to VPS IP.
3. SSH into VPS and install stack:
   ```bash
   apt update && apt install -y nodejs npm nginx git curl
   curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt install -y nodejs
   npm install -g pm2
   ```
4. Clone repo:
   ```bash
   git clone -b main https://github.com/usp1904/classx-platform.git /var/www/classx
   cd /var/www/classx
   npm ci --production
   npm run build
   ```
5. Copy env:
   ```bash
   cp .env.production .env
   # Edit .env: set OPENROUTER_API_KEY, CORS_ORIGIN=https://yourdomain.com
   mkdir -p logs
   ```
6. Start with PM2:
   ```bash
   pm2 start ecosystem.config.js --env production
   pm2 save && pm2 startup
   ```
7. Install Nginx config:
   ```bash
   cp nginx.production.conf /etc/nginx/sites-available/classx
   ln -s /etc/nginx/sites-available/classx /etc/nginx/sites-enabled/classx
   # Edit: replace yourdomain.com with your actual domain
   nginx -t && systemctl reload nginx
   ```
8. SSL with Certbot:
   ```bash
   apt install -y certbot python3-certbot-nginx
   certbot --nginx -d yourdomain.com -d www.yourdomain.com
   ```
9. Firewall:
   ```bash
   ufw allow 22/tcp; ufw allow 80/tcp; ufw allow 443/tcp; ufw enable
   ```
10. Verify: `https://yourdomain.com/api/health` returns `{"ok":true,...}`

### Why fork mode (single instance)
The app uses in-memory session stores (`server/lib/practice.js`, `server/lib/progress.js`). PM2 cluster mode splits memory across workers, breaking sessions. Fork mode (single process) keeps all session data in one place. A single Node process with Nginx in front easily handles 500-1000 concurrent read-heavy users (lessons, videos, questions are read-mostly). For write-heavy bursts (exam submissions), add Redis session store later and switch `instances` to `'max'`.

### Trust factors for students
- HTTPS padlock (Let's Encrypt)
- Custom domain (not `onrender.com` or `netlify.app`)
- No ads (free tiers inject ads; VPS doesn't)
- Privacy policy page (required if collecting any user data)
- pm2 auto-restart on crash; Nginx buffers slow clients

### Latency expectations (4GB VPS, 500-1000 users)
- Static assets served by Nginx (gzipped, 1-year cache)
- Curriculum/questions loaded in memory at startup (no DB reads per request)
- API responses are JSON from memory
- Tutor calls OpenRouter (add rate limiting if needed)
- Expect <200ms API response time under normal load; monitor with `pm2 monit`

## Session/Auth Architecture â€” Redis + Qdrant + HTMX

### Redis (session store)
Replaced in-memory `Map` sessions (`server/lib/practice.js`) and file-based progress (`server/lib/progress.json`) with Redis-backed store (`server/lib/session-store.js`).
- Sessions survive server restarts (critical for 500-1000 concurrent students)
- Scales across PM2 cluster instances (switch `instances` to `'max'` when ready)
- TTL-based auto-expiry: 3 hours for practice/exam sessions, persistent for user accounts
- Files: `server/lib/session-store.js`, `server/lib/qdrant-client.js`

### Auth routes (added to `server/index.js`)
- `POST /api/auth/register` â€” bcryptjs-hashed password registration
- `POST /api/auth/login` â€” session-based login, sets `classx_sid` cookie
- `POST /api/auth/logout` â€” session destroy + cookie clear
- `GET /api/auth/me` â€” current session user
- Guest-first: practice, exam, progress, gamify/xp, and video/progress accept the shared `guest` id. Logged-in users are pinned to their session id, so anonymous callers cannot read another user's progress.

### Qdrant (vector search upgrade)
- `server/lib/qdrant-client.js` â€” QdrantClient for semantic search over chapter content
- Falls back to local lexical RAG when Qdrant unavailable
- Configure `QDRANT_URL` env var (default `http://127.0.0.1:6333`)

### HTMX (frontend interactivity)
- HTMX 2.0.0 loaded via CDN in `web/index.html`
- Enables partial page updates for login, progress, and session actions without full React re-renders

### New env vars (`.env.production`)
| Key | Example |
|-----|---------|
| `SESSION_SECRET` | random 32+ char string |
| `REDIS_URL` | `redis://127.0.0.1:6379` |
| `QDRANT_URL` | `http://127.0.0.1:6333` |
| `CORS_ORIGIN` | `https://yourdomain.com` |

### Install Redis + Qdrant on VPS
```bash
# Redis
apt install -y redis-server
systemctl enable --now redis-server

# Qdrant (Docker)
docker run -p 6333:6333 qdrant/qdrant:v1.12
```

## Progress log
- 2026-10-26: baseline verified (15 full Maths, 8 starters, 44 maps, 778 questions).
- 2026-10-28: authored Science `Chemical Reactions and Equations` as a full lesson; refreshed graph; full `npm run verify` green. Shape now 16 full / 7 starter / 44 maps / 831 questions.
- 2026-10-28: authored Science batch S1 â€” upgraded `Life Processes` (replaced legacy `biology.json` in place) and added `Control and Coordination` + `How do Organisms Reproduce`. `npm run verify` green; API smoke on `:8788` confirmed practice, 3-section exam, and grounded tutor citations from `Life Processes`. Shape now 19 full / 6 starter / 42 maps / 992 questions / 1664 chunks.
- 2026-11-10: mass authored all Science (15 chapters) and all Social Science (22 chapters). Shape now 52 full / 0 starter / 15 maps / 2569 questions / 1664 chunks. `npm run verify` green (typecheck, check, coverage, tests).
- 2026-11-10: added interactive engagement layer (SPEC-16..21): video lessons, adaptive practice, gamification, parent dashboard, doubt tutor, offline/PWA. Added ELI5 tutor mode (SPEC-22) across Maths, Science, Social Science. Dockerized with nginx+redis+postgres. Multimodel RAG + OKF metadata alignment. New frontend screens: VideoLesson, AdaptivePractice, DoubtTutor, Gamification, ParentDashboard, ConceptMapVisualizer, OKFMetadataBrowser, OfflineStatus, RAGSearchViewer. Refreshed graphify code graph (533 nodes / 909 edges / 27 communities). Deployment: Dockerfile, docker-compose.yml, nginx.conf, render.yaml for free Render deployment.
- 2026-11-10: Fixed SPEC-23 learning aids engine with `addChunkedItems` helper extracting ~200 lines of repetitive chunking logic into ~10 lines. Added OKF metadata alignment with `source_references` (Arihant/RD Sharma/RS Aggarwal references) and `web_references`. Added science experiments, MCQ answers with explanations, bibliography/equations, social studies dates/revolts/wars. Added YouTube video catalog with ratings and safety filter. Added video error handling with fallback UI. Fixed ConceptMapVisualizer.tsx and VideoLesson.tsx TypeScript errors. Changed brand from "Peak" to "SiriLearnings". Refactored `server/lib/rag.js` with `addChunkedItems` helper reducing ~200 lines of repetitive chunking logic into ~10 lines. Semantic chunking with OKF metadata alignment and `attachOfficialTopics()` integrity check.

## Backlog â€” remaining authoring
- English: DONE 2026-12-09 — all 15 skill chapters have full authored lessons in `source/lessons/english/` (4 concepts from notes sections, 3 worked examples, 7 exercise problems, 6 quizzes, concept/mind maps each; `lessonDir: 'english'` already enabled in `sync-content.mjs`). Shape is now 67 full / 0 starter / 0 maps, 2764 questions.

## Preconditions before mass authoring
- `matchLesson()` now does exact normalized match first, then longest containment; `&` normalizes to `and`. Regression coverage lives in `tests/sync.test.js`.
- Legacy starter files win by alphabetical `readdirSync` order (`biology.json`, `physics.json`, `civics.json`, `economics.json`, `geography.json`, `history.json`). Replace the legacy file in place when upgrading, or migrate to chapter-id filenames.
- English lessons now load: `SUBJECTS` uses `lessonDir: 'english'`; author into `source/lessons/english/`.
- Non-Math `concept_maps`/`mind_maps` render under Revision and now also under Visuals; the Visuals tab count includes both map types.
- Use `simple|medium|complex` for MCQ and model-paper keys; MCQ/model keys are normalized at sync time (exercises were already normalized).
- Non-Math lessons must not invent `visualizations` types; `VisualBlock` renders only `number_line`, `right_triangle`, `right_triangle_labels`, `height_distance`, `coordinate_graph`, `similar_triangles`, `unit_circle`.
- Updating full/starter counts requires edits in `tests/coverage.test.js` (currently 67/0/0) and the shape lines here.
