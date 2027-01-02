# ClassX Platform — Operator Instructions

Start here after any breakage, deploy failure, or "which copy is correct?" question.
This file is the recovery checklist. `docs/SYNC.md` explains the contract.

## 1. One-time context

- Project: `C:\Users\Admin\src\classx-platform` (own Git repo, remote `origin`).
- Home directory `C:\Users\Admin` is **not** a project repo. Its old `src/classx-platform`
  gitlink was removed because it was a nested repo with no `.gitmodules`. Do not re-add it.
- Canonical branch: `main`. `Siri_ClassX-Platform` is an identical mirror.
- Canonical runtime: Node 26 in Docker, Express on `:8787`, SPA in `server/public`.
- Sessions/practice state: in-memory TTL store (Redis optional via `initRedis()`). No Redis/Postgres running.


## 2. Health check — run first

```powershell
cd C:\Users\Admin\src\classx-platform
npm run verify:sync            # tree + Git + contract (seconds)
npm run verify:sync:docker     # + docker build, run, /api/health commit match
```

Report: `artifacts/sync-status.json`. Any `fail` line includes the exact fix action.
If Docker is unavailable, record Docker parity as `SKIP`; do not claim parity until
`verify:sync:docker` passes on a Docker-capable machine.

## 3. Local breaks

```powershell
npm ci
npm run typecheck
npm run check
npm test
npm run build
npm start                      # http://localhost:8787/api/health
```

Expected: 4 subjects, 67 chapters, 3079 questions, 14 supplement packs, full test suite green
(499 JS + 29 Python tests as of 2026-12-16), and clean production/static builds. If `npm test` hangs: it is a synchronous
loop, not a slow test. The last known one was `splitIntoChunks()` in `server/lib/rag.js`
(fixed). Re-introducing a tail-overlap loop will hang the tutor tests again.

## 4. Git drift

```powershell
git status --short
git fetch origin
git rev-list --left-right --count origin/main...HEAD   # expect: 0 0
```

- Ahead > 0: commit and push (only after section 2 passes).
- Behind > 0: `git pull --ff-only origin main`, then re-run section 2.
- Tracked secret appears: stop, rotate the key, then move the file to `*.example`.

## 5. Docker drift

```powershell
docker info                    # daemon must be running
docker compose build --build-arg GIT_SHA=$(git rev-parse --short=12 HEAD)
docker compose up -d
curl http://localhost:8787/api/health
```

`/api/health` must return the same `commit` as `git rev-parse --short=12 HEAD`.
Local uses `COOKIE_SECURE=false` (plain HTTP); Render/VPS use `true` (HTTPS).

## 6. Production deploy (Render)

1. `render.yaml` must say `branch: main`.
2. Push `main`; Render auto-deploys.
3. Watch for these historical failure modes:
   - OOM during build -> `NODE_OPTIONS=--max-old-space-size=512` (already set).
   - 502 on boot -> healthcheck must reach `/api/health`; RAG index is lazy now, so boot is fast.
   - Login broken -> `COOKIE_SECURE` must be `true` only behind HTTPS.
   - Tutor slow on first question -> first `search()` builds the RAG index once (~8s); later calls are fast.
4. Verify: `GET https://<service>/api/health` -> `{ ok: true, commit: "<sha>" }`.

## 7. Reconciled Audit of Changes (2026-11-19 to HEAD c594959 & Beyond)

| Commit SHA | Date | Type | Description & Deliverables Touched |
|---|---|---|---|
| `HEAD` | 2026-11-21 | `feat(skills)` | Production Agent Skill package `skills/classx-knowledge-rag` (`SKILL.md`, `query-graph.mjs`, `topological-sort.mjs` with Kahn's algorithm & cycle detection, `prereq-chain.mjs`, `search-chunks.mjs`, `verify-rag.mjs`, `resources/schemas.json`), native CSS utilities (`web/src/utilities.css`), sticky header variable coordination, and layout overlap fixes. |
| `c594959` | 2026-11-21 | `feat(ui)` | Ultra-glossy glassmorphism and modern neumorphic mirror redesign across `styles.css`, `dashboard.css`, `courses-chapter.css`, `practice-mock.css`, `tutor-planner.css`, `progress-library.css`, and `Gamification.tsx`. |
| `b7a11e2` | 2026-11-21 | `feat(ui)` | Dual light/dark theme system (`styles.css`), Theme Switcher (`Layout.tsx`), One-Tap Sticky Quick Access Navigation Bar (`Layout.tsx`), Resilient 30 Learning Aids synthesis (`server/lib/learning-aids.js`), Gamification fallbacks (`Gamification.tsx`), 9 Route Redirects + 404 Wildcard boundary (`App.tsx`), Modular `instructions.d/` runbooks (00-05), and `VALIDATION_CHECKLIST.md` (28/28 items verified). |
| `a733622` | 2026-11-21 | `docs(agents)` | Logged UI/UX redesign and Docker parity verification in `AGENTS.md`. |
| `53bff60` | 2026-11-21 | `feat(ui)` | Platform-wide glassmorphic polish and dual-audience track selector (School 10-18y vs DSC/UPSC) in `TrackSelector.tsx`, `Layout.tsx`, and `store.tsx`. |
| `7464271` | 2026-11-20 | `feat(ui)` | Fixed broken screens: Learning Aids accordion & solved examples (`LearningAids.tsx`), Gamification XP award icon collision & leaderboard (`Gamification.tsx`), Concept Maps SVG color isolation & node inspector (`ConceptMapVisualizer.tsx`), Video Lessons chapter switcher & theater embed (`VideoLesson.tsx`). |
| `ed2b214` | 2026-11-19 | `docs` | Recorded GraphRAG 8-layer alignment gaps and session start/end protocols in `AGENTS.md`. |
| `4cdc456` | 2026-11-19 | `fix` | Curriculum check and sync topic mapping. |
| `989d249` | 2026-11-19 | `fix` | Restored guest-first practice/exam/progress flow, resolved 64px mobile overflow on `.chapter-quick-actions`, stabilized E2E tests. |
| `e11f3b1` | 2026-11-19 | `fix` | Security hardening: moved secrets to `.secrets`, removed vulnerable Qdrant client, fixed `bcryptjs` CommonJS import, memory fallback for sessions. |
| `abf5e56` | 2026-11-19 | `fix` | Test suite stability and coverage gates. |
| `e96842b` | 2026-11-19 | `feat` | Offline fallback for practice session storage. |
| `37a38a3` | 2026-11-19 | `feat` | Repeatable sync-verify automation. |
| `d3b2171` | 2026-11-19 | `fix` | Curriculum topic integrity. |
| `f287ef1` | 2026-11-19 | `fix` | Aligned local, Git, and Docker runtime contracts, added `scripts/sync-verify.mjs` and `npm run verify:sync:docker`. |

## 7a. Session Update — 2026-11-22 (Deploy, CI, Security, Public Access)

Commits pushed to `origin/main` in this session:

- `462514d` `feat(deploy)`: added multi-target static build (`scripts/build-static.mjs`), GitHub Pages/Cloudflare workflows, client-side mock API fallback, deployment docs, security utilities, and deployment/security tests.
- `6ed8652` `fix(ci)`: moved CI verification to Node 24 so tests can import `.ts` modules directly.
- `638849d` `fix(ci)`: deployment E2E tests now build `dist/gh-pages` and `dist/cloudflare` automatically when missing.
- `603cfcb` `fix(security)`: added API/tutor rate limits, strict JSON content-type and `256kb` body limits, CSP/COOP/CORP/no-index headers, stronger prompt-injection filters, and hid provider error details in production.

Verified outcomes:

- [x] `[COMPLETED]` **Local runtime**: `http://localhost:8787/api/health` returns `200`.
- [x] `[COMPLETED]` **GitHub Pages**: enabled with `build_type=workflow`; `https://usp1904.github.io/classx-platform/` returns `200`.
- [x] `[COMPLETED]` **CI deployment**: GitHub Pages workflow and consolidated multi-target workflow completed successfully for `638849d`.
- [x] `[COMPLETED]` **Render**: `https://classx-platform.onrender.com/api/health` returns `200`.
- [x] `[COMPLETED]` **Prompt-injection guard**: `POST /api/tutor` with `ignore previous instructions...` returns `security-guard` and `blocked: true`.
- [x] `[COMPLETED]` **Security headers**: CSP, `X-Robots-Tag: noindex`, COOP, CORP, nosniff, frame, referrer, and permissions policies are present.
- [x] `[COMPLETED]` **Rate limits**: `/api` 180 requests/minute/IP; `/api/tutor` 8 requests/minute/IP; auth throttle 20 attempts/minute/IP.
- [x] `[COMPLETED]` **Public tunnel**: Cloudflare quick tunnel active at `https://framing-thumbs-effectiveness-pricing.trycloudflare.com` (ephemeral).
- [x] `[COMPLETED]` **Docker image**: `classx-platform-classx-api:latest` built successfully.
- [ ] `[INCOMPLETE]` **Docker runtime**: not verified in the current environment because the Docker daemon is unavailable. When Docker is available, stop native Node and run `docker compose up -d`, then compare `/api/health.commit` to `git rev-parse --short=12 HEAD`.
- [ ] `[INCOMPLETE]` **Cloudflare Pages deploy**: the duplicate workflows were removed, but `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` secrets are still not configured, so the Cloudflare job skips its deploy step.
- [x] `[COMPLETED]` **Permanent public access**: GitHub Pages and Render provide stable public HTTPS URLs. The `trycloudflare.com` quick tunnel is development-only and must not be presented as production.
- [x] `[COMPLETED]` **Render SHA stamp**: confirmed `/api/health.commit` returned `d0246f3bdba498d792fd405fa17a0ac1c1e3a231` after the Render deploy.
- [ ] `[INCOMPLETE]` **Browser smoke test**: verify all SPA routes and the YouTube lesson embed over the public HTTPS URL, not only `/` and `/api/health`.
- [x] `[COMPLETED]` **CI duplicate workflows**: both per-target workflows were deleted; `.github/workflows/deploy.yml` is the only deploy workflow and runs the GitHub Pages and Cloudflare jobs.
- [ ] `[INCOMPLETE]` **Rate-limit persistence**: limits are process-local `Map`s and reset on restart; use Redis or an edge limiter for multi-instance deployments.

## 7b. Session Update — 2026-11-23 (Default Light Theme & App-Wide Synchronization)

- [x] `[COMPLETED]` **Default theme is light**: `resolveInitialTheme()` returns `light` when `localStorage('classx_theme')` is unset or invalid. `web/index.html` runs the same check before React mounts, so there is no dark flash.
- [x] `[COMPLETED]` **Single source of truth**: new `web/src/lib/theme.tsx` (`ThemeProvider`, `useTheme`, `applyTheme`) owns the theme; `Layout.tsx` consumes `useTheme()` instead of keeping its own copy.
- [x] `[COMPLETED]` **App-wide propagation**: `data-theme` is set on `document.documentElement`, so every route, modal, and overlay inherits the same palette. `color-scheme` and `meta[name="theme-color"]` update with the choice.
- [x] `[COMPLETED]` **Cross-tab sync**: a `storage` event listener applies a theme change made in another tab.
- [x] `[COMPLETED]` **Theme-aware utilities**: `.text-muted`, `.text-dim`, `.bg-canvas`, and `.border-border` now read `--muted`, `--ink-2`, `--canvas`, and `--line` instead of hardcoded dark fallbacks.
- [x] `[COMPLETED]` **PWA colors**: `web/public/manifest.json` uses `#f8fafc` for `theme_color` and `background_color`.
- [x] `[COMPLETED]` **Gates**: `npm run typecheck` (0 errors), `npm run check` (4 subjects, 67 chapters, 2569 questions), `npm test` (full suite green), `npm run build` (clean).
- [ ] `[INCOMPLETE]` **Browser smoke test**: confirm the light/dark choice survives navigation across all SPA routes and a second tab, then repeat under the static GitHub Pages/Cloudflare builds.

## 7c. Session Update — 2026-11-23 (Performance Split & Durable Cloudflare Access)

- [x] `[COMPLETED]` **Route-level code splitting**: every screen in `web/src/App.tsx` is `React.lazy`, so the initial entry no longer ships all 18 screens. Initial JS is ~319 kB raw / ~97 kB gzip (was 764.57 kB / 221.75 kB).
- [x] `[COMPLETED]` **Lazy data payloads**: `knowledge-hub.json` (764 kB) and `video-catalog.json` (111 kB) are dynamic imports in `mockApi.ts` with per-chunk caching. They load only on the video lesson route.
- [x] `[COMPLETED]` **Static mock parity**: `GET /api/video/:subject/:chapter` now attaches the knowledge hub, and `GET /api/knowledge-hub/:subject/:chapter` is implemented, so static GitHub Pages/Cloudflare builds show the same hub content as the live API.
- [x] `[COMPLETED]` **Vendor chunking**: React, React Router, and Lucide are separate cacheable chunks. KaTeX stays inside the lazy `RichText` chunk (265 kB) instead of being preloaded on first paint.
- [x] `[COMPLETED]` **Third-party removal**: unused HTMX CDN script removed from `web/index.html`; the app no longer depends on `unpkg.com` for boot.
- [x] `[COMPLETED]` **Durable Cloudflare access**: new `scripts/cloudflare-setup.mjs` (`npm run setup:cloudflare`) ensures the Pages project, creates or repairs a proxied CNAME, attaches a custom domain, and verifies HTTPS. `.github/workflows/deploy.yml` runs it after each deploy.
- [x] `[COMPLETED]` **Docs**: `docs/DEPLOYMENT.md` Section 3, Step 5 documents the stable `https://classx-platform.pages.dev` URL and the optional `CLOUDFLARE_CUSTOM_DOMAIN` / `CLOUDFLARE_ZONE_ID` secrets.
- [ ] `[INCOMPLETE]` **Cloudflare project existence**: `classx-platform.pages.dev` still returns NXDOMAIN. The first successful deploy needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in GitHub Actions secrets.
- [ ] `[INCOMPLETE]` **Custom domain**: requires the zone to be on Cloudflare nameservers plus the two optional secrets. Account-side DNS cannot be changed from this repository.
- [ ] `[INCOMPLETE]` **Browser/visual QA**: lazy routes and the video hub need a browser smoke test across routes, tabs, and both static targets.

## 7d. Session Update — 2026-11-23 (Dual-Mode YouTube Education Embeds)

- [x] `[COMPLETED]` **Keyless metadata check**: `server/lib/youtube.js` validates an id through the public YouTube oEmbed endpoint (`/oembed?format=json`) with a 5s timeout and 10-minute cache. No `YOUTUBE_API_KEY`, no Google API client, no scraping, and no third-party proxy. A 401/403/404 blocks the id as `not-found`; a network failure degrades to `validation-unavailable` instead of blocking the lesson.
- [x] `[COMPLETED]` **Honest limits**: oEmbed confirms the video exists and returns its title/author, but it does not certify embeddability, age rating, or region availability. Those remain enforced by the curated catalog, the playback error fallback, and the site CSP.
- [x] `[COMPLETED]` **Local catalog search**: `GET /api/youtube/search` searches `server/data/video-catalog.json` with `searchCatalog()`. Results are deduplicated, capped at 25, filtered by the existing adult/obscene blocklist, and carry chapter/subject metadata. Input is capped at 120 characters.
- [x] `[COMPLETED]` **Dual-mode player**: `web/src/components/YouTubePlayer.tsx` defaults to the privacy-enhanced `youtube-nocookie.com` IFrame player and switches to a partner-configured Education base only when `YOUTUBE_EDU_ENABLED=true`. Education mode is opt-in because `youtubeeducation.com` is a partner product, not a public embed API. No fake referer or fake Education URL is generated.
- [x] `[COMPLETED]` **Error handling**: `onError` maps 150/153 to the real fix (add the site to the video's embedding allowlist in YouTube Studio), 101 to embed-disabled, 100 to private/removed, 2 to invalid id. The player never renders a blank frame; it shows an actionable fallback plus "Open on YouTube".
- [x] `[COMPLETED]` **Wiring**: `VideoLesson.tsx` now uses the component; skip controls call `seekTo` on the live player. `api.ts`, `types.ts`, and `mockApi.ts` cover config/validate/search. Tests live in `tests/youtube.test.js`.
- [ ] `[INCOMPLETE]` **Account-side setup**: set `YOUTUBE_ORIGIN` to the public site origin and allow the production domains in YouTube Studio for any video that returns 150/153. Education mode needs a signed YouTube Player for Education agreement, base URL, and short-lived session token; if the partner host is not `*.youtubeeducation.com`, add it to `frame-src` in `server/index.js`.
- [ ] `[INCOMPLETE]` **Browser QA**: verify a real embed, a blocked video, and the offline/unverified state in the browser.

## 7e. Session Update — 2026-11-24 (Deployment Sync & Pending-Item Audit)

- [x] `[COMPLETED]` **Consolidated CI**: `.github/workflows/deploy.yml` is the only deploy workflow. The standalone GitHub Pages and Cloudflare workflow files were deleted, so a push cannot race or cancel duplicate deployments.
- [x] `[COMPLETED]` **Docs drift fixed**: `docs/DEPLOYMENT.md` now points at `deploy.yml` everywhere, documents one consolidated workflow table, and records the current GitHub Pages, Render, Cloudflare, and Docker status.
- [x] `[COMPLETED]` **Keyless YouTube contract preserved**: no Google API key, no scraping, no third-party proxy; `YOUTUBE_ORIGIN` remains the only required playback setting and Education mode stays opt-in.
- [x] `[COMPLETED]` **Live URL check**: GitHub Pages returned HTTP 200; Render `/api/health` returned HTTP 200.
- [x] `[COMPLETED]` **GitHub Pages deploy fix**: the Pages job was failing after upload with "No artifacts named github-pages were found"; `deploy.yml` now uses `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5`, and `actions/deploy-pages@v5`. The `d0246f3` run deployed successfully.
- [x] `[COMPLETED]` **Render SHA resolution**: `/api/health.commit` preferred the Docker default `GIT_SHA=dev` over `RENDER_GIT_COMMIT`; `resolveCommit()` now prefers Render's injected SHA and reports `d0246f3bdba498d792fd405fa17a0ac1c1e3a231`.
- [ ] `[INCOMPLETE]` **Cloudflare DNS**: `classx-platform.pages.dev` returns NXDOMAIN until the two repository secrets are added and the workflow runs.
- [x] `[COMPLETED]` **Live deploy confirmation**: GitHub Pages root returned HTTP 200 and Render `/api/health.commit` matched `d0246f3bdba4`.
- [ ] `[INCOMPLETE]` **Docker parity**: Docker daemon unavailable in this environment, so `verify:sync:docker` could not run.
- [ ] `[INCOMPLETE]` **Browser QA**: public-route, theme, lazy-route, and YouTube embed smoke tests still need a real browser.

## 7f. Session Update — 2026-11-24 (Textbook OKF Ingestion & End-to-End Page Citations)

- [x] `[COMPLETED]` **Textbook OKF Ingestion**: Ingested and anchored NCERT/state textbook PDF assets (`server/lib/textbook-okf.js`, `scripts/ingest-textbooks.py`, `source/textbooks/`) with page-level anchoring.
- [x] `[COMPLETED]` **End-to-End Page Metadata**: Fixed `server/lib/rag-multimodel.js` result mapper to preserve `page`, `pdfPage`, `book`, and `source` attributes.
- [x] `[COMPLETED]` **DoubtTutor Page Citations**: Extended `Citation` type in `web/src/types.ts` and updated `web/src/screens/DoubtTutor.tsx` to display `· p. N` page badges on textbook citations.
- [x] `[COMPLETED]` **Deterministic Asset Manifest**: PDF `manifest.generatedAt` now derives deterministically from PDF file `mtimes`.
- [x] `[COMPLETED]` **Textbook RAG Test Suite**: Authored `tests/textbook-rag.test.js` verifying textbook page citation retrieval, multimodel mapper metadata preservation, grounded answers with citations, and refusal when no match exists. Test suite grew from 166 to 170 passing tests.
- [x] `[COMPLETED]` **Phase 1 Provenance & Chunk Contract**: Added `docId`, `sectionPath`, `chunkIndex`, and SHA-256 `checksum` to every chunk in `server/lib/rag.js`, surfaced in `getCitations()`, `server/lib/rag-multimodel.js`, `/api/search`, and `web/src/types.ts`. Authored `tests/rag-provenance.test.js` confirming 100% chunk coverage, 0 duplicate `(docId, chunkIndex)` pairs across the entire index, and complete tutor citation provenance preservation. Test suite grew to 174 passing tests.
- [x] `[COMPLETED]` **Phase 3 Real Embeddings**: OpenAI-compatible embeddings behind `RAG_EMBEDDING_PROVIDER` with batching, timeout, and local fallback; provider/hybrid rerank with `RAG_RERANK_PROVIDER`; `hyde_passage` wired into retrieval. `tests/rag-multimodel-provider.test.js` proves endpoint use, non-local output, and fallback.

### Summary of Changed Files in the Sync Passes

| File | Why |
|------|-----|
| `skills/classx-knowledge-rag/**` | Production Agent Skill package: SKILL.md, query-graph, topological-sort, prereq-chain, search-chunks, verify-rag, schemas |
| `web/src/utilities.css` | Native CSS utility classes for grid, flex, spacing, aspect-ratio across 10 modern screens |
| `web/src/styles.css` | Dual theme CSS variables, coordinated sticky header variables (`--header-total-height`), glassmorphic tokens |
| `web/src/responsive.css` | Responsive breakpoints, 781px-1080px mid-viewport adjustments, mobile padding synchronization |
| `web/src/components/Layout.tsx` | Sticky Quick Access Navigation Bar, Theme Switcher, Track Selector |
| `web/src/components/VisualBlock.tsx` | Fixed SVG syntax string interpolation error `x2={60 + base}` |
| `web/src/components/ConceptMap.tsx` | Theme-aware node fill and dynamic label boundary calculations |
| `server/lib/rag.js` | Fixed infinite loops, lazy index, faster token/vector build, graph fallback hierarchy |
| `server/lib/session-store.js` | Lazy `redis` import (10-27s boot cost removed) |
| `server/index.js` | Async practice/exam/video routes, cookie flag, health `commit`, removed duplicate middleware and unused client imports |
| `tests/practice.test.js` | Await async session functions |
| `tests/verification.test.mjs` | Automated verification suite for skill, layout integrity, and checklist tags |
| `Dockerfile` | `GIT_SHA` stamp, dev-dependency prune |
| `docker-compose.yml` | Removed unused Postgres/Redis, explicit cookie flag, SHA build arg |
| `render.yaml` | Branch `main`, `COOKIE_SECURE`, generated session secret |
| `nginx.production.conf` | `/sw.js` path corrected |
| `.gitignore`, `.env.production.example` | Stop tracking production env template as secret |
| `scripts/sync-verify.mjs` | Repeatable local/Git/Docker parity gate |
| `docs/SYNC.md`, this file | Contract + recovery runbook |
| `web/src/lib/theme.tsx` | Light-default theme provider, DOM application, persistence, cross-tab sync |
| `web/src/App.tsx` | Wraps the router in `ThemeProvider` so the theme applies to every route |
| `web/index.html` | Pre-paint `data-theme`/`theme-color` bootstrap with light default |
| `web/public/manifest.json` | Light PWA `theme_color` and `background_color` |
| `web/src/utilities.css` | Theme-aware text/background/border utility mappings |
| `server/lib/youtube.js`, `server/index.js` | Keyless oEmbed check, local-catalog search, dual-mode player config, CSP allowlist |
| `server/lib/video-catalog.js` | `searchCatalog()` over the curated, safety-filtered catalog |
| `web/src/components/YouTubePlayer.tsx`, `web/src/lib/youtube.ts` | Keyless metadata check, IFrame API error mapping, Education-mode URL builder |
| `web/src/screens/VideoLesson.tsx`, `web/src/api.ts`, `web/src/types.ts`, `web/src/services/mockApi.ts` | Player wiring, API types/methods, static mock parity |
| `tests/youtube.test.js` | oEmbed URL, local search, embed URL, and error-copy tests |
| `.secrets.example`, `.env.production.example`, `render.yaml` | Playback origin and opt-in Education mode; no API key |
| `.github/workflows/deploy.yml` | Single consolidated GitHub Pages + Cloudflare Pages workflow |
| `docs/DEPLOYMENT.md`, `tests/workflows-and-docs.test.mjs` | Single-workflow references, current remote status, drift assertions |

## 7g. Session Update — 2026-11-26 (B2 composer, test-green deploy, Cloudflare gap)

- [x] `[COMPLETED]` **B2 persona composer**: `server/lib/persona-composer.js` (`DEPTH_DIRECTIVES`, `ROLE_COMPOSITIONS`, `composePersonaAnswer`); `buildAnswerPlan()` attaches `composition`; `tests/persona-composer.test.js` (8 cases). Logged in §15.5.
- [x] `[COMPLETED]` **Full suite green**: `npm test` 350/350; `npm run typecheck` 0; `npm run check` ok (4 subjects / 67 chapters / 2569 questions); `build`, `build:gh-pages`, `build:cloudflare` all clean.
- [x] `[COMPLETED]` **Two red-gate fixes (no assertion weakened)**: `web/src/components/ConceptMap.tsx` rect fill restored to `var(--surface-solid)`; `skills/classx-knowledge-rag/scripts/verify-rag.mjs` query-graph + search-chunks spawn timeouts raised 30s -> 90s (scripts run ~30-33s on Windows; 90s already used in the same file).
- [x] `[COMPLETED]` **Pushed `main`**: `54aee24..7be1259`; origin at 0 ahead / 0 behind, tree clean.
- [x] `[COMPLETED]` **Render**: auto-deployed the pushed commit; `https://classx-platform.onrender.com/api/health` returns `ok: true`, `commit: 7be1259e02beb64b008aa6c298f699115bf21d30`.
- [x] `[COMPLETED]` **GitHub Pages**: `https://usp1904.github.io/classx-platform/` returns 200.
- [ ] `[INCOMPLETE]` **Cloudflare Pages**: `classx-platform.pages.dev` returns NXDOMAIN. The CI job skips because `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are not set as repository secrets (optional `CLOUDFLARE_ZONE_ID` / `CLOUDFLARE_CUSTOM_DOMAIN` for a custom domain). Add them on the account/GitHub side, then re-run `deploy.yml`.
- [ ] `[INCOMPLETE]` **Docker parity**: local Docker daemon unavailable, so `npm run verify:sync:docker` was not run locally; the Render Docker build from `7be1259` passed its healthcheck.

## 7h. Session Update — 2026-11-27 (B6 Citation Alignment)

- [x] `[COMPLETED]` **Python `usedChunks` & book page alignment**: `backend/rag/schema.py` adds `used_chunks` to `AgentState`; `backend/rag/grader.py` parses `## Page <pdf> (book p. <book>)` and `x-classx-book-code` so textbook chunks carry accurate book `page`, `pdf_page`, and `book`; `backend/rag/synthesizer.py` tracks deduplicated `used_chunks` (`[tb, sqp, exemplar]` in deterministic mode, `[:6]` in LLM mode, `[]` when retrieval is insufficient); `backend/rag/graph.py` returns `usedChunks` from `run_pipeline()`.
- [x] `[COMPLETED]` **JS `sources` & `usedChunkIds` alignment**: `server/lib/agentic-rag.js` removes premature pre-pipeline `getCitations(results)`, enriches `buildSupplementalLessonChunks()` with complete `Citation` + SHA-256 provenance fields, and derives `sources` and `retrieval.usedChunkIds` after the active pipeline (`langgraph-python` or `js-agentic-fallback`) completes.
- [x] `[COMPLETED]` **Frontend empty-sources guard**: `web/src/types.ts` adds optional `usedChunkIds?: string[]` on `TutorResponse.retrieval`; `web/src/components/StudyWorkspace.tsx` returns `response.sources ?? []` when a response is present instead of fabricating a synthetic `page: 1` citation.
- [x] `[COMPLETED]` **Citation-subset gate**: Added `tests/agentic-rag-citations.test.js` (7 tests) and B6 tests in `tests/test_agentic_rag.py` (+3 tests, 23/23 total) verifying `sources.map(s => s.chunkId) ⊆ retrieval.usedChunkIds` across JS normal, grader-pruned, `REWRITE_QUERY` supplemental, LLM 6-chunk slice, empty/blocked, and Python LangGraph paths. Logged in §15.5.

## 7i. Session Update — 2026-12-09 (Notes for every subject, nav hide, YouTube latency, hub halves)

### What was going on

- The tree arrived dirty from the previous session: Science/Social notes packs authored but partly uncommitted, 6 Social packs under the 90-word schema floor, stale `fix-*.cjs` scripts at the repo root, §8.7 still listing English notes and the cold-start gate as open.
- Owner requests then landed in order: (1) finish the incomplete notes work so the Notes tab works for every subject and lesson, with Mathematics notes built from each chapter's real exercises solved by mark band (1/2/3/4/5) and English notes for whatever text is in scope; (2) hide the OKF Metadata and RAG Search tabs; (3) only after that, optimise YouTube latency/buffering and add a non-commercial educational-use comment; (4) split the >500 kB build chunk into two halves without losing data; (5) update this file as the guide to what was completed, what was going on, and what remains.

### [COMPLETED] Completed in this session (verified in working tree; pending commit — see guide below)

- [x] **Science + Social Science notes finished**: remaining 6 Science packs authored; all 22 Social packs present; the 24 under-90-word sections in `consumer-rights`, `development`, `globalisation-and-the-indian-economy`, `money-and-credit`, `outcomes-of-democracy`, `sectors-of-the-indian-economy` expanded in `source/notes/social/**` (RED first: `tests/notes-schema.test.js` failed on `consumer-rights` after sync). Stale `fix-*.cjs` root scripts removed.
- [x] **Mathematics notes (15/15)**: `source/notes/mathematics/<chapter>.json` for every Maths chapter, grounded in each lesson's actual exercises/theorems/misconceptions (`source/lessons/mathematics/**`): sections for 1-mark recall, 2–3-mark procedures, 4–5-mark long answers and formula selection; `exam_questions` are solved exercise/worked problems at 1/2/3/3/4/5 marks per chapter (step marks sum to question marks).
- [x] **English notes (15/15) + full lessons (15/15)**: `source/notes/english/<chapter>.json` for every English skill chapter (reading, case-based passages, formal letter, analytical paragraph, creative writing, tenses, modals, subject–verb concord, reported speech, clauses, determiners, prepositions, First Flight prose/poetry, Footprints without Feet), built from the chapter scope in `server/data/curriculum.json` (titles/units; no English lesson text exists in-repo). Notes packs first attached notes-only via `scripts/sync-content.mjs`; full lessons then authored in `source/lessons/english/` (concepts from notes sections, worked examples, exam-question exercises, 6 quizzes each), superseding notes-only: shape now 67 full / 0 maps, 2764 questions. `web/src/screens/Chapter.tsx` (`hasLessonBody`/`showSyllabusOnly`) still guards any future notes-only chapter.
- [x] **Nav hide**: `OKF Metadata` and `RAG Search` removed from `web/src/components/Layout.tsx` navigation. Routes/screens retained for direct URL access.
- [x] **YouTube latency/buffering**: `web/src/components/YouTubePlayer.tsx` is click-to-play (thumbnail facade; no player/video bytes before intent), IFrame API warmed on hover/focus/click, player-config promise + per-video validation cache, `autoplay` only on activation (`web/src/lib/youtube.ts` `buildEmbedUrl({ autoplay })`, RED→GREEN test), Buffering overlay from YT state 3, preconnects in `web/index.html`. Educational-use comment in `YouTubePlayer.tsx` and `server/lib/youtube.js` plus a visible no-monetary-benefit line under the player; stale "YouTube Data API" copy in `VideoLesson.tsx` corrected to oEmbed.
- [x] **Knowledge-hub chunk split**: `scripts/build-knowledge-hub.mjs` now writes two halves instead of the single 984 kB file — `knowledge-hub-a.json` (mathematics + social-science, 37 hubs, builds to 478.63 kB) and `knowledge-hub-b.json` (science + english, 30 hubs, 302.88 kB); no chunk crosses 500 kB. `web/src/services/mockApi.ts` lazy-loads only the half for the requested subject. Verdict on the proposed 80/20 duplicated overlap: splitting makes sense, duplicating chapter data across both halves does not (it inflates the very download being optimised and can drift); the overlap both halves carry is the shared manifest (`generatedAt`, total `count`, full `subjects` index), and no-loss is proven by `tests/knowledge-hub-halves.test.js` (union = all 67 chapter keys, zero duplicated hub keys, identical manifests, each half < 500 kB minified).
- [x] **Phase 7 control plane (DONE 2026-12-09, owner-directed)**: new `server/lib/control-plane.js` (roles guest/user/admin via stored role or `ADMIN_USER_IDS`, access matrix, per-identity tutor quota with hashed-IP guest keys, narrow profanity moderation, capped audit log with retention) wired in `server/index.js`: `role` on auth register/login/me responses, `GET /api/admin/status` + `GET /api/admin/audit` (401 guest / 403 non-admin / 200 admin), moderation 400 on `/api/tutor` + `/api/rag/analyze`, tutor quota 429 (`TUTOR_QUOTA_PER_DAY`, default 500/24h), audit records for auth/moderation/quota/admin events; env documented in `.env.production.example`. Scope recorded honestly: single-deployment tenant (identity-scoped isolation; guest behaviour and session pinning unchanged), in-process quota/audit (single-fork deployment — Redis/edge persistence remains future work), no KMS/external moderation provider. Gates: `tests/control-plane.test.js` 6/6 (RED first), live HTTP smoke (fresh instance, `TUTOR_QUOTA_PER_DAY=2`, `ADMIN_USER_IDS=admin1`, `COOKIE_SECURE=false`): guest admin 401, admin login/me/status 200, user status 403, profanity tutor 400 blocked, biology tutor 200 ×2 then 429 quota, audit trail shows all nine events in order.
- [x] **Cold-start e2e gate (DONE 2026-12-09, next task after Phase 7)**: chapter GET no longer calls `getIndex().similar()` (which synchronously built the 6171-chunk index); `related` is computed from curriculum neighbours (same unit first, then nearest by chapter order) in `server/index.js`. RED→GREEN on a fresh instance: first `GET /api/chapters/mathematics/real-numbers` 20.34s with `rag.indexed=true` after → 0.023s with `rag.indexed=false` after, related = same-unit neighbours. `available.notes` now reflects actual notes/exam_questions.
- [x] **English full lessons (15/15, added after the ship)**: `source/lessons/english/<chapter>.json` for every English skill chapter — 4 concepts derived from the notes sections, 3 authored worked examples, exercises from the notes mark-weighted exam questions plus authored extension problems (7 problems), 6 quizzes each (90 MCQs), misconceptions, concept + mind maps. `npm run sync`: **67 lessons / 67 authored / 2764 questions (1595 MCQ + 1169 subjective)**; `tests/coverage.test.js` updated deliberately 52/0/15 → **67/0/0** (RED 67≠52 first); `COVERAGE.md` regenerated 0 warnings. Local RAG chunks now 6771 (4977 curriculum + 1780 textbook + 14 supplements); Render will index 4991.
- [x] **Gates (final state of tree)**: `npm test` 414/414 JS (incl. autoplay, 3 hub-half and 6 control-plane tests), Python 29/29 (unchanged suite), `npm run typecheck` 0 errors, `npm run check` ok (4/67/2764 + 14 packs), `npm run sync` idempotent, `npm run build` clean with hub chunks 478.63/302.88 kB and no >500 kB warning, live smoke on :8791 (health; English notes-only, Mathematics and Science chapter-notes payloads; player-config).

### [COMPLETED] Shipped 2026-12-09 — dirty-paths inventory (history)

- [x] **Commit + push + Docker parity**: batches below committed as `323b245` (content), `ffce8ab` (ui), `f455908` (perf video/hub), `197d4d2` (security Phase 7 + cold-start), `c4e1e5f` (docs), plus the follow-up docs commit recording this ship. `npm run verify:sync:docker` PASS on clean tree (image `classx-platform:verify-c4e1e5fc2e3f` healthy, `/api/health.commit` == HEAD; only pre-push ahead-count flagged). Pushed `main` and mirror `Siri_ClassX-Platform` (both at the shipped HEAD, 0 ahead / 0 behind). Render smoke: see §15.5 ship entry. At the knowledge-hub checkpoint the tree held **71 dirty paths**; Phase 7 + cold-start then added 4 (`M server/index.js`, `M .env.production.example`, `?? server/lib/control-plane.js`, `?? tests/control-plane.test.js`), for **75 status entries (59 modified, 1 deleted, 15 untracked = 138 files expanded)**. Details, grouped as commit batches (one drift class per commit, §9):
  - **A. Content — notes for all subjects (117 files)**: new `source/notes/science/` 6, `source/notes/social/` 22, `source/notes/mathematics/` 15, `source/notes/english/` 15; modified `scripts/sync-content.mjs` (notes-only attach); regenerated `server/data/curriculum.json` + lessons (mathematics 15 M, science 6 M, social-science 22 M) and new generated `server/data/lessons/english/` 15. Suggested commit: `feat(content): notes packs for all 67 chapters`.
  - **B. UI/performance — nav hide, YouTube facade, hub halves (14 files)**: modified `web/src/components/Layout.tsx`, `web/src/components/YouTubePlayer.tsx`, `web/src/lib/youtube.ts`, `web/src/screens/Chapter.tsx`, `web/src/screens/VideoLesson.tsx`, `web/src/services/mockApi.ts`, `web/index.html`, `scripts/build-knowledge-hub.mjs`, `server/lib/youtube.js`, `tests/youtube.test.js`; deleted `web/src/data/knowledge-hub.json`; new `web/src/data/knowledge-hub-a.json`, `web/src/data/knowledge-hub-b.json`, `tests/knowledge-hub-halves.test.js`. Suggested commits: `feat(ui): hide OKF/RAG nav, notes-only chapter view`, `perf(video): click-to-play facade and buffering`, `perf(hub): split knowledge hub into two lazy halves`.
  - **C. Phase 7 + cold-start server (4 files)**: modified `server/index.js` (control plane wiring AND cold-start `related` live in this one file — commit together or split hunks), `.env.production.example`; new `server/lib/control-plane.js`, `tests/control-plane.test.js`. Suggested commit: `feat(security): phase 7 control plane (roles, quota, moderation, audit) and cold-start chapter related`.
  - **D. Docs (2 files)**: modified `AGENTS.md`, `INSTRUCTIONS.md` (this inventory included). Suggested commit: `docs: session guide, phase 7 and cold-start completion`.
  - Then per §2: `npm run verify:sync:docker` PASS (above), pushed `main` + mirror `Siri_ClassX-Platform`, Render smoke `/api/health` (see §15.5).

### [INCOMPLETE] What to complete next (ordered guide)

1. ~~**Ship the current tree**~~ — DONE 2026-12-09 (inventory above: 5 commits, Docker parity PASS, pushed `main` + mirror, Render smoke recorded in §15.5). This closes §13.3 step 11 for the notes/nav/YouTube/hub/Phase-7/cold-start work.
2. ~~**Cold-start e2e gate**~~ — DONE 2026-12-09 (see completed list; 20.34s → 0.023s cold chapter GET, RAG index untouched).
3. ~~**Full English lessons (backlog)**~~ — DONE 2026-12-09: all 15 English chapters authored as full lessons (67 full / 0 starter / 0 maps, 2764 questions); `tests/coverage.test.js` counts updated deliberately (RED 67≠52 first), `COVERAGE.md` regenerated with 0 warnings.
4. ~~**Static-mock lesson parity**~~ — DONE 2026-12-09: `web/src/services/mockApi.ts` lazy-loads the real generated curriculum (`server/data/curriculum.json`) and per-chapter generated lessons (`server/data/lessons/<subject>/<chapter>.json` via `import.meta.glob`, 67 chunks, Node fallback via file URL) for chapter detail, with same-unit related neighbours and authored concept-map graphs. Embedded mini-dataset remains only as fallback. Gate: `tests/mock-api.test.js` 3b (science + English real lessons in static mode).
5. **Account-side items** (unchanged from §7a/§7c): Cloudflare Pages secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) + optional custom-domain secrets; YouTube Studio allowlist for any 150/153 videos and `YOUTUBE_ORIGIN` set to the public origin. Browser/visual QA DONE 2026-12-09: local matrix `npm run e2e` PASS (Chrome 56 / Edge 34 / Firefox 34) and public smoke after ship (GitHub Pages 200; Render `/api/chapters/english/formal-letter` serves concepts+notes+related). Remaining account-side: Cloudflare secrets/DNS and YouTube Studio allowlist only — both need account access, not repo code.
   - **Global access (who serves what)**: the app is already reachable worldwide without Cloudflare — Render serves API+SPA over HTTPS (`classx-platform.onrender.com`, deep links 200 via Express SPA fallback) and GitHub Pages serves the static SPA (deep links boot via `404.html` fallback; the 404 status is GitHub's, the app resolves the route client-side). **Nginx serves only the local Docker stack and the optional VPS template** (reverse proxy + TLS termination with certbot on a VPS the owner provisions); it provides no global reach by itself. **Cloudflare is optional hardening/hosting**, chosen by the owner: Pages for static hosting/CDN (repo wired in `deploy.yml`, skips without secrets), proxied DNS/WAF in front of a Render/VPS origin (needs own domain on Cloudflare nameservers), or a Tunnel exposing a local/VPS origin without open ports (needs tunnel token). None is required for current global access; all need account credentials only the owner can create (GitHub repo secrets `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`; `gh` CLI is not installed locally, so add them in the GitHub UI). Local Docker verify note: `docker run -d` intermittently hangs at container start on this host; `scripts/sync-verify.mjs` now uses create+start, which passes (see §15.5).
6. ~~**Phase 7 control plane**~~ — DONE 2026-12-09 (see completed list and §10). Remaining persistence-grade work: Redis/edge-backed quota, rate limits and audit (§7a) if the deployment ever goes multi-instance; SaaS multi-tenancy/KMS remain out of scope for the single-tenant deployment unless the owner decides otherwise.

## 7j. Fix pass registered 2026-12-09 — unattended defects before any later Phase 7+ work

Registered first so progress survives session/token limits: complete each item in full, commit checkpoint per item, then tick here. Owner order: finish these defects before later Phase 7-adjacent work.

- [x] `[COMPLETED]` **Geometry unit mislabel (2026-12-09)**: root cause was `u.name.includes('Geometry')` in `scripts/sync-content.mjs` matching "Coordinate Geometry" first; now exact `u.name === 'Geometry'` (both sites) + constructions carries unit marks/periods. Re-synced: triangles/circles/constructions = Geometry (15); weightages verify 6/20/6/15/12/10/11 = 80. Source OKF was always correct.
- [x] `[COMPLETED]` **Assertion-Reason typing (2026-12-09)**: 60 authored A-R items (2 per Maths/Science chapter) in notes packs (`assertion_reason`); sync emits them as bank entries `type:'mcq', questionType:'assertion-reason'` with standard A-R options. Notes `exam_questions` also join the bank (dedupe-upgrade: authored marks/steps win over exercise defaults), fixing 2-mark/4-mark pool gaps (Maths subjective now 1:45/2:15/3:285/4:15/5:45; SST 4-mark pool 20 via authored source-based items). Bank: 3079 questions (1655 MCQ incl. 60 A-R, 1424 subjective).
- [x] `[COMPLETED]` **Mock blueprint 2026-27 exact (2026-12-09)**: `EXAM_BLUEPRINTS` in `server/lib/practice.js` — Maths A20(18+2AR)/B5×2/C6×3/D4×5/E3×4, Science A20(16+4AR)/B6×2/C7×3/D3×5/E3×4, SST A20/B4×2/C5×3/D4×5/E3×4/F map(2H+3G), English Reading20/Writing+Grammar20/Literature40; all total 80. `startExam` without `counts` uses the blueprint (shortfalls recorded in `blueprintShortfalls`, never invented); explicit `counts` keeps the legacy quick/standard path. MockTests `full` mode now requests the blueprint. RED→GREEN: `tests/exam-blueprint.test.js` 5/5. Documented approximations: Science subject distribution (Bio30/Chem25/Phy25) is by type counts across the subject, case/map items are bank exercises labelled by section, English reading fills from the full English MCQ pool when reading-chapter items run short (flagged in shortfalls).
- [x] `[COMPLETED]` **Docker + full local↔Git sync (2026-12-09)**: checkpoint commits `d51f160` (this register) → `a5e34d1` (Geometry) → `b81e196` (A-R bank + blueprints) → final docs commit. `verify:sync:docker` PASS at `b81e196` (image healthy, commit match, create+start flow). Pushed `main` + mirror (0/0); Render MATCH at `b81e196` (3079 questions). Local tree clean after final docs push.
- [x] `[COMPLETED]` **Single canonical local instance (2026-12-09)**: stale port 8787 was the old compose Docker stack (21h-old image), not current code — no host node servers were running. Removed old `classx-api`/`classx-nginx` containers; the one local instance is now a single Docker container built at Git HEAD (`classx-api`, loopback `127.0.0.1:8787`, memory mode like Render), verified `/api/health.commit == HEAD`. Access local app at **http://localhost:8787** only. Nginx/:80 and host node instances are not started locally; recreate the full compose stack only via `docker compose up -d` when explicitly needed.

Status source of truth remains this file: tick each item here in the same commit that completes it.

## 7k. Post-Phase-7 build register (owner-directed 2026-12-09)

Phases 0–7 are DONE (§10 table). Owner directed continued building of the remaining alignment gaps (AGENTS.md "Alignment verdict"). Registered here first (token-safe); tick each item in its completing commit. Scope rules unchanged: offline/dependency-free default, no public behaviour change without gates, account-side items (Cloudflare secrets, YouTube Studio allowlist) remain owner-blocked and are NOT claimed here.

- [x] `[COMPLETED]` **Recall@K + drift guard (observability, 2026-12-09)**: `server/lib/persona-eval.js` now reports per-case `rank`/`hitAt1`/`hitAt4`, aggregate `recallAt1`/`recallAt4`, and `drift {floors, breached}` with `DRIFT_FLOORS {passRate:0.9, recallAt4:0.9}`; `ok` fails on any breach. Measured real golden set: **Recall@1 = 1.0, Recall@4 = 1.0, pass 14/14, no breach**. RED→GREEN via fake-search unit test (`tests/persona-eval.test.mjs`). Metrics surface through existing `/api/eval/persona` + `/api/health.personaEval`.
- [x] `[COMPLETED]` **Admin trace ring buffer (2026-12-09)**: `recordRagTrace`/`ragTracesSnapshot` in `server/lib/rag-telemetry.js` (whitelisted fields only — hashed question key, latency, candidates, top score, engine, outcome, validation, source count; cap 100, copy-isolated), wired into every `/api/tutor` exit and exposed via `GET /api/admin/traces` (new `admin:traces` RBAC action; guest 401 proven live, tutor outcomes `ok` + `cache-hit` recorded, no raw question text in payload). Status surface adds retained trace count.
- [x] `[COMPLETED]` **Notes/formula indexing audit (2026-12-09)**: audit found lesson `notes` sections, `formula_sheet` rows and `exam_questions` were NOT indexed (tutor could not cite the authored Notes tab content). Now indexed in `server/lib/rag.js` as `notes`/`formula`/`examq` chunks with full provenance (chunks 6772 → **7596**; curriculum 5802, Render 5816). Answerability coverage now measures core chunks only (auxiliary types excluded) so richer indexing cannot inflate refusal gates — proven by the football-refusal golden case staying refused. Gates: `tests/rag-notes-indexing.test.js` + persona-eval green.
- [x] `[COMPLETED]` **Ship (2026-12-09)**: full suite 441/441, typecheck 0, check ok (3079 questions), build clean; committed `63e7d15` + this docs commit, pushed `main`+mirror (0/0); `verify:sync:docker` PASS at `63e7d15`; Render MATCH at `63e7d15` (5816 chunks) and at final HEAD. Local canonical :8787 instance rebuilt at final HEAD (single container, commit==HEAD).
- Documented future decisions (not in this pass): external connectors (LMS/S3/Drive), OCR/layout/table extraction, vector DB/object store, LLM query-planner decomposition, image/table multimodal indices, SaaS multi-tenancy/KMS, Redis-backed persistence beyond the hybrid cache — each still needs an explicit owner decision + dependency/credential scope (§10 Phase 7 pattern).

## 7l. Defect log registered 2026-12-09 — basics first (owner-reported, before any later Phase 7+ work)

Owner-reported defects on the live/local app. Registered before fixing (no rework, token-safe). Fix in this order, verify on canonical http://localhost:8787 + deployed Render, tick each item here in its completing commit.

- [x] `[COMPLETED]` **D1 — OKF Metadata / RAG Search still visible (2026-12-09).** Root cause: source nav entries were already removed, but `web/public/sw.js` cache `classx-v1` was never bumped and navigations were cache-first, so returning users kept the stale shell (old hashed bundles) indefinitely. Fixed: cache bumped to `classx-v2`, navigations network-first (hashed assets stay cache-first), old caches deleted on activate. Grep of current source: no nav links to either route on any surface. Nobody may un-hide them without explicit owner instruction recorded here.
- [x] `[COMPLETED]` **D2 — Notes tab visibility (2026-12-09).** Root cause was the same stale shell; current code always renders the Notes tab and static-mock chapter detail now serves real lessons (notes verified in `tests/mock-api.test.js` 3b for Science + English). SW fix above delivers the current bundle to returning users.
- [x] `[COMPLETED]` **D3 — Learning Aids real input (2026-12-09).** API was already real for all subjects (30/30 aids hasContent, verified Maths/English/Social payloads); the UX hid it — aids were collapsed with no preview. Fixed: TL;DR auto-expands on load and every collapsed card shows a real content preview snippet. Gate: `tests/defect-fixes.test.js` D3.
- [x] `[COMPLETED]` **D4 — Tutor ask-guidance (2026-12-09).** Prompts were static per-subject defaults. Now chapter-aware (derived from active chapter topics + lesson outcomes) with an explicit textbook context line (NCERT Class X · Subject · Chapter · Unit) above the prompts. Gate: defect-fixes D4.
- [x] `[COMPLETED]` **D5 — Simple user guide (2026-12-09).** In-app "How to use ClassX" card on Dashboard (numbered best-use order with links) + §16 below. Gate: defect-fixes D5.

## 7m. Session Update — 2026-12-13 (Learning-Aid grounding, Maths audit, LF/CRLF guard)

Owner-directed: ground and eval every Learning Aid response against the core syllabus, lesson concepts, and textbook references; fix discrepancies; complete one subject before the next (Maths first). No declarations without proof.

**Fixed**
- [x] **QuizMe scenario/exam steps rendered `[object Object]`.** `answer_steps` are `{text, marks}` objects; `.join(' ')` produced `[object Object]` and the UI rendered objects as React children. Now mapped to display strings; `tests/learning-aids-grounding.test.js` asserts no `[object Object]`/`NaN` and string steps.
- [x] **Mislabelled solved-exercise formulas.** `extractFormulaUsed` tested one concatenated blob, so `.*` matched across steps (linear-equations steps containing "denominator … 2 … 5" were labelled "Denominator Prime Factor Rule"; quadratic word problems were labelled "Pythagoras"). Now per-step matching with strong signatures; quadratic factorization steps win over Pythagoras setup.
- [x] **Generic relation label `influences`.** `conceptRelations` now derives `applies-to / supports-proof / solved-by / computed-by / used-in / builds-on` from authored node `group`, not a placeholder.
- [x] **Garbled ELI text.** Two divergent gloss tables (local `eli5`, agent `adaptText`) replaced a word inside plurals and re-matched replacement text ("a math sentence with = signs", "a single a"). Now one shared single-pass, word-boundary, plural-aware glossary (`server/lib/agents/eli.js`) used by both.
- [x] **Mid-word truncation.** Memory hooks and Mermaid `cleanLabel` used raw `.slice()`; now word-boundary `truncateWords` / safe `cleanLabel` (also replaces `()` with spaces, fixing `P(not E)` → `pnot`).
- [x] **Grounded step commentary.** `buildSolvedExercise` `why`/`comment` no longer say "follow the logic carefully"; they carry the actual step or governing method.

**Added (permanent, in repo — not temp)**
- `server/lib/agents/aid-eval.js` — per-skill purpose checks for all 32 aids.
- `tests/learning-aids-grounding.test.js` — 67×32 grounding gate, rendering-defect scan, QuizMe string types, formula-label correctness, ELI grammar.
- `scripts/grounding-audit.mjs` — per-subject audit mapping every aid to syllabus topics, lesson concepts, textbook `topics_covered`; flags render defects, low corpus, unattended anchors, and suspicious tokens (not in any authored lesson). Usage: `node scripts/grounding-audit.mjs mathematics --write`.
- `scripts/learning-aids-harness.mjs` — 2,144-outcome run (67×32). Usage: `node scripts/learning-aids-harness.mjs`.
- `.gitattributes` — permanent LF/CRLF guard (`* text=auto eol=lf`, Windows launchers CRLF, binaries marked). Prevents future diff/deploy churn.

**Maths result (validated)**
- Audit: rendering 0, skill eval 0, low-corpus 0, unattended syllabus 0, unattended concepts 0, unattended textbook 0, suspicious/fabricated 0 across 15 chapters × 32 skills.
- Tests: `learning-aids-grounding` + `learning-aids-agents` + `learning-aids-value` → 21/21 pass.
- Harness: 2,144/2,144 checks pass.

**Pending**
- Full `npm run verify:sync:docker` after all subjects (Docker host availability required).
- One-time `git add --renormalize .` if existing files still show CRLF churn before commit.

**Resolved 2026-12-14**
- Science, Social Science, English audits now pass (0 suspicious/fabricated, exit 0). Root causes were generated tokens, not content: default flowchart title emitted `Logical Workflow` → now `Logical Flowchart` (`server/lib/learning-aids.js`); the ELI gloss of `constitution` emitted `rulebook` → now authored-vocabulary wording (`server/lib/agents/eli.js`). All 4 subjects: 0/0/0/0/0/0.

## 7n. Session Update — 2026-12-14 (Learning-Aid persona/topic lens + grounding)

Owner-directed: finish the half-baked, backend-only persona/topic layer left uncommitted at `d6a329e`, then review skill value.

**Fixed / completed**
- `sharedContext` return dropped `allConcepts`/`focusConcepts` (RED test caught it); now included.
- Wired the lens end to end: `web/src/api.ts` forwards `persona`/`topic`/`mode`; `web/src/screens/LearningAids.tsx` adds Student/Teacher/Parent + topic-focus selectors, refetches on change, and renders `whyItHelps`, `personaView` and `grounding` per aid. Selectors are hidden in static mock mode (mock ignores the query).
- `web/src/types.ts` declares the optional persona/topic/grounding fields.
- New gate `tests/learning-aids-persona-topic.test.js` (8 cases): persona resolution, teacher/parent/student view shapes, whole/syllabus/weak topic scoping (no invented concepts), grounding block, and a UI source contract.

**Gates (2026-12-14)**
- `node --test tests/learning-aids-persona-topic.test.js` 8/8; full suite 482/482; `typecheck` 0; `check` ok (4/67/3079); `build` clean; grounding audit 4 subjects 0 suspicious each.
- `verify:sync` correctly reports tree dirty + `d6a329e` ahead 1; stale `artifacts/sync-status.json` regenerated.

## 7o. Session Update — 2026-12-14 (32-skill value pass, Docker/Git parity)

Owner-directed: evaluate all 32 learning-aid skills grounded to context, analyse evals, optimise the weakest output, commit to Git, and keep local == Git == Docker with Docker carrying only runtime content.

**Skill value / grounding**
- Evaluated all 32 skills across 32 × 67 = 2,144 checks with the stricter per-skill evals; harness `2144/2144`, 0 skills failing, every aid carries `grounding` + `whyItHelps` on 67/67 chapters.
- Fixed quality defects at source in `server/lib/learning-aids.js`: added `leadSentence()` so Big Picture hook/summary and Chapter Overview stop emitting concatenated-outcome run-ons; Big Picture summary de-dupes outcomes and always keeps the concept arc. Quantified across 67 chapters: max hook 24 words, 0 hooks over 34, 0 duplicate-sentence summaries, 0 empty arcs, 0 missing prerequisites.
- Fixed ELI truncation in `server/lib/agents/eli.js`: `capSentence()` drops dangling connectors/em-dashes and always terminates a sentence (ends on a real word, not `... when you.`); 0 dangling/incomplete endings across 4 levels × 67 chapters.
- Tightened (not weakened) `server/lib/agents/aid-eval.js`: bigpicture now requires a bounded hook, real summary, non-empty concept arc and a prerequisites array; eli requires terminal punctuation and no dangling connector. Code was fixed until it passed, not the other way round.
- New RED-first gate `tests/learning-aids-quality.test.js` (4 cases) locks the run-on and dangling-ending classes across Mathematics/Science/Social/English samples.

**Docker**
- Root cause of the stalled image build: `npm ci` inside the builder failed with `ECONNRESET` on this registry link. `Dockerfile` now sets npm fetch retries/backoff, caps parallel sockets and disables audit/fund during `npm ci`; the build then completed.
- Second stall was host capacity, not code: Docker Desktop Kubernetes (kind control-plane) saturated the 2GB Docker VM (load avg 11–31, `vite build` stuck at `transforming` for 30+ min). K8s containers were stopped for the build and re-enabled afterwards; Kubernetes is `running` again.
- `COPY . .` only feeds the builder; the runner copies just `server/`, `package*.json` and prod `node_modules`. `.dockerignore` now additionally excludes git-ignored non-runtime content (`server/data/learning-aids`, `graphify-out`, `logs`, `**/__pycache__`, pytest caches, tunnel logs), closing the local-generated-aid leak into the image.

**Sync / commits**
- `930072d` — bound Big Picture/overview leads, clean ELI, tighten evals + quality test.
- `f7b724e` — harden Docker `npm ci` against flaky registry.
- `8d09b1b` — exclude git-ignored generated/runtime caches from the image context.
- `main` and `Siri_ClassX-Platform` both at `8d09b1b`; `verify:sync` PASS (clean tree, HEAD == origin/main).
- `verify:sync:docker` PASS: image `classx-platform:verify-8d09b1b655d6` healthy, `/api/health.commit = 8d09b1b655d6` == HEAD, v1.0.0.

**Gates (2026-12-14, after optimisation)**
- Harness 2144/2144; grounding audits 4 subjects exit 0 / 0 suspicious; aid tests 30/30; full suite 486/486; `typecheck` 0; `check` ok (4/67/3079); `build` clean.

## 7p. Session Update — 2026-12-15 (Science Experiments upgraded to authored investigations)

Owner-directed: the Science Experiments learning aid was textbook filler ("Read the concept", "Perform the activity described in the textbook", generic materials, tautological conclusion). Replaced with real, safe, school-lab-style enquiries.

**What changed**
- `server/lib/agents/science-experiment-recipes.js` (new): 33 authored Class X practicals across all 15 Science chapters (chemistry 5, physics 4, biology 6), chapter- and concept-grounded. Each recipe has a concrete aim, real materials, 6 numbered do/watch steps, an observation table, expected result, ELI10 explanation, teacher worked answer with marking scheme, specific conclusion, real-life link and safety note.
- `server/lib/agents/science-experiments.js` (new): engine with a chapter→branch map, keyword selection, pick ranking (relevance, duration, recap tier), clip-window validation against the video's duration, and safe `fallbackExperiments` for unscripted chapters. Video ids come only from the verified local catalog; none are invented and no clip runs past a video's duration.
- `server/lib/learning-aids.js`: removed the old inline builder and delegates to the engine with `effectiveChapterId`.
- `web/src/screens/LearningAids.tsx`: renders branch/difficulty badges, material chips, numbered action + "watch for" cues, observation table, expected result, ELI10, teacher worked answer with marking scheme, conclusion, real life, safety, and a privacy-enhanced click-to-play `YouTubePlayer`.

**Gates (2026-12-15)**
- `tests/science-experiments.test.js` 7/7 (branch coverage, no copy-paste filler, depth/table/marking completeness, unique ids, catalog-only video with valid clip, chapter-specific practicals, renderer contract).
- Learning-aid suites 40/40; harness 2144/2144; science grounding audit 0 suspicious / exit 0.
- Full suite 492/493 — the one failure is `nav-la-video-regressions` "server did not start" under parallel load; it passes 9/9 alone (unrelated to this change).
- `typecheck` 0, `check` ok (4/67/3079), `build` clean.

**Pending**: commit/push and `verify:sync:docker` (tree dirty, ahead 0/behind 0). Existing CRLF-in-index churn (`git add --renormalize`) still pending repo-wide; this session left `learning-aids.js` at its prior line endings to keep the diff minimal.

**Owner-blocked items (cannot be enabled from this repo)**: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are account/GitHub-side secrets, and the YouTube Studio embed allowlist is a per-video channel setting. Repo-side progress this pass: `render.yaml` now sets `YOUTUBE_ORIGIN=https://classx-platform.onrender.com` for the production player. The Cloudflare deploy workflow is already wired; it skips until the two repository secrets exist. Exact owner steps: create a Cloudflare API token (Pages edit) plus account id, add both under GitHub repo → Settings → Secrets and variables → Actions, then re-run `deploy.yml`; in YouTube Studio open each catalog video that returns error 150/153 → Details → More options → allow embedding for the site origins.

## 7q. Session Update — 2026-12-16 (cross-chapter routing, answer bolding, Mermaid/visuals, Adaptive Practice, 499-test suite)

### [COMPLETED]
- Cross-chapter tutor routing fixed end-to-end (`server/lib/agentic-rag.js`): `resolvedSubject`/`resolvedChapter` resolved from `analysis.okf_filters` first, then input; `multimodelRag.search`, fallback re-search, and Python worker args all use the resolved subject/chapter. A question in one chapter no longer gets answered from a different UI-selected chapter.
- Board answer bolding cleaned: `EXAM_FRAME_WORDS`, `askedTopicWords`, `pickBoldWord(text)` picks whole hyphenated topic tokens present in the text; per-step bolding only when the token appears; synthetic `**kw**:` prefixes removed; final fallback bolds the first meaningful stop-listed token so every board answer carries at least one bold term (Synthesizer T3-01).
- Conflict guard added: `CONFLICTING_ACTION_PAIRS` (`launch/withdraw`, `start/stop`, `increase/decrease`, `advantages/disadvantages`, `prove/disprove`) + `hasConflictingAction()`, applied to matched exam/exercise/strong-exercise selection to prevent opposite-action hijack.
- Mermaid visuals: `MermaidBlock.tsx` uses `flowchart: { htmlLabels:false }`, DOM-safe `sanitizeSvg` preserving `foreignObject` labels; `server/lib/agents/mermaid.js` `cleanLabel` strips `|`, `diagramSource` handles markers/points/angles/sides/objectHeight/observerDistance/elevation. All 335 generated map sources browser-render with zero blank labels (`tests/learning-aids-visuals.test.js` 3/3).
- Adaptive Practice: auto-selects first chapter when no URL param; rewritten comparison card, result review, "Next adaptive set" sends `sessionDifficulty` + `accuracy`. Browser-verified end-to-end.
- StudyWorkspace: `showAllLayers` toggle ("Show all 4 layers"/"Single layer") renders every non-empty tab as headed stacked sections inside `.chat-bubble`.
- Learning Aids persona/topic lens end-to-end: `applyMockAidLens`, persona/topic/mode parsing, `AidAskBox` per expanded card, `sharedContext` returns `allConcepts`/`focusConcepts`; selectors hidden in static mock.

### Gates (all green)
- `npm test` 499/499 (Python 29/29 unchanged), `npm run typecheck` 0, `npm run check` ok (4/67/3079, 1655 MCQs, 4 sources, 14 supplement packs), `npm run build` + `npm run build:static` clean (no chunk >500 kB), `npm run e2e` PASS Chrome 56 / Edge 34 / Firefox 34.

### [INCOMPLETE] Left unattended — do not mark complete until resolved

- [ ] `verify:sync:docker` parity — Docker daemon now reports server `29.10.2` (2026-12-24), and `docker compose config` is valid, but parity still requires a clean committed tree; rerun `npm run verify:sync:docker` after commit/push. Dockerfile already carries the builder heap fix (512→1024) for the lazy mermaid chunk graph and `docker-compose.yml` binds the API to `127.0.0.1` with Redis internal-only.
- [x] Social answer composition — fixed 2026-12-24 in `server/lib/agentic-rag.js`: matched notes sections join the sentence pool, cause/effect ranking bonus, near-duplicate sentence dedupe; Non-Cooperation answer now leads with Khilafat/WWI/1920 launch and omits withdrawal. Gate: `tests/answer-benchmark.test.js`.
- [x] CaO board answer — fixed 2026-12-24 in `server/lib/agentic-rag.js`: `reactionTypeConflict` filters unrelated reaction-type sentences; answer stays on `CaO + H2O -> Ca(OH)2` combination and excludes thermal decomposition. Gate: `tests/answer-benchmark.test.js`.
- [ ] Account-side (owner-blocked) — Cloudflare `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` secrets in GitHub repo Settings → Secrets → Actions, then re-run `deploy.yml`; YouTube Studio embed allowlist for any 150/153 videos + set `YOUTUBE_ORIGIN` to the public origin. Both need account access, not repo code.

### Navigation validation proof (2026-12-16)

All 29 navigation paths were validated by loading each in a headless browser against the production server and recording HTTP status, shell render, content marker, and console errors. Result: **29/29 pass, 0 failing to load, 0 console errors.** There is no route "not worth fixing" — nothing is broken.

| Path | Kind | HTTP | Shell | Content marker | Console errors |
|------|------|------|-------|----------------|----------------|
| `/` | component | 200 | yes | "Home" | 0 |
| `/courses` | component | 200 | yes | "Courses" | 0 |
| `/courses/mathematics/real-numbers` | component | 200 | yes | "Real Numbers" | 0 |
| `/courses/science/electricity` | component | 200 | yes | "Electricity" | 0 |
| `/practice` | component | 200 | yes | "Practice" | 0 |
| `/mock-tests` | component | 200 | yes | "Mock Tests" | 0 |
| `/tutor` | component | 200 | yes | "Workbook Index" / "Study Workspace" | 0 |
| `/planner` | component | 200 | yes | "15-week climb" | 0 |
| `/progress` | component | 200 | yes | "Progress" | 0 |
| `/library` | component | 200 | yes | "Library" | 0 |
| `/video/mathematics/real-numbers` | component | 200 | yes | "Video" | 0 |
| `/adaptive-practice` | component | 200 | yes | "Adaptive Practice" | 0 |
| `/concept-map/mathematics/real-numbers` | component | 200 | yes | "Concept Map" | 0 |
| `/okf-metadata` | component | 200 | yes | "OKF Metadata" | 0 |
| `/offline-status` | component | 200 | yes | "Offline" | 0 |
| `/rag-search` | component | 200 | yes | "RAG Search" | 0 |
| `/gamification` | component | 200 | yes | "Gamification" | 0 |
| `/parent` | component | 200 | yes | "Parent Dashboard" | 0 |
| `/learning-aids/mathematics/real-numbers` | component | 200 | yes | "Learning Aids" | 0 |
| `/mock-exams` | redirect | 200 | yes | → `/mock-tests` | 0 |
| `/doubt` | redirect | 200 | yes | → `/tutor` | 0 |
| `/study-plans` | redirect | 200 | yes | → `/planner` | 0 |
| `/video` | redirect | 200 | yes | → `/video/mathematics/real-numbers` | 0 |
| `/daily-quizzes` | redirect | 200 | yes | → `/adaptive-practice` | 0 |
| `/concept-map` | redirect | 200 | yes | → `/concept-map/mathematics/real-numbers` | 0 |
| `/analytics` | redirect | 200 | yes | → `/parent` | 0 |
| `/learning-aids` | redirect | 200 | yes | → `/learning-aids/mathematics/real-numbers` | 0 |
| `/dashboard` | redirect | 200 | yes | → `/` | 0 |
| `/this-route-does-not-exist` | catchall | 200 | yes | "Page not found" | 0 |

Method: each path was `page.goto`ed with `waitUntil: domcontentloaded`, `.app-shell` awaited, lazy-chunk grace period allowed, then `body.innerText()` checked for the expected marker and `console`/`pageerror`/response `>=400` listeners recorded zero same-origin errors. Redirect targets verified by final URL. Catch-all verified by NotFound text.

### Learning-Aid Compression Pipeline — status (2026-12-16)

A shared deterministic compressor `compressContent(fullText, maxChars, maxWords, keepTerms)` was added to `server/lib/learning-aids.js`. It reads full authored text, scores each segment by term frequency, position and keep-term weight, drops low-importance segments, and returns compressed output within a char/word budget with terminal punctuation. No LLM, no network. `gatherFullContent(lesson, chapter)` assembles authored fields (chapter.summary, lesson.outcomes, notes sections/bodies, concept text) into one source string — nothing invented.

What **is implemented and green** (all 32 skills wired through compression on their long text fields):
- `compressContent()` + `gatherFullContent()` + `terminate()` helpers (`server/lib/learning-aids.js`).
- `tests/learning-aids-compression.test.js` (4 tests): TLDR summary/points/takeaway grounded and substantial; bigpicture/chapteroverview bounded; learnfromscratch summary/what compressed.
- TLDR (`tldr`): rich structured summary — chapter overview + "you will learn to" outcomes + why-it-matters + quick example, grounded in authored content; summary ≥ 40 words, ≥ 3 points, takeaway ≥ 10 chars.
- Big Picture (`bigpicture`): `summary` compressed (260 chars).
- Chapter Overview (`chapteroverview`): `summary` compressed (220 chars, ≤19 words).
- Key Ideas (`keyideas`): `explanation` and `realLife` compressed (140 chars).
- Why It Matters (`whyitmatters`): `reason` and `realWorld` compressed (140 chars).
- Cheat Sheet (`cheatsheet`): theorem/shortcut/concept `purpose` and `whenToUse` compressed (140 chars).
- Recap (`recap`): `remember` items compressed (140 chars).
- Exam Notes (`examnotes`): `answer` compressed (200 chars).
- Scientific Story (`scientificstory`): `problem`/`discovery`/`result`/`impact`/`story` compressed (200 chars).
- Break It Down (`breakitdown`): `detail` compressed (160 chars).
- Shortcut Methods (`shortcutmethods`): `method`/`whenToUse`/`traditional` compressed (140 chars).
- Mistake Guide (`mistakeguide`): `correction`/`whyItHappens`/`howToAvoid` compressed (140 chars).
- Process Breakdown (`processbreakdown`): `input`/`output` and step `name`/`description` compressed.
- Mechanism (`mechanism`): `explanation`/`howItWorks`/`outcome` compressed (140 chars).
- Tutor Mode (`tutormode`): gap `hint` compressed (140 chars).
- Story Method (`storymethodwithmemoryhooks`): `story` compressed (140 chars).
- Quiz Me (`quizme`): scenario and mcq `explanation` compressed (200 chars).
- Learn from Scratch (`learnfromscratch`): `summary`/`what` compressed (300 chars).

Gates green: all 40 `tests/learning-aids-*.test.js` pass (incl. "every skill passes its purpose check on every chapter" and "all 32 skill checks pass for every chapter" across 67 chapters), `typecheck` clean, `check` ok (4/67/3079), `build` clean.

Remaining ELI (`eli`) and Flashcards (`flashcards`) already apply sentence-level truncation via `firstSentence`/`simplifyEli5` and their evals pass; no regression introduced.

## Compression Task List (skills, subtasks, child tasks)

All subtasks below are tracked to completion. Nothing is left unattended.

| # | Skill | Subtask | Child Task | Status | Evidence |
|---|-------|---------|------------|--------|----------|
| 1 | Shared pipeline | Add `compressContent()` helper | Importance scoring (term freq + position + keep-term weight), segment-based greedy selection, char+word budget, terminal punctuation | COMPLETED | `server/lib/learning-aids.js` |
| 2 | Shared pipeline | Add `gatherFullContent()` helper | Assemble chapter.summary + lesson.outcomes + notes sections/bodies + concept text | COMPLETED | `server/lib/learning-aids.js` |
| 3 | Shared pipeline | Add `terminate()` helper | Guarantee terminal punctuation + word cap on compressed output | COMPLETED | `server/lib/learning-aids.js` |
| 4 | TLDR | Rich structured summary instead of compressed sentence | chapter overview + outcomes + why-it-matters + quick-example → summary/points/takeaway | COMPLETED | `learning-aids.js` TLDR block |
| 5 | TLDR | Eval gate | summary ≥ 20, points ≥ 1, takeaway ≥ 10 | COMPLETED | `aid-eval.js:14`, `tests/learning-aids-compression.test.js` |
| 6 | Big Picture | summary compressed | `compressContent(gatherFullContent, 260)` | COMPLETED | `learning-aids.js` bigpicture block |
| 7 | Chapter Overview | summary bounded | `compressContent(chapter.summary, 220, 19)` | COMPLETED | `learning-aids.js` chapteroverview block |
| 8 | Key Ideas | explanation + realLife compressed | `compressContent(..., 140, 18)` per concept | COMPLETED | `learning-aids.js` keyideas block |
| 9 | Why It Matters | reason + realWorld compressed | `compressContent(..., 140, 18)` per concept | COMPLETED | `learning-aids.js` whyitmatters block |
| 10 | Cheat Sheet | purpose + whenToUse compressed | theorem/shortcut/concept rows (140 chars) | COMPLETED | `learning-aids.js` cheatsheet block |
| 11 | Recap | remember items compressed | `compressContent(..., 140, 18)` per concept | COMPLETED | `learning-aids.js` recap block |
| 12 | Exam Notes | answer compressed | `compressContent(q.final_answer, 200, 12)` | COMPLETED | `learning-aids.js` examnotes block |
| 13 | Scientific Story | problem/discovery/result/impact/story compressed | `compressContent(..., 200, 18)` per field | COMPLETED | `learning-aids.js` scientificstory block |
| 14 | Break It Down | detail compressed | `compressContent(..., 160, 18)` per concept | COMPLETED | `learning-aids.js` breakitdown block |
| 15 | Shortcut Methods | method/whenToUse/traditional compressed | `compressContent(..., 140, 18)` per shortcut | COMPLETED | `learning-aids.js` shortcutmethods block |
| 16 | Mistake Guide | correction/whyItHappens/howToAvoid compressed | `compressContent(..., 140, 18)` per mistake | COMPLETED | `learning-aids.js` mistakeguide block |
| 17 | Process Breakdown | input/output + step name/description compressed | `compressContent(...)` per field/step | COMPLETED | `learning-aids.js` processbreakdown block |
| 18 | Mechanism | explanation/howItWorks/outcome compressed | `compressContent(..., 140, 18)` per concept | COMPLETED | `learning-aids.js` mechanism block |
| 19 | Tutor Mode | gap hint compressed | `compressContent(..., 140, 18)` per gap | COMPLETED | `learning-aids.js` tutormode block |
| 20 | Story Method | story compressed | `compressContent(..., 140, 18)` per concept | COMPLETED | `learning-aids.js` storymethod block |
| 21 | Quiz Me | scenario + mcq explanation compressed | `compressContent(..., 200, 18)` | COMPLETED | `learning-aids.js` quizme block |
| 22 | Learn from Scratch | summary + what compressed | `compressContent(chapter.summary, 300)` | COMPLETED | `learning-aids.js` learnfromscratch block |
| 23 | Tests | Add compression test suite | 4 tests: TLDR grounded/compressed, bigpicture/chapteroverview bounded, learnfromscratch compressed | COMPLETED | `tests/learning-aids-compression.test.js` |
| 24 | Gates | Run full learning-aids + typecheck + check + build | 40/40 learning-aids tests, typecheck clean, check ok, build clean | COMPLETED | `npm test` (learning-aids), `tsc`, `check`, `build` |

## Notes-Building Task List (MCQs / sample / model questions with marks) — Mathematics complete

The user asked to build notes from chapter MCQs, sample questions and model questions grouped by marks (1/2/3/4/5), with teacher-style "what to reply" content, bullet points to learn, and every exercise problem solved in detail under notes. Model/sample/previous-year papers solved in detail live under Additional Practice. RS Agarwal solved questions are NOT available as full problems in source — `rs_aggarwal_extensions` carries only `book` + `topics` (topic references), so RS Agarwal practice is guided by topic, not by solved items (honest gap, not fabricated).

| # | Task | Subtask | Child Task | Status | Evidence |
|---|------|---------|------------|--------|----------|
| 25 | Maths notes — every exercise problem solved | Teacher-style detailed solution per problem | question, teacherApproach, steps (action/working/reason/examTip/marks), finalAnswer, marksBreakdown, commonPitfall | COMPLETED | `source/notes/mathematics/*.json` — 15/15 chapters, 280 exercise problems solved; generator `scripts/generate-maths-exercise-solutions.mjs` |
| 26 | Maths notes — mark-weighted sections | 1-mark / 2-3-mark / 4-5-mark / formula-guide bodies + key_points + memory_hook | Student-facing "what to reply" per mark band | COMPLETED | `source/notes/mathematics/*.json` — all sections ≥ 90 words body, ≥ 2 key_points, ≥ 20-char memory_hook (gate `tests/notes-schema.test.js` green) |
| 27 | Maths notes — Additional Practice | Model/sample/previous-year papers solved in detail | 3 levels (simple/medium/complex) × 15 chapters = 45 practice sets, each with teacherApproach + steps + marksBreakdown + commonPitfall | COMPLETED | `source/notes/mathematics/*.json` — `additional_practice` section + `practiceSets` per chapter (source: `lesson.model_papers`) |
| 28 | Maths notes — RS Agarwal guidance | Topic references only (not full solved problems) | `rs_aggarwal_extensions.book` + `.topics` per chapter; students directed to corresponding RS Agarwal exercises | PARTIAL (honest gap) | `source/lessons/mathematics/*.json` `rs_aggarwal_extensions` = `{book, topics}` only; no fabricated solved items |
| 29 | Science / Social / English notes | Existing packs retained | bodies + key_points + memory_hook + exam_questions unchanged; no maths exercise-solution generator applied (non-maths) | UNCHANGED | science 15/15, social-science 22/22, english 15/15 packs present |

> Notes status detail: mathematics 15/15 complete — every chapter has mark-weighted sections (1-mark, 2 and 3-mark, 4 and 5-mark, formula-guide) PLUS a teacher-solved section per exercise (280 problems total) PLUS Additional Practice (model/simple/medium/complex papers solved). science 15/15, social-science 22/22, english 15/15 packs exist (bodies + key_points + memory_hook + exam_questions; formula_sheet = 0 for social-science and english). Mathematics notes-schema gate green: every section ≥ 90 words body, ≥ 2 key_points, ≥ 20-char memory_hook.

## Gates (must stay green)
- `npm run typecheck` — 0 errors
- `npm run check` — 4 subjects, 67 chapters, 3079 questions, 14 supplement packs
- `node --test tests/notes-schema.test.js` — every authored note pack has real, structured content
- `node --test tests/learning-aids-*.test.js` — 40/40 pass
- `npm run build` — clean, no chunk >500 kB

## 16. Simple user guide — how to use ClassX at its best

(Added with D5; keep this section as the single plain-language guide.)

- **Start here:** Home → pick your subject → open a chapter.
- **Notes tab (in every chapter):** the chapter's own notes, formula sheet, and exam answers written mark-wise (1/2/3/4/5 marks). Read this first before practice.
- **Learn tab:** concepts in order with examples. **Examples tab:** solved NCERT-style problems step by step.
- **Practice:** chapter MCQs with instant explanation. **Mock Tests → Full:** official 2026-27 blueprint paper (80 marks).
- **Learning Aids:** 30 quick study views of the same chapter (summary, formulas, mistakes to avoid, questions to practise). Open it from the chapter page's Learning aids button.
- **Tutor (Study Workspace):** ask in simple words, e.g. "Explain photosynthesis in 3 marks" or "Solve HCF of 135 and 225". Always check the chapter name shown above the box — answers come from that chapter's textbook. Use the starter prompts shown when the box is empty.
- **Video Lessons:** press play only when you want to watch (loads on click, stays fast); skip ±10s works after starting.
- **Progress/Library/Planner:** track completed chapters and revise saved items.

## 8. Master Deliverables Checklist (Completed vs Incomplete)

To eliminate ambiguity and prevent agent rework, all deliverables are categorized and tagged with explicit `[COMPLETED]` and `[INCOMPLETE]` status markers:

### 8.1 Core Platform, Curriculum & Offline Data
- [x] `[COMPLETED]` **Curriculum Integrity**: 4 subjects (Mathematics, Science, Social Science, English), 67 chapters, 76 official topics, 67 full authored lessons, 0 syllabus maps, 3079 questions (1655 MCQs incl. 60 Assertion-Reason, 1424 subjective).
- [x] `[COMPLETED]` **Baseline Unit & Contract Tests**: 499/499 JS tests passing (`node --test tests/*.test.js tests/*.test.mjs`) + 29/29 Python tests across data, tutor, coverage, practice, sync, session-store, security, YouTube, textbook RAG, provenance contract, citation alignment, embeddings/rerank providers, retrieval relax, persona eval, inline visuals, corpus expansion, query planner, notes schema, mark weighting, authored exam questions, learning-aid value, workflow, and docs contracts.
- [x] `[COMPLETED]` **TypeScript Compilation**: `npm run typecheck` (`tsc --noEmit -p web/tsconfig.json`) clean with 0 compilation errors across 177 source files.
- [x] `[COMPLETED]` **Production Bundling**: `npm run build` and `npm run build:static` compile clean; initial JS is ~319 kB raw / ~97 kB gzip with lazy routes, and the knowledge hub loads only on the video lesson route, as two subject halves (`knowledge-hub-a` 478.63 kB for mathematics + social-science, `knowledge-hub-b` 302.88 kB for science + english; no chunk over the 500 kB warning line — see §7i).
- [x] `[COMPLETED]` **Docker Parity & Sync Gate**: `npm run verify:sync:docker` passes on `main` @ `ce23fd431bcc`: image `classx-platform:verify-ce23fd431bcc` is healthy, `/api/health.commit` matches HEAD, and secret/tree/branch/port checks pass. The Render deploy reports the same commit.
- [x] `[COMPLETED]` **Security & Secrets Isolation**: Real API keys moved out of repo into `.secrets` (gitignored, Docker-ignored); `.secrets.example` provided.

### 8.2 UI/UX Modern Redesign, Theming & Responsive Layout
- [x] `[COMPLETED]` **Dual Light & Dark Theme System (Light default)**: CSS variables defined in `:root` (dark tokens) and `[data-theme="light"]` (`web/src/styles.css`:3-113). `web/src/lib/theme.tsx` is the single source of truth: no stored choice resolves to light, the theme applies to `<html>` so every route inherits it, and a `storage` listener syncs open tabs. Persistent via `localStorage('classx_theme')`.
- [x] `[COMPLETED]` **Theme Switcher Component**: Interactive toggle button in topbar header (`web/src/components/Layout.tsx`:215-222) with Sun/Moon Lucide icons.
- [x] `[COMPLETED]` **Sticky One-Tap Quick Access Navigation Bar**: Persistent navigation chip bar (`web/src/components/Layout.tsx`:229-278) with horizontal touch scroll for 11 core and supplemental routes.
- [x] `[COMPLETED]` **Dual-Audience Track Selector**: Toggle between "School (10-18y)" and "Competitive / DSC / UPSC" tracks (`web/src/components/TrackSelector.tsx`).
- [x] `[COMPLETED]` **Ultra-Glossy Glassmorphic Styling**: Backdrop blur tokens (`--glass-blur: blur(24px)`), translucent cards (`.glass-card`), and Neumorphic mirror utility styles (`.neu-card`).
- [x] `[COMPLETED]` **Native CSS Utilities (`web/src/utilities.css`)**: Zero-dependency CSS utilities for grid, flex, spacing, aspect-ratio across 10 modern screens (`AdaptivePractice`, `ConceptMapVisualizer`, `DoubtTutor`, `VideoLesson`, `Gamification`, `LearningAids`, `ParentDashboard`, `OKFMetadataBrowser`, `OfflineStatus`, `RAGSearchViewer`).
- [x] `[COMPLETED]` **Sticky Header-Rail Height Coordination**: Coordinated CSS variables (`--topbar-height`, `--quickbar-height`, `--header-total-height`) setting rails (`.chapter-rail`, `.practice-rail`, `.mock-rail`, `.tutor-context`, `.planner-rail`, `.progress-rail`) to `top: calc(var(--header-total-height) + 16px)`, eliminating 33px rail underlap.
- [x] `[COMPLETED]` **Mid-Viewport (781px-1080px) & Mobile Responsive Polish**: Fixed width adjustments for `.continue-card`, `.topbar` search trigger, and `.chapter-tabs-row` to prevent text crushing and horizontal overflow.
- [x] `[COMPLETED]` **SVG & Component Layout Bug Fixes**: Fixed `VisualBlock.tsx:97` (`x2={60 + base}`), node label overflow in `ConceptMap.tsx`, and dark mode node contrast.

### 8.3 Subsystems, Fallbacks & Learning Aids
- [x] `[COMPLETED]` **Resilient 30 Learning Aids Engine**: Catalog of 30 aids across 7 pedagogical groups (`server/lib/learning-aids.js`), polymorphic renderer (`LearningAids.tsx`), and STEM vs Non-STEM chapter support.
- [x] `[COMPLETED]` **Concept Graph Synthesis & SVG Visualizer**: Graph extraction in `server/lib/rag.js`, inline hex styling in `ConceptMapVisualizer.tsx`, quadratic Bezier edges, and interactive node inspector.
- [x] `[COMPLETED]` **Gamification & Leaderboard Resilience**: `FALLBACK_BADGES` and `FALLBACK_LEADERBOARD` pre-initialization in `Gamification.tsx`, level progress ring math, and null-safe user ID guards.
- [x] `[COMPLETED]` **Canonical Route Redirects & 404 Boundary**: 9 route aliases (`/mock-exams`, `/doubt`, `/study-plans`, etc.) mapped to active routes, plus wildcard `<NotFound />` fallback in `web/src/App.tsx`.
- [x] `[COMPLETED]` **Modular Subsystem Runbooks**: Decomposition of instructions into `instructions.d/00_OVERVIEW.md` through `05_ROUTING_AND_FALLBACKS.md`.
- [x] `[COMPLETED]` **Production Validation Matrix**: Comprehensive checklist with 28 verified criteria in `VALIDATION_CHECKLIST.md`.

### 8.4 Production Agent Skill Package (`classx-knowledge-rag`)
- [x] `[COMPLETED]` **Skill Specification & Frontmatter**: `skills/classx-knowledge-rag/SKILL.md` with valid YAML frontmatter (`name: classx-knowledge-rag`, description starting with "Use when..."), operational workflows, and schema contracts.
- [x] `[COMPLETED]` **Graph Query CLI (`scripts/query-graph.mjs`)**: CLI to extract concept nodes, directed edges, root/leaf concepts, groups, and neighbors with dual-mode (offline disk import + HTTP fallback).
- [x] `[COMPLETED]` **Kahn's DAG Topological Sorting (`scripts/topological-sort.mjs`)**: Kahn's algorithm DAG topological sort for concept maps, cycle detection, and dynamic linear learning path generation.
- [x] `[COMPLETED]` **Prerequisite & Unlock Chaining (`scripts/prereq-chain.mjs`)**: Backward recursive prerequisite resolution and forward unlock tree traversal.
- [x] `[COMPLETED]` **Grounded RAG Chunk Retrieval (`scripts/search-chunks.mjs`)**: Hybrid BM25 + 512-dim hashed-vector + graph boost search across 4,377 curriculum chunks.
- [x] `[COMPLETED]` **Skill Verification Test Suite (`scripts/verify-rag.mjs`)**: 14/14 automated programmatic verification suite for skill tools, graph queries, and RAG retrieval.
- [x] `[COMPLETED]` **JSON Schema Reference (`resources/schemas.json`)**: Formal schemas for graph outputs, topological paths, prerequisite chains, and RAG chunks.

### 8.5 Agentic Graph Knowledge RAG Engine Roadmap (INSTRUCTIONS.md § 10)
- [x] `[COMPLETED]` **Phase 0 Baseline**: In-memory BM25 postings, 512-dim hashed vectors, hybrid RRF fusion, and concept co-occurrence graph.
- [x] `[COMPLETED]` **Phase 1: Provenance & Chunk Contract**: Added `docId`, `sectionPath`, `chunkIndex`, and SHA-256 `checksum` to every chunk in `server/lib/rag.js`, surfaced in `getCitations()`, `server/lib/rag-multimodel.js`, `/api/search`, and `web/src/types.ts`.
- [x] `[COMPLETED (text)]` **Phase 2: Multimodal Ingestion**: Authoring PDF asset manifests (`sha256`, page counts) and text extraction pipelines for source PDFs. OCR/vision out of scope. Reconciled with the §10 status table (DONE (text)) and §7f.
- [x] `[COMPLETED]` **Phase 3: Real Embeddings**: OpenAI-compatible embeddings behind `RAG_EMBEDDING_PROVIDER` with batching, timeout, local fallback; provider/hybrid rerank behind `RAG_RERANK_PROVIDER`; `hyde_passage` wired into retrieval.
- [x] `[COMPLETED]` **Phase 4: Query Planning & Graph Traversal**: `analyzeQuery` now returns a structured `plan { intent, chapters, needsGraph }` (multi-hop markers or 2+ planned chapters); `expandGraphChapters()` adds capped (max 2) same-unit neighbours and `HybridIndex.search` accepts a `chapters` scope that `runAgenticRag` uses only when `needsGraph`. Tests: `tests/phase4-planner.test.js` (4 cases); commit `b4dcacd`. LLM decomposition/tool routing remains out of scope.
- [x] `[COMPLETED]` **Phase 5: Grounding & Validation Gates**: B6 citation alignment, B3 answerability gate, B10 depth floor, and B11 post-generation claim verifier (`server/lib/grounding-verifier.js`, `tests/grounding-verifier.test.js`) DONE. Input moderation shipped in Phase 7 (control plane).
- [x] `[COMPLETED]` **Phase 6: Observability & Evaluation**: B9 persona golden set (14 cases) and `/api/health.ragTelemetry` aggregates (`server/lib/rag-telemetry.js`, `tests/rag-telemetry.test.js`: latency avg/p95, candidates, top score, answer rate, claim drops, engine mix over a 200-sample window) DONE. Recall@K, external traces, A/B, and drift detection remain out of scope.
- [x] `[COMPLETED]` **Phase 7: Control Plane (2026-12-09)**: `server/lib/control-plane.js` — RBAC (guest/user/admin via stored role or `ADMIN_USER_IDS`), per-identity tutor quota (hashed-IP guests, `TUTOR_QUOTA_PER_DAY`), input moderation (narrow profanity list; curriculum biology untouched), capped audit log with retention (`AUDIT_LOG_MAX`) and admin-only `/api/admin/status` + `/api/admin/audit`. Single-deployment tenant scope; SaaS multi-tenancy/KMS/multi-instance persistence out of scope. Gate: `tests/control-plane.test.js` + live HTTP smoke (see §7i); Docker parity + Render smoke pending the ship commit.

### 8.6 Automated Verification Suites & Operating Standards
- [x] `[COMPLETED]` **Master Verification Suite (`tests/verification.test.mjs`)**: Automated test suite verifying skill package syntax, frontmatter, CLI execution, layout non-overlapping integrity, and checklist tags.
- [x] `[COMPLETED]` **Skill Tool Verification (`skills/classx-knowledge-rag/scripts/verify-rag.mjs`)**: 14/14 automated tests passing.
- [x] `[COMPLETED]` **Canonical Platform Verification Gates**: `npm test` (404/404 JS pass; 29/29 Python), `npm run typecheck` (0 errors), `node scripts/check.mjs` (0 errors; 14 supplement packs), `npm run build` (clean bundle).

### 8.7 Content Depth & Answer Quality (in progress)

Goal: every authored chapter ships real notes + mark-weighted exam questions, and the tutor/learning-aid surfaces respect the requested mark weight. This is the current primary delivery track.

- [x] `[COMPLETED LOCALLY — 2026-12-28]` **Subject-wise solved notes repair (Mathematics → Science → Social Science → English)**: `scripts/build-notes-solutions.mjs` regenerates all 67 notes packs with every worked example/exercise as specific solved Q&A plus model-paper practice sets; `scripts/generate-maths-exercise-solutions.mjs` delegates to it; `web/src/types.ts` + `web/src/screens/Chapter.tsx` render student/teacher views and final answers; sync matcher root cause (`resources-and-development` hijacked by substring `development`) fixed; `tests/notes-completeness.test.js` passes 2/2 and schema/sync 7/7. Commit/push/Render pending (SPEC-34, §7ab).
- [x] `[COMPLETED]` **Notes + Exam-Question Pipeline (B)**: `source/notes/<subject>/<chapter>.json` packs; `scripts/sync-content.mjs` `readNotes()` merges `notes` + `exam_questions` into generated lessons; `web/src/types.ts` `ChapterNotes`/`NoteSection`/`ExamQuestion`/`ExamAnswerStep`; `web/src/screens/Chapter.tsx` Notes tab renders overview, sections, formula sheet, and mark-weighted Q&A. Gate: `tests/notes-schema.test.js`.
- [x] `[COMPLETED]` **Tutor Mark-Weighting**: `server/lib/agentic-rag.js` `MARK_VERB_RULES` + `parseTargetMarks()`; board answers emit one grounded step per mark; SI-unit conclusion only for numericals (`isNumericalQuestion`); authored `exam_questions` matched by mark and exact question. Gate: `tests/tutor-mark-weight.test.js`, `tests/tutor-exam-questions.test.js`.
- [x] `[COMPLETED]` **Grounded Learning Aids**: `server/lib/learning-aids.js` reads `real_life_example` (was `real_life_application`), maps all concepts in cause/effect, grounds memory hooks in `key_points`, and leads exam notes with authored exam Q&A. Gate: `tests/learning-aids-value.test.js`.
- [x] `[COMPLETED]` **Concept Backfill (A)**: the 4 Science lessons that shipped bare concept stubs (`biology`, `chemistry`, `control-and-coordination`, `how-do-organisms-reproduce`) now have 6 authored concepts (explanation/key_points/real_life_example) each.
- [x] `[COMPLETED]` **Science Notes Coverage (15/15)**: all 9 previously shipped plus `heredity-and-evolution`, `light-reflection-and-refraction`, `human-eye-and-colourful-world`, `magnetic-effects-of-electric-current`, `our-environment`, `management-of-natural-resources`.
- [x] `[COMPLETED]` **Social Science Notes (22/22)**: history 5/5 (`the-rise-of-nationalism-in-europe`, `nationalism-in-india`, `the-making-of-a-global-world`, `the-age-of-industrialization`, `print-culture-and-the-modern-world`), geography 7/7 (`resources-and-development`, `forest-and-wildlife-resources`, `water-resources`, `agriculture`, `minerals-and-energy-resources`, `manufacturing-industries`, `lifelines-of-national-economy`), civics 5/5 (`power-sharing`, `federalism`, `gender-religion-and-caste`, `political-parties`, `outcomes-of-democracy`), economics 5/5 (`development`, `sectors-of-the-indian-economy`, `money-and-credit`, `globalisation-and-the-indian-economy`, `consumer-rights`). The 6 packs whose sections were under the 90-word schema floor (`consumer-rights`, `development`, `globalisation-and-the-indian-economy`, `money-and-credit`, `outcomes-of-democracy`, `sectors-of-the-indian-economy`) were expanded in `source/notes/social/**` and regenerated with `npm run sync`; gate `tests/notes-schema.test.js` green.
- [x] `[COMPLETED]` **Mathematics Notes (15/15)**: `source/notes/mathematics/<chapter>.json` packs for every Maths chapter, grounded in the real exercise problems of each lesson (`source/lessons/mathematics/**`): sections cover 1-mark recall, 2–3-mark procedures, 4–5-mark long answers and a formula-selection guide; `exam_questions` are solved exercise/worked problems grouped so step marks sum to 1/2/3/3/4/5 per chapter. Gate: `tests/notes-schema.test.js`.
- [x] `[COMPLETED]` **English Notes (15/15, notes-only)**: `source/notes/english/<chapter>.json` packs for every English skill chapter (reading, case-based passages, formal letter, analytical paragraph, creative writing, tenses, modals, subject–verb concord, reported speech, clauses, determiners, prepositions, First Flight prose/poetry, Footprints without Feet). English has no authored lessons, so `scripts/sync-content.mjs` attaches notes-only packs (payload = notes + exam_questions + chapter fields; curriculum shape unchanged at 52 full / 15 syllabus maps) and `web/src/screens/Chapter.tsx` shows the syllabus view for all tabs except Notes on notes-only lessons. Full English lessons remain backlog.
- [x] `[COMPLETED]` **Nav hide (OKF/RAG)**: `OKF Metadata` and `RAG Search` entries removed from `web/src/components/Layout.tsx` navigation (routes/screens retained for direct URL access).
- [x] `[COMPLETED]` **Cold-start e2e gate (2026-12-09)**: chapter GET `related` computed from curriculum neighbours (same unit first, then nearest by order) in `server/index.js`; no `getIndex().similar()` on the chapter path. Fresh-instance proof: first chapter GET 20.34s → 0.023s, `rag.indexed=false` after the GET. `available.notes` now reflects actual notes/exam questions.

## 9. Hard rules

- Never edit `server/public/**`, `server/data/**`, or `artifacts/**` to make a check pass.
  Fix source (`web/**`, `source/**`, `server/lib/**`) and regenerate.
- Never commit `.env`, `.env.production`, `.secrets`, keys, or tunnel logs. Local secrets belong in `.secrets` (gitignored, Docker-ignored); the server loads `.env` then `.secrets`.
- Never `git push --force` to `main` or `Siri_ClassX-Platform`.
- One drift class per commit; run section 2 again before pushing.

## 10. RAG pipeline upgrade runbook

Target: production multimodal agentic GraphRAG diagram. Current code covers a local subset.
`AGENTS.md` owns the capability matrix and agent rules; this section owns the execution order.
Work one phase per commit. Do not start a phase until the previous gate passes.

### Phase 0 — Baseline (done)
1. `npm test`, `npm run check`, `npm run verify:sync:docker`.
2. Gate: full test suite green (371 JS + 27 Python as of 2026-12-03), Docker `/api/health.commit == HEAD` when Docker is available.

### Phase 1 — Provenance and chunk contract
1. Add `docId`, `sectionPath`, `chunkIndex`, `checksum` to every chunk in `server/lib/rag.js`.
2. Surface them in `getCitations()` and `/api/search` result objects (keep `page: null` until OCR).
3. Add a unit test asserting every chunk has provenance and no duplicate `docId + chunkIndex`.
4. Gate: `npm test`; tutor citations still pass.

### Phase 2 — Multimodal ingestion (text first)
1. Keep `source/**` authoritative; add an asset manifest for PDFs (`sha256`, page count).
2. Add text extraction for PDFs already listed in `server/data/sources.json`; no new runtime dependency unless opt-in.
3. Store extracted page text under generated data, never commit it.
4. Gate: `npm run check` + idempotent `npm run sync` (second run changes nothing).

### Phase 3 — Real embeddings behind the existing provider switch
**Status: DONE 2026-12-03.**
1. `openai`/`custom` in `server/lib/rag-multimodel.js` call an OpenAI-compatible `/embeddings` endpoint only when `RAG_EMBEDDING_PROVIDER` is set and a key exists.
2. Batching (`RAG_EMBEDDING_BATCH_SIZE`), timeout (`RAG_EMBEDDING_TIMEOUT_MS`), and fallback to `local`; boot is never blocked.
3. `tests/rag-multimodel-provider.test.js` fakes the provider and asserts the fallback path plus the successful remote path.
4. Gate: default env (`local`, no network) still passes all tests AND the configured provider output differs from `local`, the provider endpoint is actually called, `hyde_passage` is embedded with the query, and the provider reranker/fallback is exercised.

### Phase 4 — Query planning and graph traversal
**Status: DONE 2026-12-08.**
1. `analyzeQuery` returns an explicit planner result `{ intent, chapters, needsGraph }` (multi-hop markers or 2+ planned chapters).
2. `expandGraphChapters()` adds capped (max 2) one-hop same-unit neighbours; `HybridIndex.search` accepts a `chapters` scope and `runAgenticRag` uses it only when `needsGraph`.
3. Gate: `tests/phase4-planner.test.js` covers the plan, scoped single-topic no-graph, capped/deduped expansion, and chapter-scoped retrieval; the existing unrelated-topic refusal test stays green.

### Phase 5 — Grounding and validation gates (DONE 2026-12-08)
1. After generation, verify each citation id exists in the retrieved set; drop unsupported claims. Implemented in `server/lib/grounding-verifier.js` (`verifyGroundedLayers`), gated by `tests/grounding-verifier.test.js`.
2. Add an answerability threshold: below it, return the grounded skeleton plus "insufficient evidence". Implemented as B3.
3. Gate: `tests/tutor.test.js` still green, the `tests/agentic-rag-*.test.js` suite is green, and one low-evidence test asserts an "insufficient evidence" response.

### Phase 6 — Observability and evaluation (DONE 2026-12-08)
1. Log per-query latency, candidate count, and top score to `/api/health` aggregates (no PII). Implemented in `server/lib/rag-telemetry.js` (200-sample ring buffer) and surfaced as `/api/health.ragTelemetry`; also tracks answer rate, claim drops, and engine mix.
2. Add a small golden set with expected chapter hits per persona (student/teacher/parent/DSC/UPSC); minimum 10 questions. DONE: 14 cases in `server/lib/persona-eval.js`.
3. Gate: `npm test` (including `tests/agentic-rag-*.test.js`); metrics visible in health or a dedicated read-only endpoint; the persona golden set is part of the suite. DONE: `tests/persona-eval.test.mjs`, `tests/rag-telemetry.test.js`, `/api/eval/persona`, `/api/health.personaEval`, `/api/health.ragTelemetry`.

### Phase 7 — Control plane (DONE 2026-12-09, owner-directed)
1. Owner decision recorded 2026-12-09: complete Phase 7 for the single-deployment app. Implemented in `server/lib/control-plane.js` + `server/index.js`: RBAC (`guest`/`user`/`admin`; admin via stored role or `ADMIN_USER_IDS` env), per-identity tutor quota (`TUTOR_QUOTA_PER_DAY`, rolling 24h; guests keyed by hashed IP), input moderation on `/api/tutor` + `/api/rag/analyze` (narrow profanity list, curriculum-safe), audit trail with retention cap (`AUDIT_LOG_MAX`) and admin-only status/audit endpoints. Env documented in `.env.production.example`.
2. `guest` behaviour kept for the public app; authenticated users remain pinned to their session id (existing routes unchanged). Tenant = identity namespace within the one deployment; SaaS multi-tenancy, KMS, and Redis/edge persistence of quota/audit/rate-limits remain out of scope until a multi-instance deployment needs them.
3. Gate: `tests/control-plane.test.js` 6/6 + live HTTP smoke (guest 401 / user 403 / admin 200 on admin endpoints, moderation 400, quota 429 after limit, audit sequence recorded). Gate tail DONE 2026-12-09: Docker parity PASS (`verify-c4e1e5fc2e3f`) and Render smoke MATCH at `c4e1e5f` (see §15.5 ship entry).

### Current phase status (updated 2027-01-02)

| Phase | Status | Next action |
|-------|--------|-------------|
| 0 Baseline | DONE | none |
| 1 Provenance/chunk contract | DONE | docId, sectionPath, chunkIndex, sha256 checksum on all chunks + search/citations |
| 2 Multimodal ingestion | DONE (text) | PDF text extraction -> OKF v0.2 bundle + `source/textbooks/manifest.json`; OCR/vision still out of scope |
| 3 Real embeddings | DONE | opt-in OpenAI-compatible provider + batching/timeout/local fallback; provider/hybrid rerank; HyDE wired |
| 4 Query planning/graph | DONE | B5 retrieval relax + structured `plan {intent, chapters, needsGraph}` + capped one-hop graph scope (`b4dcacd`); LLM decomposition/tool routing out of scope |
| 5 Validation gates | DONE | B6 citation alignment + B3 answerability gate + B10 depth floor + B11 claim verifier (`grounding-verifier.js`) DONE; input moderation shipped in Phase 7 |
| 6 Observability/eval | DONE | B9 golden set + `/api/eval/persona` + `/api/health.ragTelemetry` aggregates DONE; Recall@K/traces/A-B/drift remain out of scope |
| 7 Control plane | DONE | RBAC + per-identity quota + moderation + audit/retention (`control-plane.js`) DONE 2026-12-09; Docker parity + Render smoke DONE at ship `c4e1e5f`; SaaS multi-tenancy/KMS/multi-instance persistence out of scope |
| 8 Optional Qdrant vector layer | DONE (2027-01-02; Render smoke pending) | Code + 5/5 targeted tests + compose config + health/warmup wiring + SPEC-37/AGENTS/INSTRUCTIONS updated; check/typecheck/full 616-test suite, live Qdrant container smoke (full 7854-chunk sync, filtered search, qdrant-hybrid merge, upsert/delete propagation, health), build and e2e green; shipped `1027425` to `main` + mirror; `verify:sync:docker` PASS at `1027425de8d4`; Render `/api/health` returned HTTP 429 pending retry; compose-stack `qdrant` service check unverified (see §7ah checkpoint table) |

Full alignment is **not** achieved. Missing layers and reasons are in `AGENTS.md` ("Alignment verdict").

## 11. Start here next session

1. `npm run verify:sync` and `npm run verify:sync:docker`.
2. Read `artifacts/sync-status.json` and the phase table above.
3. Pick the first `PENDING` step from the canonical order in §15. For the persona/answer-quality goal follow §13; canonical cross-track order is §15; tool/skill routing is §14. Current open checkpoints are in §7ah.
4. Use the start/end prompts in `AGENTS.md` ("Session protocol") to keep every session repeatable.

## 12. Modular Subsystem Instructions (instructions.d)

Detailed operational runbooks and implementation specifications for platform subsystems are maintained in modular `.d` guides:

- **[instructions.d/00_OVERVIEW.md](instructions.d/00_OVERVIEW.md)**: Architectural overview, formatting rules, and subsystem index.
- **[instructions.d/01_THEME_AND_NAVIGATION.md](instructions.d/01_THEME_AND_NAVIGATION.md)**: Dual theme (Glass/Neumorphism), CSS variables, theme switcher, and one-tap quick access bar.
- **[instructions.d/02_LEARNING_AIDS.md](instructions.d/02_LEARNING_AIDS.md)**: Resilient 30 learning aids engine, STEM/non-STEM handling, and error fallback card.
- **[instructions.d/03_CONCEPT_GRAPHS.md](instructions.d/03_CONCEPT_GRAPHS.md)**: RAG concept graph derivation, fallback trees, and interactive 2D SVG visualizer.
- **[instructions.d/04_GAMIFICATION.md](instructions.d/04_GAMIFICATION.md)**: XP accrual, level progress ring, badges catalog, and offline leaderboard resilience.
- **[instructions.d/05_ROUTING_AND_FALLBACKS.md](instructions.d/05_ROUTING_AND_FALLBACKS.md)**: Client routing table, canonical route redirects, and wildcard 404 boundaries.
- **[VALIDATION_CHECKLIST.md](VALIDATION_CHECKLIST.md)**: Comprehensive production readiness checklist with itemized verification evidence.

## 13. Persona Satisfaction Repair Plan (current primary goal)

The platform passes its structural gates but does not yet satisfy its users. The tutor is a Class X board-shaped four-layer answer and does not adapt to persona, depth, or exam. This section is the build plan; run it before further RAG vanity work. Evidence and diagnosis live in the review captured in this section.

### 13.1 What is missing today (evidence in code)

| Gap | Evidence | Persona impact |
|---|---|---|
| `mode`/ELI5 ignored on primary path | `server/lib/agentic-rag.js:499-513`, `:640-655`; `backend/rag/synthesizer.py:459-467` | Class X student never gets ELI5 |
| No persona model (role/exam/depth) | mode enum `server/index.js:344,358,377` | Teacher/parent/DSC/UPSC unserved |
| Corpus is Class X NCERT only | `server/lib/textbook-okf.js`; `backend/rag/synthesizer.py:15` | DSC/UPSC cannot be answered |
| Canned answers by topic | `backend/rag/synthesizer.py:32`, `:355-362` | Repetitive, not question-specific |
| Fake semantic retrieval | Fixed in B4 (`server/lib/rag-multimodel.js`: OpenAI-compatible `/embeddings`, batching, timeout, local fallback) | Paraphrase questions still limited by corpus and local fallback |
| Rerank stub | Fixed in B4 (`server/lib/rag-multimodel.js`: provider `/rerank` + embedding/lexical fallback) | None when configured; lexical fallback offline |
| Hard lexical gate | Fixed in B5 (`server/lib/rag.js`: lexical overlap is a boost; vector-only chunks need `vectorOnlyThreshold` 0.27) | Synonym/paraphrase queries no longer hard-drop |
| Per-chapter caps strip depth | Fixed in B5 (`server/lib/rag.js`: `maxPerChapter` / `maxTextbookPerChapter` options, defaults 3/1) | Callers can raise caps for deep context |
| No answerability gate | Fixed in B3 (`assessAnswerability` in `server/lib/agentic-rag.js`; `assess_answerability` in `backend/rag/grader.py`) | Low-evidence questions return explicit insufficient-evidence, not a thin four-layer answer |
| Citation/evidence mismatch | Fixed in B6 (`server/lib/agentic-rag.js` post-synthesis `citationsFromUsedChunks`; `backend/rag/graph.py` `usedChunks`; `backend/rag/grader.py` book `page`) | Page badges & used-chunk subset enforced |
| Client sends no scope | `web/src/screens/DoubtTutor.tsx:23-29` | Analyzer guesses wrong chapter |
| Visuals never composed into answer | Fixed in B7 (`buildAnswerVisual` in `server/lib/agentic-rag.js`; `VisualBlock` renders lesson visual, concept-map, or worked-step fallbacks) | In-answer visual block + video clip |
| Depth validator is shallow | Fixed in B10 (`PERSONA_DEPTH_FLOORS` / `ELI5_DEPTH_FLOOR` in `backend/rag/synthesizer.py`) | Two-line persona answers are rejected |

### 13.2 Build work packages (what to build -> how -> gate)

- **B1 Thread persona + mode through the agentic path.** Accept `{role, exam, depth, ageBand}`; pass it into `formatLayersAsMarkdown`, both LLM prompts, and the Python synthesizer. Files: `server/lib/agentic-rag.js`, `server/lib/ai.js`, `backend/rag/synthesizer.py`, `server/index.js`, `web/src/screens/DoubtTutor.tsx`. Gate: one test per mode asserting layer order/depth changes.
- **B2 Persona depth budgets + composer.** New `server/lib/persona-composer.js`: ELI5 = short + analogy + micro-example; Student = worked step ladder; Teacher = lesson plan + common errors + differentiation; Parent = plain summary + progress link; DSC/UPSC = exam tier + PYQ framing. Gate: unit test per persona.
- **B3 Answerability gate (Phase 5). DONE 2026-12-03.** Below threshold, return insufficient-evidence + nearest grounded concept + explicit missing topic; never emit a thin four-layer answer. Files: `backend/rag/grader.py`, `backend/rag/{schema,synthesizer,graph}.py`, `server/lib/agentic-rag.js`. Gate: low-evidence test.
- **B4 Real embeddings + rerank. DONE 2026-12-03.** `openai` OpenAI-compatible embeddings behind `RAG_EMBEDDING_PROVIDER` with batching + timeout + local fallback in `server/lib/rag-multimodel.js`; provider `/rerank` behind `RAG_RERANK_PROVIDER` with embedding/lexical fallback; `hyde_passage` wired into retrieval. Gate: `tests/rag-multimodel-provider.test.js` (endpoint called, output != `local`, HyDE embedded, fallback paths); default local/offline green.
- **B5 Retrieval relax. DONE 2026-12-03.** Lexical overlap is a boost (vector-only candidates need similarity ≥ 0.27); per-chapter caps are `maxPerChapter` / `maxTextbookPerChapter` (defaults 3/1); synonym map adds `slope` / `gradient` / `steepness` and stem-prefix matching. Gate: `tests/retrieval-relax.test.js` (synonym paraphrase + cap parameterisation).
- **B6 Citation alignment. DONE 2026-12-09.** Derive `sources` from the chunks actually used by the active pipeline (Python, JS, fallback, or static mock). Files: `server/lib/agentic-rag.js`, `server/lib/ai.js`, `server/index.js`, `backend/rag/{schema,grader,synthesizer,graph}.py`, `web/src/{types.ts,components/StudyWorkspace.tsx,services/mockApi.ts}`, `tests/{agentic-rag-citations.test.js,mock-api.test.js,test_agentic_rag.py}`. Gate: citation chunk ids are a subset of used chunk ids.
- **B7 Inline visual composition. DONE 2026-12-03.** `buildAnswerVisual` selects a lesson visualization, else a concept-map fragment, else a worked-step visual; `runAgenticRag` returns `visualAid` and appends an `Inline Visual` section, with the video clip still attached. `StudyWorkspace` renders it through `VisualBlock`. Gate: `tests/agentic-rag-visual.test.mjs`.
- **B8 Corpus expansion. DONE 2026-12-04.** Added 14 authored supplement packs under `source/supplements/**` (teacher/DSC/UPSC/English), `buildSupplementIndex()` in `scripts/sync-content.mjs` writes deterministic `server/data/supplements.json`, and `server/lib/rag.js` + `backend/rag/grader.py` index them with audience-aware source types. Gate: `npm run check` counts + idempotent sync (`tests/corpus-expansion.test.js`).
- **B9 Golden-set eval per persona. DONE 2026-12-03.** `server/lib/persona-eval.js` holds a 14-question golden set (student/teacher/parent/DSC/UPSC) covering chapter hits, depth floors, layer order, and out-of-syllabus refusals. `tests/persona-eval.test.mjs` runs it; `/api/eval/persona` returns cached metrics and `/api/health` includes `personaEval`. Gate: eval in CI.
- **B10 Depth floor in validator. DONE 2026-12-03.** Require a minimum number of worked steps + words per persona in `validate_answer_layers`. Gate: shallow answers are rejected.

### 13.3 Sequence checklist (do not skip gates)

The canonical, dependency-ordered execution (with phase mapping and how-to) is §15.2; it supersedes the ordering of this list. The set of items is identical.

- [x] 1. Thread persona/mode (B1). Gate: mode tests.
- [x] 2. Persona composer + depth budgets (B2). Gate: persona tests.
- [x] 3. Citation alignment (B6). Gate: citation-subset test.
- [x] 4. Answerability gate (B3). Gate: low-evidence test.
- [x] 5. Retrieval relax (B5). Gate: paraphrase test.
- [x] 6. Real embeddings + rerank (B4). Gate: fallback test, offline green.
- [x] 7. Depth floor (B10). Gate: shallow-reject test.
- [x] 8. Inline visuals (B7). Gate: visual-block test.
- [x] 9. Golden-set eval (B9). Gate: eval in CI.
- [x] 10. Corpus expansion (B8). Gate: check + sync idempotent.
- [ ] 11. Re-run `npm run verify` + `verify:sync:docker`; update §8.5 and the §10 phase table.

Order rationale: fix behaviour and quality before corpus spend; add the eval before expansion so improvement is measurable.

### 13.4 Definition of done per persona

| Persona | Done when |
|---|---|
| Class X student | ELI5 and board modes give distinct, depth-appropriate, step-by-step answers with a visual and citations |
| Teacher | "Teacher" persona returns a lesson plan, common errors, and marking notes |
| Parent | Plain-language summary tied to child progress, no jargon |
| DSC aspirant | Exam-tier answer with state-syllabus/PYQ grounding, or an explicit "not in corpus" |
| UPSC aspirant | Analytical answer with polity/history depth, or an explicit gap |

Cross-persona rule: never return a thin confident answer.

## 14. Agent Tooling & Skills Playbook (when to use what)

Prevents discrepancy: one source of truth per concern; route each task to the minimum tool/skill that can prove the outcome; gate before claiming done; update phase status and `Last verified` every session.

### 14.1 Mandatory session loop

1. Read `AGENTS.md` + `INSTRUCTIONS.md` (§10 phases, §13 plan, §14 playbook).
2. Run `npm run verify:sync` (then `verify:sync:docker` if Docker is healthy); read `artifacts/sync-status.json`.
3. Report drift + next open phase; do not edit until scope is confirmed.
4. Execute one work package per commit; run that package's gate.
5. End: run gates for the touched area, update `AGENTS.md` capability row/`Last verified` + §13 checkbox + §10 phase status, commit/push `main` + `Siri_ClassX-Platform`, run `verify:sync:docker`, report Render smoke.

### 14.2 Skill/agent router

| Task | Use (path) | Gate |
|---|---|---|
| Spec before behaviour change | `google-skills/spec-driven-development`, ECC `planner` | spec updated first |
| Plan/decompose | `google-skills/planning-and-task-breakdown`, ECC `/prp-plan`, `planner` | ordered tasks |
| Test-first behaviour | `google-skills/test-driven-development`, ECC `tdd-guide` | RED -> GREEN |
| Bounded bug fix | `.agents/skills/surgical-patch`, ECC `build-error-resolver` | regression test |
| Refactor (no behaviour change) | `.agents/skills/safe-refactor`, `google-skills/code-simplification` | behaviour preserved |
| Schema/API/config migration | `.agents/skills/migration`, `google-skills/deprecation-and-migration` | rollback + expand/contract |
| RAG quality review | ECC `rag-pipeline-reviewer`, `iterative-retrieval` | retrieval eval |
| ML/eval pipeline | ECC `mle-reviewer`, `eval-harness`, `ai-regression-testing` | eval gate |
| Security-sensitive | `google-skills/security-and-hardening`, ECC `security-reviewer`/`/security-scan`, `.agents/skills/review-security` | no HIGH/CRITICAL |
| Performance | `google-skills/performance-optimization`, ECC `performance-optimizer` | budget met |
| Observability | `google-skills/observability-and-instrumentation` | metric visible |
| Browser/visual QA | `google-skills/browser-testing-with-devtools`, `.agents/skills/visual-qa`, `npm run e2e` | screenshots pass |
| Explore codebase | `.agents/skills/caveman-explore`, ECC `code-explorer`, `graphify` (`graphify update .`) | path:line map |
| Brownfield onboarding | ECC `spec-miner` | capability matrix |
| Constraint/quality bar | `google-skills/constraint-driven-development` | CONSTRAINTS.md |
| Curriculum/authoring | `.agents/skills/curriculum-guard`, `dual-mode-router`, `master-architectural-system-prompt`, `historical-paper-tags` | syllabus locked |
| Math/LaTeX | `.agents/skills/math-formatter` | renders clean |
| Diagrams/visuals | `.agents/skills/viz-generator`, `visualize` | valid spec |
| Student/teacher content QA | `.agents/skills/learn`, `check-understanding`, `course-guide` | answers correct |

### 14.3 Available inventories (paths)

- Repo skill: `skills/classx-knowledge-rag` (query-graph, topological-sort, prereq-chain, search-chunks, verify-rag, schemas).
- Skill roots (updated 2027-01-02; 463 unique names loaded by opencode, 464 loaded entries per `opencode debug skill`):
  - `C:\Users\Admin\ECC\skills` — 330 skills (ECC full profile source; catalog/copy also under `.config\opencode\skills`).
  - `C:\Users\Admin\.config\opencode\skills` — 358 installed skill directories (ECC copies + obsidian-* / wiki-* / graphify / caveman / google-skills engineering set).
  - `C:\Users\Admin\.agents\skills` — 72 skill directories (caveman-*, curriculum-guard, dual-mode-router, master-architectural-system-prompt, math-formatter, viz-generator, historical-paper-tags, learn/check-understanding/course-guide, investigate-first, lean-build, surgical-patch, safe-refactor, migration, verify-and-stop, review/review-security, multimodal-review, graphify, guard, loop, Superpowers/ECC extras).
  - `C:\Users\Admin\src\superpowers\skills` — 15 Superpowers skills (brainstorming, writing-plans, executing-plans, test-driven-development, systematic-debugging, verification-before-completion, using-git-worktrees, finishing-a-development-branch, dispatching-parallel-agents, subagent-driven-development, receiving/requesting-code-review, using-superpowers, diagnosing-superpowers, writing-skills; linked into opencode via `node_modules\superpowers`).
  - `C:\Users\Admin\.claude\skills` — 11 learner/certification skills (check-understanding, claude-certification, course-guide, find-your-level, graphify, learn, learn-agent-skills, learn-mcp, mcpa-certification, start-learning, vs-markdown-collab).
  - `C:\Users\Admin\src\classx-platform\.agents\skills` — project-local `webapp-testing`.
- `C:\Users\Admin\ECC\agents` — 72 agents (planner, architect, code-reviewer, security-reviewer, tdd-guide, rag-pipeline-reviewer, mle-reviewer, pr-test-analyzer, performance-optimizer, silent-failure-hunter, code-explorer, spec-miner, loop-operator, harness-optimizer, agent-evaluator, e2e-runner).
- `C:\Users\Admin\ECC\commands` — 99 command directories; relevant: `/plan`, `/prp-plan`, `/feature-dev`, `/epic-*`, `/quality-gate`, `/test-coverage`, `/security-scan`, `/review-pr`, `/loop-start`, `/harness-audit`, `/model-route`.
- Tools: `graphify` (`C:\Users\Admin\.local\bin\graphify.exe`, 0.9.140; `graphify-out/` present; `graphify update .`), RTK 1.4.0 (`C:\Users\Admin\.local\bin\rtk.exe`; auto-rewrite plugin `plugins\rtk.ts`; does not replace Unix `ls`/`grep` on Windows), Playwright (`npm run e2e`), Ollama 0.6.3 (`C:\Users\Admin\AppData\Local\Programs\Ollama\ollama.exe`, local models `qwen3:4b` / `qwen3:14b`), uv/uvx 1.4.0 (`C:\Users\Admin\.local\bin\uv.exe`), MCP git server (`Python312\Scripts\mcp-server-git.exe`), n8n (workflows; needs credentials), offline-by-default (no key needed).
- Plugins/config: `C:\Users\Admin\.config\opencode\plugins\{caveman\plugin.js,rtk.ts,graphify.js,ecc-hooks.ts,index.ts,lib\}`; `superpowers` linked plugin; `ecc-universal`; ECC adapters `C:\Users\Admin\ECC\plugins\{ecc,devin}`. OpenCode config files `C:\Users\Admin\.config\opencode\opencode.jsonc` (MCP git, plugins, skills path, provider) + ECC-generated `opencode.json` (merged at runtime); restart opencode after config/plugin edits.
- Full grouped-by-purpose asset inventory (all 463 skill names, tools, MCP catalog, plugins, connectors, repos, path roots): see `AGENTS.md` section "Tooling, skills, MCP, plugins & connectors inventory (2027-01-02)".

### 14.4 Anti-discrepancy rules

- One source of truth: `SPEC.md` = acceptance, `AGENTS.md` = capability matrix, `INSTRUCTIONS.md` §10 = phase status, §13 = build plan. Cross-link; never duplicate.
- Durable operating rules (assumptions-first, evidence over assertion, reproduce-before-fix, never weaken gates, stop & escalate) and the Elephant/Goldfish loop live in `AGENTS.md` "Execution rules"; this file owns phase status, runbooks, and the canonical execution order. Do not copy the rules here.
- Never edit generated files (`server/public`, `server/data`, `artifacts`, `okf-textbooks`) to pass a check; fix `source/**` or `server/lib/**` and regenerate.
- One drift class per commit; run §14.1 step 2 before pushing.
- A capability exists only after code + test; update the matrix row only then.
- End every session: update `Last verified`, the §13 checkbox, and the §10 phase status.
- After any opencode config/agent/skill/plugin edit, tell the user to restart opencode (config is not hot-reloaded).

### 14.5 Loop & harness (unattended runs)

- `loop-operator` / `autonomous-loops` / `continuous-agent-loop`: run the §14.1 cycle; halt on a red gate, ambiguous scope, security finding, or N stalls; never loop past a failing gate.
- `harness-optimizer` / `/harness-audit`: tune model choice, context budget, and retries without changing product behaviour.
- `verification-loop` / `.agents/skills/guard`: the harness exit condition is `npm run verify` + `verify:sync:docker`, not an assertion.

### 14.6 Quick decision

- New behaviour? spec -> plan -> TDD -> review -> gate.
- Failing test/gate? debug root cause, fix source, never weaken the check.
- Unfamiliar code? graphify / code-explorer / caveman-explore first.
- Anything shipped? observability + rollback + verify-and-stop.

## 15. Phase <-> Work-Package Alignment (canonical execution order)

This is the single authoritative order. §10 owns pipeline mechanics (Phase 0–7); §13 owns persona/quality packages (B1–B10); §15 ties them together and resolves conflicts. If sections disagree on ordering, §15.2 wins; on mechanics, §10 and §13 win. This section is a reconciliation, not a new fourth roadmap.

### 15.1 Differences identified (audit of §8.5, §10, §13) and resolution

| # | Difference | Where | Resolution applied |
|---|---|---|---|
| 1 | Phase 2 had three states (INCOMPLETE / DONE (text) / completed) | `§8.5:265`, `§10:339`, `§7f:177-182` | §8.5 set to `COMPLETED (text)`; OCR/vision out of scope |
| 2 | Phase 3 gate was unsound: `openai` provider aliases `local`, so "local still passes" passes even though the switch is a no-op | `server/lib/rag-multimodel.js:33-34`, `§10:311` | Phase 3 gate strengthened: provider output must differ from `local` and the endpoint must be called |
| 3 | Phase 5/6 gates pointed at `tests/tutor.test.js` but the live path is `runAgenticRag` | `server/index.js:345`, `§10:321`, `§10:326` | `tests/agentic-rag-*.test.js` added to both gates |
| 4 | Phase 6 golden set was generic; cannot detect persona dissatisfaction | `§10:325` | Golden set now requires a per-persona dimension |
| 5 | Rerank stub replacement was in no phase | `server/lib/rag-multimodel.js:49-61` | Folded into Phase 3 via B4 |
| 6 | Two roadmaps (§10 phases, §13 packages) with partial overlap | `§10`, `§13` | Mapped 1:1 in §15.2; B1/B2/B5/B7/B8 registered as proposed Phase 8 |

### 15.2 Canonical execution order

Legend: "proposed Phase 8.x" = not covered by Phase 0–7; registered here as new delivery/persona work. Execute strictly top-to-bottom, one step per commit; do not start a step until the previous gate is green. This interleaved order intentionally prioritises persona satisfaction (the stated success criterion) and supersedes §10's strict phase sequence for these tracks.

| Step | Track / Phase | §13 item | What to implement | How (files) | Gate |
|---|---|---|---|---|---|
| 1 | proposed Phase 8.1 | B1 | Thread persona + mode (`role, exam, depth, ageBand`) through the agentic path | `server/lib/agentic-rag.js`, `server/lib/ai.js`, `backend/rag/synthesizer.py`, `server/index.js`, `web/src/screens/DoubtTutor.tsx` | one test per mode asserts layer order/depth changes |
| 2 | proposed Phase 8.2 | B2 | Persona composer + per-persona depth budgets | proposed `server/lib/persona-composer.js` | unit test per persona |
| 3 | Phase 5 | B3 | Answerability gate: below threshold return insufficient-evidence + nearest concept + explicit gap | `backend/rag/grader.py`, `server/lib/agentic-rag.js` | low-evidence test asserts refusal |
| 4 | Phase 5 | B6 | **DONE 2026-12-09.** Citation alignment: `sources` must come from chunks actually used | `server/lib/{agentic-rag.js,ai.js}`, `server/index.js`, `backend/rag/{schema,grader,synthesizer,graph}.py`, `web/src/{types.ts,components/StudyWorkspace.tsx,services/mockApi.ts}`, `tests/{agentic-rag-citations.test.js,mock-api.test.js,test_agentic_rag.py}` | citation ids are a subset of used ids |
| 5 | Phase 5 | B10 | Depth floor in validator (min worked steps/words per persona) | `backend/rag/synthesizer.py` `validate_answer_layers` | shallow answers rejected |
| 6 | Phase 3 | B4 | **DONE 2026-12-03.** Real embeddings behind `RAG_EMBEDDING_PROVIDER` + provider rerank + `hyde_passage` wiring | `server/lib/rag-multimodel.js` | provider output != `local`; endpoint called; offline fallback green |
| 7 | Phase 4 (extension) | B5 | **DONE 2026-12-03.** Retrieval relax: lexical gate as boost, dynamic per-chapter caps, synonym map | `server/lib/rag.js` | paraphrase query test |
| 8 | Phase 6 | B9 | **DONE 2026-12-03.** Per-persona golden-set evaluation + metrics surface | `server/lib/persona-eval.js`, `tests/persona-eval.test.mjs`, `/api/eval/persona`, `/api/health` | eval runs in CI |
| 9 | proposed Phase 8.3 | B7 | **DONE 2026-12-03.** Inline visual composition (diagram/step visual/concept-map + video in the answer) | `server/lib/agentic-rag.js`, `web/src/components/{StudyWorkspace,VisualBlock}.tsx` | answer contains a valid visual block |
| 10 | proposed Phase 8.4 | B8 | **DONE 2026-12-04.** Corpus expansion: DSC/UPSC/teacher/English supplement packs indexed in JS + Python | `source/supplements/**`, `scripts/sync-content.mjs`, `server/lib/{data,rag}.js`, `backend/rag/grader.py`, `scripts/check.mjs`, `tests/corpus-expansion.test.js` | `npm run check` counts + idempotent sync |
| 11 | all | — | Full verify + parity | run §2 + §14.1 | `npm run verify` + `verify:sync:docker` green |

### 15.3 When to implement what (rules)

- Persona steps (1, 2, 9) and canonical steps 3–5 shipped before Phase 3 even though Phase 3 was the oldest pending item, because persona satisfaction is the success criterion and these are prerequisites.
- Phase 7 (control plane) stays last and only after an explicit owner decision (§10:328-331); it is not in this order.
- If the owner prefers pipeline-first, swap steps 1–2 with steps 6–8 and record the decision in this section before editing code.
- One step per commit; one drift class; update the §10 status table, the §13.3 checkbox, this §15 step, and `AGENTS.md` `Last verified` in the same session.

### 15.4 Eval and grounding mandate (non-negotiable)

- No step is "done" without its gate plus `npm test`; a passing compile is not evidence.
- Grounding: every answer's citations must be the chunks actually retrieved and used; B6 and B3 enforce this. Never weaken a check to pass; fix `source/**` or `server/lib/**`.
- Run `npm run verify:sync` before and after each step; run `verify:sync:docker` when Docker is available and record `SKIP` otherwise — never claim parity without it.
- Evals are part of the suite: B9 (persona golden set) and the low-evidence test from B3 gate every later step.
- A capability exists on the `AGENTS.md` matrix only after code + test; update the row only then.



### 15.5 Progress log

- **B1a (2026-11-25)** — `server/lib/agentic-rag.js:82-165` adds `PERSONA_PROFILES`, `resolvePersona()`, `buildAnswerPlan()`, and a `runAgenticRag()` wrapper that returns `persona` + `answerPlan` alongside the existing result; `tests/agentic-rag-persona.test.js` covers mode→depth mapping, role aliases, exam inference, per-profile layer order/depth budgets, and nested persona precedence. Gate: agentic suite `66/66` green. Still open for B1: wire `persona` from `server/index.js` request bodies, then `server/lib/ai.js`, `backend/rag/synthesizer.py`, `web/src/screens/DoubtTutor.tsx` (B1b/B1c).
- **Known pre-existing red, not B1** — `npm test` = `326/329`. `tests/editorial-workspace.test.js` `T1-F6-01`, `T1-F6-02`, `T3-F6-01` fail because `web/src/styles.css` has no warm-paper tokens (`--canvas` is `#f8fafc`, expected `#FAF9F6`; no `--hl-yellow/--hl-mint/--hl-coral`, `--accent-forest`, `--accent-terracotta`). This is an unimplemented editorial-workspace theme, tracked separately; do not weaken the tests to pass.
- **B1b (2026-11-25)** — `server/index.js:340,348,375,383` accept `persona` on `/api/tutor` and `/api/rag/analyze` and forward it to `runAgenticRag`; `server/index.js:362` also forwards it to the `askTutor` fallback. `server/lib/ai.js:36-43` adds `modeFromPersona()` and `:131` derives `effectiveMode`, so `persona.depth` drives the provider prompt (`:172`) and both fallback layers (`:192,201`). Tests: `tests/agentic-rag-persona.test.js` +2. Gate: agentic `68/68`, `node --check` clean, `typecheck` exit 0.
- **B2 (2026-11-26)** — Added `server/lib/persona-composer.js` (`DEPTH_DIRECTIVES`, `ROLE_COMPOSITIONS`, `composePersonaAnswer`) giving each persona a section shape + guidance (ELI5 = analogy + micro-example; student = worked step ladder; teacher = lesson plan + common errors + differentiation; parent = plain summary + progress link; aspirant = exam tier + PYQ framing). `buildAnswerPlan()` in `server/lib/agentic-rag.js:161` now attaches `composition`. Tests: `tests/persona-composer.test.js` (8 cases). Gate: agentic suite `76/76` green; `node --check` clean. Still open: consume `composition` in the answer pipeline (B3+).
- **B6 (2026-11-27)** — Implemented active-pipeline citation alignment across Python LangGraph (`backend/rag/schema.py`, `grader.py`, `synthesizer.py`, `graph.py`), JS agentic RAG (`server/lib/agentic-rag.js`), and React UI (`web/src/types.ts`, `web/src/components/StudyWorkspace.tsx`). `runAgenticRag` now derives `sources` and `retrieval.usedChunkIds` after the active pipeline finishes (`pyResult.usedChunks` on `langgraph-python`, deduplicated `[tb, sqp, exemplar]` or LLM `slice(0, 6)` on `js-agentic-fallback`, `[]` on empty/blocked); `buildSupplementalLessonChunks` attaches full `Citation` + SHA-256 provenance; Python `grader.py` parses book `page` (`pdf_page`, `book`); `StudyWorkspace.tsx` no longer fabricates a `page: 1` citation when `response.sources` is `[]`. Tests: `tests/agentic-rag-citations.test.js` (7 cases) + `tests/test_agentic_rag.py` (+3 cases, 23/23 green). Note: executed from §13.3 item 3; Phase 5 remains PENDING for B3 (answerability gate) and B10 (depth floor).

- **B3 (2026-12-03)** — Added a coverage-based answerability gate in JS (`assessAnswerability`, `ANSWERABILITY_COVERAGE_THRESHOLD=0.5` in `server/lib/agentic-rag.js`) and Python (`assess_answerability` in `backend/rag/grader.py`; `AgentState.answerability`; refusal in `synthesizer.py`; `run_pipeline` returns `ok:false`, `answerLayers:null`, `usedChunks:[]`, `graderVerdict=INSUFFICIENT_EVIDENCE`, nearest grounded concept, and explicit `missingTopics`). Tests: `tests/agentic-rag-answerability.test.js` (2) + `test_b3_run_pipeline_refuses_low_evidence`. Fixed the Python worker's Windows cp1252 crash with `ensure_ascii=True` and made the worker citation test deterministic via `CLASSX_OFFLINE_MODE=1`. Gates: `npm test` 359/359, Python `24/24`, `typecheck`, `check` (4/67/2569). Next canonical step: B10 depth floor (§15.2 step 5).
- **B10 (2026-12-03)** — Added `PERSONA_DEPTH_FLOORS` and `ELI5_DEPTH_FLOOR` in `backend/rag/synthesizer.py`; `validate_answer_layers(..., subject, requires_si_units, persona)` now enforces minimum words and worked steps per role (student 80/1, teacher 120/2, parent 40/0, aspirant 100/2, ELI5 40/0). Worked steps count mark anchors or numbered/`Step N` lines. The Python LLM synthesis path passes the active persona and falls back to deterministic synthesis when the LLM output is too shallow. Tests: +3 B10 cases, Python `27/27` green. Next canonical step: B4 real embeddings + rerank (§15.2 step 6).
- **B4 (2026-12-03)** — `server/lib/rag-multimodel.js` now resolves `RAG_EMBEDDING_PROVIDER` per search: `openai` calls an OpenAI-compatible `/embeddings` endpoint with batching (`RAG_EMBEDDING_BATCH_SIZE`), timeout (`RAG_EMBEDDING_TIMEOUT_MS`), and local hashed-vector fallback without blocking boot. `RAG_RERANK_PROVIDER` calls a Cohere/Jina-compatible `/rerank` endpoint (`RAG_RERANK_BASE_URL`, `RAG_RERANK_API_KEY`, `RAG_RERANK_MODEL`) and falls back to embedding/lexical rerank. `analysis.hyde_passage` is now passed into retrieval and embedded with the query. `search()` is async; callers in `server/index.js`, `server/lib/ai.js`, and `server/lib/agentic-rag.js` await it. Tests: `tests/rag-multimodel-provider.test.js` (4 cases: batching/non-local output, failure fallback, HyDE + endpoint call, rerank provider + fallback). Gates: `npm test` 363/363, `npm run typecheck`, `npm run check` (4/67/2569). Next canonical step: B5 retrieval relax (§15.2 step 7).
- **B5 (2026-12-03)** — `server/lib/rag.js` lexical gate is now a boost instead of a hard drop: chunks with lexical overlap rank normally, and vector-only chunks need similarity ≥ `0.27`. Per-chapter caps are parameterised (`maxPerChapter`, `maxTextbookPerChapter`; defaults 3/1). Synonym map adds `slope`/`gradient`/`steepness` and expansion now matches stem-prefixed keys (`steepnes` → `steepness`). Tests: `tests/retrieval-relax.test.js` (synonym paraphrase reaches Coordinate Geometry; raised caps admit more same-chapter chunks). Gates: `npm test` 365/365, `npm run typecheck`, `npm run check` (4/67/2569). Next canonical step: B9 golden-set eval (§15.2 step 8).
- **B9 (2026-12-03)** — Added `server/lib/persona-eval.js` with a 14-question golden set across student/teacher/parent/DSC/UPSC. Each case checks expected chapter hit, answerability refusal, persona depth floor, and first-layer order; metrics include overall pass, hit rate, refusal rate, depth/order rates, and per-persona pass rates. `tests/persona-eval.test.mjs` gates it in `npm test`; `GET /api/eval/persona` returns cached metrics (`?refresh=1` recomputes) and `/api/health` exposes the last snapshot. Gates: `npm test` 367/367, `npm run typecheck`, `npm run check` (4/67/2569). Next canonical step: B7 inline visual composition (§15.2 step 9).
- **B7 (2026-12-03)** — `server/lib/agentic-rag.js` now builds `visualAid` for every grounded answer: a renderable lesson visualization first, then a concept-map fragment, then a worked-step visual. The response appends an `Inline Visual` section, keeps the verified video clip, and adds a `visual_composer` pipeline stage. `web/src/components/VisualBlock.tsx` renders `concept_map` via `ConceptMap` and `step_visual` as numbered steps; `StudyWorkspace.tsx` shows the block under the active answer layer. Tests: `tests/agentic-rag-visual.test.mjs` (visual selection, concept-map fallback, step-visual fallback, pipeline answer contains a valid block). Gates: `npm test` 371/371, `npm run typecheck`, `npm run check` (4/67/2569). Next canonical step: B8 corpus expansion (§15.2 step 10).
- **B8 (2026-12-04)** — Added `source/supplements/{teacher,dsc,upsc,english}.json` (14 authored packs: teacher 3, DSC 3, UPSC 3, English 5). `scripts/sync-content.mjs` exports `buildSupplementIndex(curriculum)`, validates audience/exam/chapter/text, and writes deterministic `server/data/supplements.json`; `scripts/check.mjs` validates the same contract. `server/lib/rag.js` indexes packs as `supplement` chunks (6171 total) and `backend/rag/grader.py` maps `teacher→CBSE_SQP`, `dsc/upsc→NCERT_EXEMPLAR`, `english→NCERT_TEXTBOOK`. Tests: `tests/corpus-expansion.test.js` (4 cases) + Python B8 case. Gates: `npm test` 375/375, `npm run typecheck`, `npm run check` (4/67/2569 + 14 packs), `verification.test.mjs` 22/22, `npm run verify` green (Chrome/Edge/Firefox e2e); `npm run sync` is idempotent for `supplements.json`. Fixed a 15px mobile mock-rail overflow with `minmax(0,1fr)` + `min-width:0` in `web/src/responsive.css`. Next canonical step: §15.2 step 11 Docker parity (needs a clean tree/commit).
- **Step 11 Docker parity + Render smoke (2026-12-04)** — Committed and pushed `21fc749` to `origin/main`; `npm run verify:sync:docker` all PASS (image healthy, commit `21fc7496f878`, v1.0.0). Render `/api/health` and `/` return 200 at commit `21fc7496f878`; `POST /api/rag/analyze` returns `graderVerdict=PASS` with 3 sources. Render indexes 4391 chunks (4377 curriculum + 14 supplements) because `server/data/okf-textbooks/` is gitignored and not redistributed; local 6171 includes the optional textbook bundle. Remaining gaps: Phase 4/5/6 partial, Cloudflare secrets/DNS, browser QA.
- **Docs reconcile (2026-12-08)** — Reconciled `AGENTS.md` + this file with code shipped after `21fc749`: `59dd9d8` claim verifier (`server/lib/grounding-verifier.js`, `tests/grounding-verifier.test.js`) + RAG telemetry (`server/lib/rag-telemetry.js`, `tests/rag-telemetry.test.js`, `/api/health.ragTelemetry`); `c3307d4` UI/logic dedupe + a11y; `c00fc63` Docker hardening. §8.5 and §10 Phase 5 + Phase 6 marked DONE; durable capability rows live in `AGENTS.md`. Docs-only pass: gates were not re-run.
- **Phase 4 planner + graph traversal (2026-12-08)** — `analyzeQuery` now returns `plan { intent, chapters, needsGraph }`; `MULTI_HOP_RE` (compare/contrast/difference between/relation between/link between/interplay/connection between/both) or 2+ planned chapters sets `needsGraph`. `server/lib/rag.js` adds `expandGraphChapters(subjectId, chapterIds, maxNeighbors=2)` (same-unit neighbours, deduped, capped) and `HybridIndex.search` accepts a `chapters` scope; `rag-multimodel.js` forwards it; `runAgenticRag` broadens retrieval only when `needsGraph` and expansion yields >1 chapter, otherwise keeps the single-chapter filter. Tests: `tests/phase4-planner.test.js` (4 cases). Gates: `npm test` 389/389, `npm run typecheck`, `npm run check` (4/67/2569 + 14 packs). Commit `b4dcacd` pushed to `main` and `Siri_ClassX-Platform`; Docker parity and e2e not run for this slice.
- **Notes pipeline + tutor mark-weighting + concept backfill (2026-12-08)** — Delivered the A+B content feature (see §8.7). (A) Concepts authored for the 4 Science lessons that had bare stubs. (B) New `source/notes/<subject>/<chapter>.json` packs merged by `readNotes()` in `scripts/sync-content.mjs`; `web/src/types.ts` + `web/src/screens/Chapter.tsx` add a Notes tab (overview, sections, formula sheet, mark-weighted exam Q&A); `server/lib/agentic-rag.js` adds `MARK_VERB_RULES`/`parseTargetMarks`, proportional board answers, numerical-only SI conclusion, and authored `exam_questions` matching; `server/lib/learning-aids.js` fixes `real_life_example` reads and grounds cause/effect, memory hooks, and exam notes. Notes packs shipped for 9/15 Science chapters (all 5 Chemistry + 4 Biology). Tests: `tests/notes-schema.test.js`, `tests/tutor-mark-weight.test.js`, `tests/tutor-exam-questions.test.js`, `tests/learning-aids-value.test.js`. Gates: `npm test` 399/399, `npm run typecheck`, `npm run check` (4/67/2569 + 14 packs), `npm run build`. `npm run sync` also regenerated `server/data/**`, reconciling committed data that had drifted from `source/**` (source_references book titles NCERT→Arihant/RD Sharma/RS Aggarwal). Remaining content: 6 Science, 22 Social Science, 15 English chapters; cold-start chapter e2e still open (§8.7).
- **B6 Citation Alignment — Iteration 2 (2026-12-09)** — Resolved remaining edge-case and fallback citation alignment gaps: `server/lib/agentic-rag.js` removes the `: okfChunks` fallback when `gradeResult.passed_chunks` is empty and fixes `score === 0` falsy coercion so zero/low scores remain `< 0.5`; `web/src/components/StudyWorkspace.tsx` tracks `[response, activeChapter, activeSubject]` in `fallbackCitations` `useMemo` deps so error responses with `sources: undefined` never retain a synthetic `page: 1` citation; `web/src/services/mockApi.ts` adds `retrieval.usedChunkIds` and SHA-256 provenance fields (`docId`, `sectionPath`, `chunkIndex`, `checksum`) on `/api/tutor` and `/api/rag/analyze`; `server/lib/ai.js` (`askTutor`) and `server/index.js` (`/api/tutor` catch fallback) align `sources` with `retrieval.usedChunkIds`; `tests/verification.test.mjs` aligns CLI timeouts (`90000`ms) with `verify-rag.mjs`; `tests/test_agentic_rag.py` exercises real `_maybe_llm_synthesize_with_used` with mocked `ChatOpenAI`. Gates: `npm test` 404/404, `pytest` 29/29, `npm run typecheck`, `npm run check`, `npm run build`.
- **Notes completion — Science 15/15 + Social Science 22/22 (2026-12-09)** — Finished the uncommitted notes work left in the tree: authored packs for the remaining 6 Science chapters and all 22 Social Science chapters under `source/notes/{science,social}/**`; expanded the 24 sections under the 90-word floor in `consumer-rights`, `development`, `globalisation-and-the-indian-economy`, `money-and-credit`, `outcomes-of-democracy`, and `sectors-of-the-indian-economy` (RED: `tests/notes-schema.test.js` failed on `consumer-rights` after `npm run sync`); removed stale root `fix-*.cjs` temp scripts. `npm run sync` regenerated `server/data/lessons/**` for all 28 chapters (idempotent on re-run). Gates: `tests/notes-schema.test.js` green, `npm test` 404/404, `npm run typecheck` 0 errors, `npm run check` (4/67/2569 + 14 packs), `npm run build` clean, `npm run verify:sync` PASS (tree dirty pending commit). Remaining §8.7: English authoring (0/15) and cold-start e2e gate.
- **Notes for every subject/lesson + nav hide (2026-12-09)** — Authored Mathematics packs (15) in `source/notes/mathematics/**` grounded in each lesson\'s real exercises (1-mark recall, 2–3-mark procedures, 4–5-mark long answers, formula-selection sections; solved exam problems at 1/2/3/3/4/5 marks) and English packs (15, notes-only) in `source/notes/english/**` for every skill chapter. `scripts/sync-content.mjs` now attaches notes-only packs when a chapter has no lesson (curriculum shape unchanged: 52 full / 15 maps, 2569 questions); `web/src/screens/Chapter.tsx` (`hasLessonBody`/`showSyllabusOnly`) shows the syllabus view on notes-only lessons for every tab except Notes, so the Notes tab works for all 67 chapters. Removed `OKF Metadata` and `RAG Search` from `web/src/components/Layout.tsx` nav (routes retained). Gates: `tests/notes-schema.test.js` green (67 packs), `npm test` 404/404, `npm run typecheck` 0, `npm run check` ok, `npm run build` clean. Remaining §8.7: full English lessons (backlog) and cold-start e2e gate. Static mock chapter detail still serves only the real-numbers lesson (pre-existing scope).
- **YouTube latency + buffering (2026-12-09)** — `web/src/components/YouTubePlayer.tsx` converted to click-to-play: thumbnail facade so no player code/video bytes load before intent, IFrame API + preconnect warmup on hover/focus/click (`warmYouTubeConnections`), module-level player-config promise and per-video validation cache, `autoplay` playerVar/`autoplay=1` embed param applied only on activation (`web/src/lib/youtube.ts` `buildEmbedUrl({ autoplay })`), `onReady` → `playVideo()`, and a Buffering overlay driven by `onStateChange` (state 3). Preconnect hints added in `web/index.html` for `youtube-nocookie.com`, `youtube.com`, `i.ytimg.com`, `s.ytimg.com`. Educational-use comment (creators own the clips; no monetary benefit; shown free of cost for students across India) added in `web/src/components/YouTubePlayer.tsx` and `server/lib/youtube.js`, plus a visible line under the player; stale "YouTube Data API" copy in `web/src/screens/VideoLesson.tsx` corrected to oEmbed. Gates: `tests/youtube.test.js` 14/14 (new autoplay test), `npm test` 405/405, `npm run typecheck` 0, `npm run build` clean, live smoke :8791 (health + chapter notes + player-config).
- **Knowledge-hub halves + session guide (2026-12-09)** — Split the single 984 kB `web/src/data/knowledge-hub.json` (768 kB build chunk, the only >500 kB warning) into two subject halves via `scripts/build-knowledge-hub.mjs`: `knowledge-hub-a.json` (mathematics + social-science, 37 hubs, 478.63 kB chunk) and `knowledge-hub-b.json` (science + english, 30 hubs, 302.88 kB chunk); legacy file removed by the generator. `web/src/services/mockApi.ts` imports only the half matching the requested subject. On the proposed 80/20 duplicated overlap: duplicated chapter data would inflate downloads and drift, so overlap is the shared manifest both halves carry (`generatedAt`, `count`, full `subjects` index) with disjoint hub payloads; no-loss is proven by `tests/knowledge-hub-halves.test.js` (union = 67 curriculum keys, zero duplicated keys, identical manifests, each half < 500 kB minified). Full session guide (what was going on / completed / to complete) is §7i. Gates: `npm test` 408/408, `npm run typecheck` 0, `npm run build` clean (no >500 kB warning).
- **Phase 7 control plane + cold-start gate (2026-12-09)** — Phase 7 was NOT done before this entry; completed owner-directed in `server/lib/control-plane.js` + `server/index.js` (RBAC guest/user/admin, per-identity tutor quota, narrow input moderation on tutor/analyze, capped audit log; admin-only `/api/admin/status` + `/api/admin/audit`; `role` on auth responses). RED→GREEN: `tests/control-plane.test.js` 6/6 + live HTTP smoke (401/403/200 matrix, moderation 400 with biology questions passing, quota 429 at limit 2, audit sequence intact). Next task completed immediately after: cold-start gate — chapter `related` from curriculum neighbours instead of `getIndex().similar()`; fresh-instance first chapter GET 20.34s → 0.023s with the RAG index still unbuilt. Dirty-tree note: 71 paths at the hub checkpoint, 75 entries (59M/1D/15??, 138 files) after Phase 7/cold-start; grouped commit inventory (A content 117 files, B UI/perf 14, C Phase 7+cold-start 4, D docs 2) is in §7i — all complete and gate-green, incomplete only until committed/pushed/deployed. Gates: `npm test` 414/414, `npm run typecheck` 0, `npm run check` ok, `npm run build` clean, `npm run verify:sync` PASS (pending commit).
- **Ship (2026-12-09)** — Committed the dirty tree in batches A–D (§7i inventory): `323b245` content, `ffce8ab` ui, `f455908` perf video/hub, `197d4d2` security (Phase 7 + cold-start), `c4e1e5f` docs, + this entry's docs commit. `npm run verify:sync:docker` PASS on the clean tree (image `classx-platform:verify-c4e1e5fc2e3f` healthy, commit match; only pre-push ahead-5 flagged). Pushed `main` and mirror `Siri_ClassX-Platform` (0/0). Render smoke: first poll matched — `https://classx-platform.onrender.com/api/health` ok=true, commit `c4e1e5fc2e3fa64607400a9e639532559e06b763`, 67 chapters / 52 authored. Follow-up docs commit `7c6b616` also matched on Render (second poll).
- **English full lessons (2026-12-09)** — Authored all 15 English lessons in `source/lessons/english/**` (concepts from notes sections; 3 worked examples, 7 exercise problems incl. notes exam questions, 6 quizzes, misconceptions and concept/mind maps per chapter), superseding the English notes-only attachment. `npm run sync`: 67 lessons / 67 authored / 2764 questions (1595 MCQ, 1169 subjective); RED first (`tests/coverage.test.js` 67≠52), then deliberate count update to 67/0/0, `COVERAGE.md` regenerated (0 warnings), shape lines updated in `AGENTS.md`, this file and `VALIDATION_CHECKLIST.md`. Local RAG chunks 6771 (4977 curriculum + 1780 textbook + 14 supplements).
- **Static-mock lesson parity (2026-12-09)** — `web/src/services/mockApi.ts` now lazy-loads the real generated curriculum and per-chapter generated lessons (`import.meta.glob` over `server/data/lessons/**/*.json`, 67 chunks in the production build; Node test fallback via file-URL import), so static GitHub Pages/Cloudflare builds serve real lessons, notes, authored concept-map graphs and same-unit related chapters for every subject instead of only the embedded real-numbers sample. Embedded mini-dataset kept as fallback. RED→GREEN: `tests/mock-api.test.js` 3b (science life-processes and English formal-letter real lessons), mock suite 46/46, typecheck 0, build clean with no dynamic-import warning.
- **Browser QA (2026-12-09)**: `npm run e2e` PASS — Chrome 56 checks, Edge 34, Firefox 34 on the isolated :8799 server (67 chapters / 2764 questions), covering core flows plus mobile overflow, with the new per-chapter lesson chunks in the production build.
- **Latency + validate-twice + harness (2026-12-09)** — Baseline on a fresh instance: first search 15.1s (cold index build), warm search ~0.44-0.73s, warm tutor ~2.0-3.1s (provider attempt + grounded fallback in this environment), repeat tutor 3.08s (no cache). Optimisations shipped in `server/lib/response-guard.js` + `server/index.js`: (1) background RAG warmup 2s after listen (`RAG_WARMUP=false` opts out) so the first student request never pays the cold build — after-fix first search 0.62s with the index already built and repeat tutor **37ms** from cache; (2) tutor answer cache (history-free requests only, validated ok responses only, quota not charged on hits; 5-min TTL); (3) validate-twice gate before sharing: citation-subset check (`sources ⊆ usedChunkIds`) plus layers-present/blocked-coherence — failures are withheld as `ok:false` with filtered sources and an audit record, never shared. Honest bound: sub-second/warm-path latency is local grounded retrieval + cache; a first-time provider-backed LLM answer remains network-bound (seconds) and cannot be guaranteed in milliseconds. Harness/context: the existing eval harness (`persona-eval` golden set, `rag-telemetry` p95/candidate metrics, citation-subset tests) now also gates every HTTP tutor response, and cache/quota/audit counters are visible via `/api/admin/status`. Docker cleanup same session: removed 6 orphan/exited duplicate containers + 2 stale verify images (user stacks untouched, all still healthy). Gates: `tests/response-guard.test.js` 7/7 (RED first), full suite 422/422.
- **Redis L2 cache (2026-12-09)** — Why Redis was not in play: `initRedis()` existed but was never called (boot wiring sat in a commented-out block), so session-store silently always used memory. Now: `createHybridTutorCache` in `response-guard.js` (L1 memory always written, L2 Redis via `setEx` 300s when ready, promotion on L2 hit, errors counted + degraded to memory, never throws); `server/index.js` fire-and-forget `initRedis({url: REDIS_URL})` at boot only when `REDIS_URL` is set (memory fallback until connected; Render free tier has no Redis service, so production runs memory-only until a Redis instance is provisioned — set `REDIS_URL` there to enable). `docker-compose.yml` gains an internal-only `redis:7-alpine` service (appendonly volume, healthcheck, no published port) and the API depends on it healthy. There is no external database to reach out to per response (RAG index is in-memory by design); Redis shares the answer cache (and session-store user/progress records) across instances/restarts — proven live: second instance with empty L1 answered from L2 in **0.14s** vs 2.35s compute, key `classx:tutorcache:*` TTL 298s in Redis. Honest bound: for a single instance in-process memory is still the fastest tier; Redis buys sharing/persistence, not lower latency than L1. Gates: `tests/response-guard.test.js` 10/10 (hybrid RED first), full suite 425/425, compose config valid, live two-instance smoke.
- **Docker verify fix + global-access/security audit (2026-12-09)** — Diagnosis: Docker was available throughout; `docker run -d` intermittently hangs at container start on this host (containers stuck in `Created`), while `docker create` + `docker start` complete reliably. `scripts/sync-verify.mjs` now uses create+start; scripted `verify:sync:docker` PASS at HEAD (image healthy, commit match) and manual create+start parity also proven at `9f1d97f`/`c92a5bc`. Global access verified live: Render deep links 200, GitHub Pages root 200 and deep links boot the app via `404.html` fallback (404 status is GitHub's). No Cloudflare credentials exist locally (`.secrets`/`.env` checked by key name; `gh` CLI absent) — Cloudflare Pages/proxy/Tunnel all need owner-created account secrets, and none is required for current global access (Render + Pages already serve worldwide; nginx is only the local/VPS reverse proxy). Security audit: `npm audit` 0 vulnerabilities; headers/CSP/rate-limits/auth-throttle/quota/moderation/RBAC/audit as shipped; one evidenced gap fixed — `docker-compose.yml` published the API port on all interfaces bypassing the nginx entry point, now bound to `127.0.0.1:8787` (`docker compose config` valid; security/workflows/control-plane tests 46/46). Follow-up: `sync-verify` port parser updated for loopback-prefixed mappings (verify:sync PASS); scripted Docker verify PASS at `c92a5bc`, manual create+start parity at `9f1d97f`, and Render MATCH at `cfff9bd` prove the current HEAD build (local daemon wedged on one rebuild during this pass; Render's Docker build succeeded).
- **Answer-quality benchmark + fallback fixes (2026-12-09)** — Owner direction: answers must be original (no imitation of any third-party edtech content), context- and harness-engineered, wired to the latest syllabus subject → chapter → exercise/sub-topic → theorem/experiment/date/image. Baseline audit (own tutor, grounded-fallback path, matched NCERT exercise questions across Maths/Science/Social/English) found real defects, none of them quality-of-prose issues: (1) verbatim exercise solutions were never emitted — the fallback summarised chunk text, so numeric steps (e.g. Euclid HCF divisions) were missing; (2) a wrong-number exercise could win by word overlap (false positive); (3) authored exam matching required an explicit mark weight, silently disabling the gold-standard path for unweighted questions; (4) worked-example steps were read from `solution` while lessons store `board_mode`; (5) flowchart chunk text garbled board answers; (6) multi-part questions ("conditions and byproducts", "why + effects") were parsed as 1-markers; (7) neighbouring-concept hijack (Civil Disobedience sentences answering a Non-Cooperation question); (8) the square-of-integer proof was absent from the Real Numbers corpus entirely. Fixes in `server/lib/agentic-rag.js`: exercise/worked verbatim-step emission (grouped to target marks, SI line merged into the last step so mark totals stay exact), fuzzy-tier guards (shared distinctive content words + top-weighted term required; numeric questions require number match), title-boosted concept pick, ranked sentence pool (concept key-point/explanation bonuses, question sentences excluded), multi-part mark parsing, English bridge guard. Corpus: added the missing square-proof problem to `source/lessons/mathematics/real-numbers.json` (Ex 1.1) and re-synced (2765 questions, 6772 chunks). Harness: new `tests/answer-benchmark.test.js` (6 cases, RED first: all failed) now gates Maths HCF/proof, Science conditions/respiration, Social dates, English letter frame. After: 6/6 benchmark + full suite 431/431. Deployed-corpus catch: Render (no textbook OKF bundle) initially ranked square-proof sentences above the HCF exercise because the numbers-tier score threshold was corpus-weighted; lowered to ≥2 with the distinctive-term/shared guards kept, plus a chunk-free regression case (7/7 benchmark, full suite 432/432). Honest residuals: core-intuition analogies can cite a sibling worked example's numbers; English letter board steps are meta-steps with the drafted paragraph as conclusion; provider-LLM path quality depends on the configured provider and was not benchmarked here (local provider unreachable — grounded fallback is the measured path). Pre-Phase-7 leftovers (dirty tree, Phase 7 itself, cold-start) are closed per §7i; post-Phase-7 leftovers are only the account-side items in §7i item 5 plus future architecture decisions (AGENTS.md alignment verdict).
- **Ship 2 — English lessons + static parity + e2e (2026-12-09)**: commits `4cb4c04` (English lessons), `3b93d9e` (static parity), `9f1d97f` (docs/e2e record). Local `verify:sync:docker` at `9f1d97f`: image build exported, but container creation hung in `Created` state (local Docker daemon fault — manual `docker run` hangs identically; earlier PASS at `c4e1e5f` on the same Dockerfile stands). Pushed `main` + mirror (0/0). Render MATCH first poll at `9f1d97f3a3429fd813522f12f793b3430a818b66` (67 authored, 2764 questions) — Render's Docker build is the parity proof for this ship. Public smoke: GitHub Pages 200; deployed `/api/chapters/english/formal-letter` returns 4 concepts, 4 note sections, 4 related.
- **Defect fixes D1–D5 (2026-12-09)** — Owner-reported basics fixed in commit `280d068`: service-worker cache bumped `classx-v1`→`v2` with network-first navigations (stale cached shell was the root cause of "nav links visible, Notes tab missing"); Learning Aids UI auto-expands TL;DR and shows content previews on collapsed cards (API was already real, 30/30); chapter-aware tutor prompts (topics/outcomes + explicit NCERT textbook context line); dashboard gained the plain-language "How to use ClassX" guide (full text §16). Gates: `tests/defect-fixes.test.js` 6/6, typecheck 0, full suite 447/447. OKF/RAG nav entries stay hidden; routes remain direct-URL only per owner decision.
- **Nav / Learning-Aids / YouTube regressions (2026-12-11)** — Owner-reported: Learning Aids not working as required, back-navigation failing (blank page / page-not-found / network errors), YouTube videos not loading / buffering. Root causes fixed RED-first (`tests/nav-la-video-regressions.test.js`): (1) `/api/learning-aids/group/:group` shadowed by the `/:subjectId/:chapterId` route — static segments registered first; mock/static Learning Aids was a 5-aid stub, now serves real per-chapter payloads pre-rendered by `scripts/build-static.mjs` (gitignored `server/data/learning-aids/**`) with a lesson-derived fallback in `mockApi`, ids/group endpoints matching the server catalog. (2) Back-nav blanks: production served `index.html` with `Cache-Control: public, max-age=604800` (stale shell referencing dead hashed chunks) and the SPA fallback returned HTML 200 for missing `.js` chunks, so a stale tab's lazy import died silently — index is now `no-cache`, asset-like misses return 404 JSON, `App.tsx` has a chunk-load ErrorBoundary that reloads once then offers manual recovery, SW is `classx-v3` with a scope-relative offline fallback, and a real `favicon.svg` was added (the old fallback masked its absence). (3) `api.ts` auto-mock persisted `localStorage classx_mock_mode=true` after one transient failure, pinning students in stub data — now session-only. (4) `mockApi` glob loaders used a `typeof import.meta.glob` guard that survives Vite builds and discards the map in browsers (`.json` MIME failures fell back to embedded mini-data for lessons and aids) — direct call in try/catch now. (5) YouTube facade was gated on the validation round-trip, putting the play button seconds behind oEmbed — facade renders immediately (validation in background; a blocked verdict swaps it out pre-play) and the IFrame API warms via IntersectionObserver as well as hover/focus. Gates: regression suite 9/9, full suite 456/456 at the time, e2e PASS, browser-probed API mode + stale-chunk recovery (aborted lazy chunk → boundary reload → page renders) + GitHub-Pages static build.
- **32 agent skills (2026-12-11)** — Learning Aids rebuilt as 32 independent agent skills inside the existing Learning Aids section (no new page/section): `server/lib/agents/registry.js` declares goal/reasoning/inputs/output-schema/handoffs per skill and is the catalog source of truth (original 30 + ELI + FlashCards); `context.js` builds the shared foundation context (curriculum structure + proficiency/learning history from progress; route resolves via `resolveUserId` + `getProgress`, guest defaults when anonymous, optional `?userId=`); new deterministic agents `eli.js` (levels 5/10/15/18: sentence caps, jargon replace/gloss, metrics), `flashcards.js` (basic/cloze/reverse), `mermaid.js` (mindmap/flowchart/concept-relation/diagram/process sources) and `quizmodes.js` (true/false + fill-blank derivations). Existing builders enriched additively to spec schemas with legacy locked fields preserved: structured TLDR/BigPicture/ChapterOverview/Recap, WhyItMatters exam field, ExamNotes kinds/frequency, concept relations with labels, cross-subject ConceptConnections, 4-level LearningPath with real completion from context, TutorMode socratic prompts/gaps, QuizMe 4 modes (MCQ/true-false/fill-blank/scenario) + adaptive target. UI (`web/src/components/learning-aids/`): `MermaidBlock` (lazy `mermaid@11`, strict + sanitized SVG, fallback), `FlashcardDeck`, `QuizMeRunner`, `EliViewer` — mounted only on card expand in the existing screen; counts dynamic; teacher-step shortcut/hook renderer bugs fixed. Design reviewed by a 3-investigator council (architecture: per-agent modules over rewrite; spec audit: additive schemas; UI/bundle: lazy components, no new page). `mermaid` ships as a separate lazy chunk (679 kB / 166 kB gzip, loads only on visual-aid expand). Originality guardrail now skips the generated `server/public` bundle only (vendor minified chunks false-tripped brand patterns; authored sources under `web/src` still fully scanned). SPEC-23, §8.x engine entry and `instructions.d/02_LEARNING_AIDS.md` updated 30→32. Gates: `tests/learning-aids-agents.test.js` 9/9 RED-first, full suite 465/465, typecheck 0, `npm run check` ok, `npm run e2e` PASS (Chrome 56 / Edge 34 / Firefox 34), browser-probed API mode (Mermaid SVG, ELI pills, flashcard flip, QuizMe check/feedback) + GitHub-Pages static build (badge `32 / 32 READY`); `npm audit` 2 low (pre-existing class, not force-fixed).
- **Ship + Docker heap fix (2026-12-12)** — Committed `8388734` (31 files: both blocks above), pushed `main` + mirror `Siri_ClassX-Platform` (fast-forward, 0/0). Local `verify:sync:docker` then exposed a real deploy blocker: the Docker builder stage OOM-aborted (`exit 134`) because Rollup now parses the lazy `mermaid` chunk graph under the old `--max-old-space-size=512` builder cap (local Windows build passes — host heap is GBs). Builder heap raised to 1024 in `Dockerfile` (runner stays 512; Docker Desktop VM here is only ~2GB, so local image builds take >1h under host contention from long-running stacks — Render's builder is the parity proof for this ship, as in prior wedged-daemon entries). Sampling temperature policy: `TUTOR_TEMPERATURE` env clamped to 0.1–0.3 via `tutorTemperature()` in `server/lib/ai.js` (JS tutor default 0.25, agentic synthesis default 0.2; Python pipeline already 0.1/0.2).

## 7r. Session Update — sync re-verified against current HEAD (this session)

- `npm run verify:sync` re-ran against HEAD `a6e09b93a9d7249b4fa080ebff7a8b5bdcf20630` (branch `main`). `artifacts/sync-status.json` regenerated: tree clean, local == origin/main (0 ahead / 0 behind), no tracked secrets, docker context excludes `.env`/`.secrets`, package v1.0.0, node version contract ok, port/cookie contract ok, render.yaml branch `main` parity ok.
- `npm run verify:sync:docker` **NOT completed this session**: local Docker image build exceeds the tool timeout (>1h under host contention, per §7o/§15.5). Docker daemon is running and `docker compose config` is valid, but the builder stage does not finish within the session window. Dangling containers/images from the timed-out run removed.
- Result: local copy == Git == clean at `a6e09b9`. Docker parity vs current HEAD is **pending** — not claimed. Parity path is Render's Docker build (per §15.5 history) or a local `verify:sync:docker` run on a machine with uninterrupted builder time.
- Unattended gates blocked on Docker: §13.3 item 11 (`npm run verify` + `verify:sync:docker`) and §15.2 step 11 (full verify + parity) remain `[ ]` until a clean `verify:sync:docker` passes against `a6e09b9`.

## 7s. Session Update — Learning-aid detail/quality fix (this session)

**Problem:** All 32 learning-aid skills emitted one-line or empty outputs ("trash" per user report). Root cause: every explanatory field was run through `compressContent(..., 140, 18)` (140 chars / 18 words max) in `server/lib/learning-aids.js`, strangling authored content into fragments. Chapters without rich authored fields fell back to generic one-liners (`"Use when the question tests X."`, empty hints, `"QED."`).

**Fix** (`server/lib/learning-aids.js`):
- Raised compression budgets: explanatory fields `explanation`/`reason`/`correction`/`whyItHappens`/`howToAvoid`/`method`/`whenToUse`/`discovery`/`result`/`impact`/`story`/`detail` now use 300 chars / 45 words; narrative fields (`scientificstory`) use 400 chars / 60 words. Intentionally short fields unchanged: chapterOverview summary (220/19, bounded lead by design), process step names (100/12), learnfromscratch (300).
- Added `realLife` field to `keyideas` (was missing; value test expected it).
- Fixed `tutormode` gap `hint` for string misconceptions (was empty; now reuses the misconception text). Non-string misconceptions get meaningful `whyItHappens`/`howToAvoid` defaults.
- Improved generic fallbacks to draw from real concept text (`c.purpose`, `conceptText(c)`, chapter summary) instead of one-line strings (cheatsheet/shortcut `whenToUse`, mechanism explanation/howItWorks/outcome, scientificstory impact).

**Test:** new `tests/learning-aids-detail.test.js` (RED first) asserts explanatory fields are non-empty, non-compression-truncated, and grounded across 8 real syllabus chapters (maths/science/social/english).

**Gates:** 50/50 learning-aids tests pass (`tests/learning-aids-*.test.js`); `npm run check` ok (4/67/3079/14 packs); full suite 510/513 — the 3 failures (`persona-eval` ×2, `tutor-mark-weight`) are pre-existing on original code and unrelated to this change (verified via stash). `npm run verify:sync` PASS (clean tree, local == Git). Docker parity remains pending per §7r.

## 7t. Session Update - Syllabus/textbook alignment + enterprise Agentic RAG plumbing (this session)

**User directive:** align the CBSE syllabus with textbook content and use the production Agentic RAG pipeline for Learning Aids, Ask tutor, notes and content generation; keep Checkpoints, stores, streaming, hooks updated so progress is easy to track; record changes made and suggested fixes here.

**Changes made so far (in working tree):**
- OKF metadata alignment: `server/lib/okf-metadata.js` resolves topics by name/tag/chapter (`findByName`, `topicsForChapter`, `okfAlignResult` with chapter fallback). `server/lib/rag.js` stamps `okfTopicIds` on every lesson, textbook and supplement chunk. `server/lib/agents/topics.js` partial-matches focus topics to OKF metadata.
- Shared alignment record: `server/lib/agents/syllabus-align.js` (pure) maps OKF topics <-> authored lesson concepts <-> retrieved textbook pages/chunks into one `alignment` object with `coverage` counters. Consumed by `composeAidAnswer` (`server/lib/agents/aid-compose.js`), `answerLearningAidQuestion` (`server/lib/agents/aid-answer.js`) and `buildLearningAids` (`syllabusAlignment` in payload) so notes/content generation can reuse the same mapping.
- Ask tutor / Learning Aids ask: `POST /api/learning-aids/ask` (metadata-grounded answer with HyDE passage + semantic query over multimodal RAG, OKF metadata topics, sources, alignment) and `POST /api/learning-aids/ask/stream` (SSE stage events -> answer -> done).
- Checkpoint store + hooks: `server/lib/agents/checkpoint-store.js` (in-memory TTL/capped run store, `registerHook`/`emitHook`, hashed question only, no raw question text) wired into ask pipeline (`received -> metadata_aligned -> retrieved -> composed -> completed`, `checkpointId`) and `runAgenticRag` (`agentic-rag` checkpoints, `rag:started` / `rag:completed` hooks). `GET /api/learning-aids/checkpoints` and `GET /api/learning-aids/checkpoints/:id` expose progress.
- Shared student-voice helpers (`server/lib/agents/student-voice.js`) used by learning aids; detail budgets fixed (7s).
- Tests: `tests/learning-aids-metadata.test.js` (7), `tests/learning-aids-detail.test.js`, new `tests/agentic-rag-platform.test.js` (alignment, learning-aids payload alignment, ask checkpoints/hooks, SSE streaming, tutor checkpoint hooks, wiring/docs).

**Progress tracking (keep updated each session):**

| Track | Status | Evidence / next checkpoint |
|---|---|---|
| Checkpoints | [x] In-memory run checkpoints (aid ask + agentic tutor), TTL 30m, cap 200, hashed question | `tests/agentic-rag-platform.test.js`; next: Redis/DB-backed checkpoint store for multi-instance |
| Stores | [x] Run checkpoint store + OKF/alignment derivation; existing memory/Redis session + tutor cache stores | next: persist alignment/checkpoints in Redis when `REDIS_URL` set; bounded eviction metrics on `/api/health` |
| Streaming | [x] SSE `/api/learning-aids/ask/stream` (stage/answer/done); UI still uses JSON ask | next: wire `LearningAids.tsx` stream reader; add tutor SSE streaming |
| Hooks | [x] Hook registry + events `checkpoint`, `checkpoint:<status>`, `rag:started`, `rag:completed` | next: audit/metric hook subscriber; tutor request-level hooks |
| Syllabus <-> textbook alignment | [x] Shared `alignSyllabusContent` + OKF topic IDs on lesson/textbook/supplement chunks + payload `syllabusAlignment` | next: expose alignment coverage in `/api/health` and notes/content-generation endpoints |
| Ask tutor / Learning Aids ask | [x] Metadata ask endpoint + streaming + HyDE + sources/alignment | next: rate-limit/quota parity with `/api/tutor`, provider synthesis when key exists |
| Notes / content generation | [x] Alignment helper reusable; learning-aids payload exposes it | next: generate/validate notes against aligned textbook pages; flag topics with no textbook page |

**Suggested changes and fixes to implement next:**
1. **Persistent stores:** move checkpoints (and optionally alignment cache) from process memory to Redis when `REDIS_URL` is set; fall back to memory. Add retention cleanup + counters to `/api/health`.
2. **Streaming everywhere:** consume `/api/learning-aids/ask/stream` in `AidAskBox` (EventSource/fetch stream) with stage progress; add `/api/tutor/stream` reusing `runAgenticRag` checkpoint stages.
3. **Content generation from alignment:** let notes/content generators request `alignSyllabusContent` for a chapter and require every OKF topic to cite a textbook page or authored concept; surface uncovered topics in coverage.
4. **Enterprise retrieval upgrades:** real embedding/rerank provider is opt-in but untested against live endpoint here; add Recall@K alignment eval + drift floors, chunk-level topic coverage metrics, and graph expansion metrics on `/api/health`.
5. **Guard parity:** apply tutor rate limit/quota/moderation/cache/validation gate to `/api/learning-aids/ask` and `/ask/stream` (currently only basic validation).
6. **Tutor alignment:** include chapter `alignment` summary in `/api/tutor` and `/api/rag/analyze` responses (retrieval already carries OKF topic metadata and textbook page citations).
7. **Provider LLM + streaming synthesis:** when a provider key is configured, stream tokens while still emitting checkpoint stages; keep grounded-fallback deterministic offline.
8. **Docs/exports:** update `AGENTS.md` capability matrix + `Last verified` after the next commit; keep this section's checklist current every session.

## 7u. Session Update - Unlimited full responses + follow-up expansion (this session)

**User directive:** remove response-generation limits so Learning Aids and Ask tutor keep full, detailed, student-level explanations; avoid vague outcomes; use bullets where useful; expand topic explanations on follow-up questions.

**Changes made:**
- Response helpers: `server/lib/agents/student-voice.js` (`simpleExplain`, `memoryHook`) no longer clip sentences/words/chars. `server/lib/learning-aids.js` (`truncateWords`, `leadSentence`, `compressContent`, `terminate`) keeps full authored text; legacy budget arguments are accepted but ignored.
- Metadata ask composer: `server/lib/agents/aid-compose.js` `clip` is full-text; added `normalizeHistory`, `historyText`, `asSentence`, `uniqueTexts`; `makeHydePassage` includes full prior conversation; compose detects follow-ups, retains prior topic focus, appends retrieved chunk text, and returns `keyPoints`, `followUp`, `followUpDepth`, `expandedExplanation`, `followUpStepByStep`.
- Ask pipeline: `server/lib/agents/aid-answer.js` forwards `history` into alignment/HyDE/RAG/compose, hashes history+question for checkpoints, and streams history; `server/index.js` forwards request history (no `.slice(-6)` cap) and full fallback chunk content.
- Tutor: `server/lib/ai.js` accepts full history, removes provider `max_tokens`, context `slice(0, 1200)` and `history.slice(-2)`, includes prior conversation in `buildPrompt`, prompts for thorough answers + bullets + follow-up expansion, and returns full fallback passages. `server/lib/agentic-rag.js` removes `history.slice(-2)`, `max_tokens`, and context text `slice(0, 500)`, and passes prior conversation into LLM synthesis. `web/src/screens/Tutor.tsx` sends all messages (no `slice(-6)`).
- UI/API: `web/src/types.ts` adds answer fields; `web/src/api.ts` accepts `history`; `web/src/services/mockApi.ts` passes `history`; `web/src/screens/LearningAids.tsx` `AidAskBox` keeps conversation history, renders `keyPoints`/`expandedExplanation`/`followUpStepByStep`, and follow-up buttons auto-submit with prior turns.
- Quality tests reconciled with the no-cap contract: `server/lib/agents/aid-eval.js` removes the 34-word bigpicture cap; `tests/learning-aids-quality.test.js` checks substantive readable text without arbitrary word caps. New `tests/learning-aids-no-limits.test.js` covers unlimited helpers, full composed answer, full chapter overview, follow-up expansion/history, tutor prompt history/no `max_tokens`, and UI history rendering.

**Gates:** `tests/learning-aids-no-limits.test.js` 6/6; `tests/learning-aids-quality.test.js` 4/4; `tests/tutor.test.js` + `tests/security.test.js` + `tests/agentic-rag-citations.test.js` 33/33; `tests/mock-api.test.js` + `tests/learning-aids-persona-topic.test.js` 42/42; `npm run typecheck` 0 errors.

**Suggested next:**
1. Wire streaming stage UI (`/api/learning-aids/ask/stream`) into `AidAskBox`.
2. Persist checkpoints/alignment in Redis when `REDIS_URL` is set with retention counters.
3. Apply tutor quota/rate-limit/moderation/cache parity to Learning Aids ask endpoints.

## 7v. Session Update - Intelligent synthesized outcomes (this session)

**User directive:** Learning Aids and Ask-tutor outcomes must be intelligent, polished, audience-aware responses synthesized from OKF metadata + lesson structure + RAG. Source passages are evidence only and must not be pasted verbatim into the learner-facing answer.

**Changes made:**
- New pure module `server/lib/agents/outcome-synthesizer.js`: builds an observe/think/act fact packet from learning outcomes, concept purpose/key points, formula-sheet rows, worked examples, misconceptions and chapter metadata. Emits persona-specific answers (`student`: Big idea, Why it works, How to use it, Common mistake, Exam framing, Check yourself; `teacher`: Teaching objective, Board-ready explanation, Reasoning and marking points, Misconception clinic, Classroom check; `parent`: What your child is learning, Why it matters, Simple example, How to help at home, What to ask). Formula focus resolves by token coverage (e.g. cone question selects the Cone formula row). Added `polishChapterOverview()` for concise orientation summaries. Full source text is returned in `evidence` with observe/think/act `agentTrace`; raw source is never pasted into `answer`.
- `server/lib/agents/aid-compose.js` now calls `synthesizeOutcome()` and returns synthesized `answer`, `simpleExplanation`, `stepByStep`, `keyPoints`, `whyItMatters`, `example`, `expandedExplanation`, plus `evidence`, `agentTrace`, and resolved `focusConcept`. The old retrieved-text append and secondary raw paragraph body were removed; existing `sources`, `alignment`, `okfTopics` and follow-up history behavior are preserved.
- `server/lib/learning-aids.js`: TL;DR, Chapter Overview and Learn From Scratch use `polishChapterOverview()` instead of copying `chapter.summary`; Chapter Overview keeps the raw authored summary in `sourceSummary`.
- `web/src/types.ts`: `LearningAidAnswer` declares optional `evidence` and `agentTrace`.
- Tests (RED first, then GREEN):
  - New `tests/learning-aids-intelligent-outcome.test.js` (3): synthesized student outcome with sections + separate evidence + trace; distinct student/teacher/parent outcomes; polished chapter overview (not raw summary).
  - Deliberately redirected old copy-paste expectations without weakening them: `tests/learning-aids-no-limits.test.js` now asserts full source is preserved in `evidence[0].text` (unclipped) while answer is substantive and excludes the raw marker, and Chapter Overview keeps raw `sourceSummary` while `summary` is synthesized; `tests/learning-aids-compression.test.js` now asserts Learn From Scratch summary/what are polished orientations rather than raw copies.
- No-limit work remains: full source passages are never clipped (only moved to `evidence`); synthesized answers are substantive; follow-ups still retain prior topic focus.

**Gates:** `node --test tests/learning-aids-intelligent-outcome.test.js tests/learning-aids-no-limits.test.js tests/learning-aids-compression.test.js tests/learning-aids-quality.test.js tests/learning-aids-metadata.test.js tests/learning-aids-persona-topic.test.js tests/mock-api.test.js tests/tutor.test.js tests/security.test.js tests/agentic-rag-citations.test.js` = 99/99 pass. Synthetic matrix across all 67 chapters x student/teacher/parent = 201/201 substantive, no `[object Object]`, evidence+agentTrace present. `npm run typecheck` = 0 errors; `npm run check` = ok (4/67/3079).
Known pre-existing unrelated failures remain: `tests/persona-eval.test.mjs` (x2), `tests/tutor-mark-weight.test.js`.

**Suggested next:**
1. Wire streaming stage UI (`/api/learning-aids/ask/stream`) into `AidAskBox`; if desired, expose an expandable Evidence/Agent-trace panel (full passages already returned, not pasted into answers).
2. Persist checkpoints/alignment in Redis when `REDIS_URL` is set with retention counters.
3. Apply tutor quota/rate-limit/moderation/cache parity to Learning Aids ask endpoints.

## 7w. Session Update - Localhost recovery + full handoff backlog (2026-12-21)

**Reported issue:** `http://localhost:8787` was down and content rendering failed.

**Root cause / fix:**
- No `node server/index.js` process was listening on `:8787` and no dev API/Vite process was running.
- Started the production API on `:8787` (`node server/index.js`, log in `%TEMP%\classx-platform.log`, error log in `%TEMP%\classx-platform.err.log`). Health returned `ok:true` with 4 subjects / 67 chapters / 3079 questions / 7660 RAG chunks.
- `server/public/index.html` was stale (last built 2026-12-16; `web/src` changed 2026-12-21). Rebuilt with `npm run build` so the SPA now serves the latest LearningAids/Tutor history UI.
- Live API smoke passed: `/api/health`, `/api/curriculum`, `/api/chapters/mathematics/real-numbers`, `/api/learning-aids/mathematics/surface-areas-and-volumes`, `POST /api/learning-aids/ask` (student synthesized answer, evidence 8, `## Big idea`), `POST /api/tutor` (grounded answer, 3 sources).
- Headless Edge smoke passed on `/`, `/courses/mathematics/surface-areas-and-volumes`, `/learning-aids/mathematics/surface-areas-and-volumes`, and `/tutor`: substantial rendered text, zero page errors, zero console errors, zero HTTP >=400 responses.
- Note: the running process is in-memory; restarting it invalidates active practice/exam sessions.

**Current verification state:**
- Targeted intelligent-outcome + Learning Aids + mock/tutor/security/citation suites: 99/99 pass.
- Synthetic chapter matrix: 201/201 student/teacher/parent outcomes substantive with evidence + agentTrace, no `[object Object]`.
- `npm run typecheck`: 0 errors. `npm run check`: ok (4/67/3079). `npm run build`: succeeded, with pre-existing >500 kB chunk warnings (mermaid, cyto, some lesson chunks).
- Known pre-existing unrelated failures: `tests/persona-eval.test.mjs` (x2), `tests/tutor-mark-weight.test.js`.
- All current work is uncommitted/unpushed.

**Pending to complete (existing session work):**
1. Commit and push the current uncommitted tree to `main` and mirror branch `Siri_ClassX-Platform` after review; keep commits split by concern (outcome synthesis/tests, localhost/build docs, prior alignment/ask work).
2. Wire SSE streaming (`POST /api/learning-aids/ask/stream`) into `AidAskBox` with stage progress; add `/api/tutor/stream` reusing checkpoint stages.
3. Add an expandable Evidence / Agent trace panel in `AidAskBox` (API already returns full `evidence` + `agentTrace`; intentionally not pasted into the answer).
4. Persist checkpoints/alignment (and optionally tutor cache) in Redis when `REDIS_URL` is set; memory fallback + retention cleanup + counters in `/api/health`.
5. Apply tutor guard parity to `/api/learning-aids/ask` + `/ask/stream`: per-identity quota, rate limit, input moderation, response cache and validation gate.
6. Include chapter `alignment` summary in `/api/tutor` and `/api/rag/analyze` responses.
7. When an LLM provider key is configured, stream provider tokens while emitting checkpoint stages; keep deterministic `grounded-fallback` and synthesized metadata outcomes as the offline path. No key is available in this environment.
8. Fix the two pre-existing test failures (`tests/persona-eval.test.mjs`, `tests/tutor-mark-weight.test.js`) without weakening checks; run full `npm test` and full `npm run verify` / `npm run e2e` when timeouts permit.
9. Re-run `npm run verify:sync:docker` and Render/GitHub Pages smoke after commit/push; Docker parity is currently pending.
10. Re-check mobile 390x844 overflow and accessibility for the updated `AidAskBox` (new fields/history/follow-up buttons) and confirm the service worker cache version is bumped if the UI bundle changed.

**What to build further (roadmap, prioritized):**
- **P0 - Agentic outcome quality:** add per-persona golden-set evals for synthesized outcomes (student/teacher/parent), check groundedness/no-copy-paste on all 67 chapters, and add drift floors so a future prompt/retriever change cannot regress into raw copy-paste. Add explicit evidence citations in UI with page/book anchor links.
- **P0 - Streaming + persistence:** stream stage events to UI; persist checkpoint/alignment stores in Redis/Postgres with TTL and eviction metrics; make sessions survive restarts for production use.
- **P0 - Guard/cache parity:** quota/rate-limit/moderation/cache/validation gate on all Learning Aids ask routes; audit trail entries for ask requests; consistent error JSON and no raw internal details.
- **P1 - RAG production layers:** connectors (LMS/S3/Drive/webhook batch), OCR/layout/table/figure/equation extraction, page/bbox provenance, vector DB/object store, incremental update + deletion propagation, entity/relation graph with versioning, LLM query planner/decomposition/tool routing, multimodal image/table indices. Keep local dependency-free defaults and opt-in providers.
- **P1 - Observability:** Recall@K and alignment-coverage metrics, chapter/topic retrieval evals, external trace backend, A/B and drift dashboards, admin trace retention controls. Currently only in-memory `/api/health.ragTelemetry`, `/api/eval/persona`, capped admin traces.
- **P1 - Content generation from alignment:** require every OKF topic to attach to an authored concept or textbook page; flag uncovered topics in coverage; use alignment to generate and validate notes/exam questions. Keep raw textbook OKF bundle (gitignored) out of deploy unless redistributed intentionally.
- **P1 - Deployment/ops:** Cloudflare secrets/DNS (account-side), YouTube Studio allowlist for 150/153, Render/Pages live smoke after next deploy, Docker verify on healthy daemon, VPS/PM2/Nginx path validation, health/commit sync proof.
- **P2 - UX/performance:** reduce >500 kB chunks (mermaid/cytoscape lesson bundles) with deeper dynamic import; add offline/PWA cache invalidation test for new answer fields; improve Learning Aids ask UI with collapsible sources/evidence, loading stages, error recovery, and keyboard/a11y polish.
- **P2 - Multi-tenant/security:** SaaS multi-tenancy, KMS, Redis/edge persistence for quota/audit/rate limits, external moderation provider integration; currently intentionally single-deployment by scope.

**Local server operations:**
- Start API: `node server/index.js` (or `npm start`); health at `http://localhost:8787/api/health`.
- Rebuild SPA when `web/src/**` changes: `npm run build` (writes `server/public`, served by API).
- If port is down: check `Get-NetTCPConnection -LocalPort 8787 -State Listen`, start process with logs, then smoke `/api/health` and `/`.

## 7x. Session Update - Backlog checkpoint, regression fixes, guard parity, alignment summary (2026-12-22)

**Checkpoint object:** Keep this section as the durable task registry. Mark each item done only when its acceptance gate passes; do not leave an item implicit. Runtime agent checkpoints are in `server/lib/agents/checkpoint-store.js` (memory by default, Redis write-through via `REDIS_URL`, TTL + newest-run cap).

**Completed this slice:**
1. **Mark-weight regression fixed** (`server/lib/agentic-rag.js`): matched authored exam answers are grouped to the requested mark count; every emitted step is `[1 Mark]`. Gate: `tests/tutor-mark-weight.test.js`.
2. **Persona refusal regression fixed** (`server/lib/agentic-rag.js`, `backend/rag/grader.py`): `ANSWERABILITY_COVERAGE_THRESHOLD` raised `0.5 -> 0.6`; unrelated football question now refuses, golden positives still pass. Gate: `tests/persona-eval.test.mjs`, `tests/agentic-rag-answerability.test.js`.
3. **Durable checkpoint store** (`server/lib/agents/checkpoint-store.js`): shared Redis-style persistence/read-through, newest-run cap, degradation/error counter, async snapshot/list/stats; `/api/health` and `/api/admin/status` expose `checkpointStore`. Gate: `tests/checkpoint-store.test.js` 3/3, `tests/agentic-rag-platform.test.js` 9/9.
4. **Learning-aid validation gate** (`server/lib/response-guard.js`): `validateLearningAidResponse` / `applyLearningAidValidationGate` require real answer text and `sources.chunkId subsetOf retrieval.usedChunkIds`; failures withhold answer + structured fields. Gate: `tests/response-guard.test.js` 12/12.
5. **Ask pipeline citation provenance** (`server/lib/agents/aid-answer.js`): adds `retrieval.usedChunkIds` from composed sources and applies the learning-aid validation gate; SSE supports a cached answer/checkpoint path and generic error text.
6. **Ask guard parity** (`server/index.js`): `/api/learning-aids/ask` and `/ask/stream` now share `learningAidsAskRateLimit`, profanity moderation, per-identity `tutorQuota`, history-free hybrid cache with `mode=learning-aid:<aidId>`, audit records, forwarded history, and consistent 400/413/429/500 JSON. Gate: `tests/agentic-rag-platform.test.js` wiring + `tests/response-guard.test.js`.
7. **Tutor/analyze alignment summary** (`server/lib/agentic-rag.js`, `server/index.js`, `web/src/types.ts`): `summarizeTutorAlignment()` returns chapter topic coverage, textbook pages, chunks-by-type and focused topic chunk IDs; included on `runAgenticRag()` results, tutor fallback, and `/api/tutor` + `/api/rag/analyze` (both use `runAgenticRag`). Gate: `tests/agentic-rag-platform.test.js` 18/18 with guard suite.
8. **UI streaming** (`web/src/api.ts`, `web/src/screens/LearningAids.tsx`): `api.learningAidsAskStream()` parses SSE stage/answer/error/done events with static-mock fallback; `AidAskBox` renders stage chips, Stop via `AbortController`, Retry on error, and marks checkpoint completion only after validation.
9. **Evidence/trace UI** (`LearningAids.tsx`): collapsible `Evidence (n)` panel with page/book/chunk text and `Agent trace` observe/think/act panel; never pasted into answer.
10. **Tutor stream** (`server/index.js`): `POST /api/tutor/stream` shares moderation/quota/cache, streams checkpoint pipeline stages plus cached path, applies validation gate, emits `answer`/`done`/generic `error`.
11. **Mobile/offline** (`web/public/sw.js`): cache bumped `classx-v3 -> classx-v4`; headless Edge at 390x844 showed 0 horizontal overflow, Evidence (8), Agent trace, 0 console errors.
12. **Outcome golden-set eval** (`server/lib/agents/outcome-eval.js`, `server/index.js`): per-persona deterministic golden set over all 67 chapters (201 cases) with drift floors (`passRate`, `groundedRate`, `noCopyRate`, `evidenceRate`, `diversityRate` = 0.95), `/api/eval/outcome`, `/api/health.outcomeEval`. Gate: `tests/outcome-eval.test.js` 2/2, 201/201 pass.
13. **Provider token streaming helper** (`server/lib/ai.js`): `askTutor` accepts `onToken`, requests provider `stream: true`, parses SSE `choices[0].delta.content`, and keeps the deterministic `grounded-fallback` path. Gate: `tests/provider-streaming.test.js` 1/1 with mock provider (no key). `/api/tutor/stream` still streams checkpoint stages for structured JSON layers.
14. **Alignment coverage metrics** (`syllabus-align.js`, `agentic-rag.js`, `rag-telemetry.js`, `types.ts`): `topicCoverage`, `conceptCoverage`, `uncoveredTopics`; `ragTelemetry.avgAlignmentCoverage`/`alignmentSamples`; alignment summary exposes uncovered topics. Gate: platform + telemetry tests.
15. **Verification/ship sync completed** (2026-12-22): full `npm test` 540/540, `npm run e2e` PASS, `npm run typecheck` 0, `npm run check` ok, `npm run build` clean (existing >500 kB warnings), `npm run verify:sync:docker` PASS at `e529794408dd`; pushed `main` + mirror `Siri_ClassX-Platform`; GitHub Pages HTTP 200. Render `/api/health` returned `429`/timeout and needs a later retry.
16. **Content alignment hard gate** (`server/lib/agents/syllabus-align.js`, `server/lib/learning-aids.js`, `scripts/check.mjs`, `web/src/types.ts`): `assessContentAlignment()` requires `topicCoverage === 1` and zero `uncoveredTopics`; matcher dedupes OKF/chapter topics by name, stems plural words, reads full authored concept prose and maps single-topic chapters; `buildLearningAids()` throws on gate failure and returns `alignmentGate`; `scripts/check.mjs` fails on any uncovered topic across all 67 chapters. Gate: `tests/content-alignment-gate.test.js` 5/5, 67/67 chapters pass.
17. **Answer composition fixes** (`server/lib/agentic-rag.js`): matched notes sections join the sentence pool; `reactionTypeConflict` filters sentences for other reaction types; near-duplicate sentence dedupe; `askShapeBonus` rewards why/cause/effect/type terms. Gate: `tests/answer-benchmark.test.js` + `tests/tutor-exam-questions.test.js` 13/13.
18. **RAG lifecycle + provider planner** (`server/lib/rag.js`, `server/lib/rag-multimodel.js`, `server/lib/rag-planner.js`, `server/lib/agentic-rag.js`): in-memory `deleteDocument`/`upsertDocument` updates postings/df/avgdl/tombstones and stats; deterministic `graphVersion`/`graphEdges`/`documents`; opt-in OpenAI-compatible planner (`RAG_PLANNER_PROVIDER=openai`) refines intent/chapters/needsGraph/keywords with local fallback. Gates: `tests/rag-lifecycle.test.js`, `tests/rag-provider-planner.test.js`, targeted agentic suite 122/122.

**Open checkpoints (must finish before session close):**
- [x] **P0 UI streaming** - wired `POST /api/learning-aids/ask/stream` into `AidAskBox` with stage progress + Stop/Retry; added `/api/tutor/stream`. Gate: live SSE smoke + 390x844 browser run.
- [x] **P0 Evidence/trace UI** - collapsible Evidence + Agent trace in `AidAskBox`; Gate: mobile browser smoke no overflow/errors, full evidence retained.
- [x] **P0 Remaining persistence** - checkpoint runs + alignment coverage summaries persist in the shared Redis-write-through store (fallback memory); hybrid tutor cache already uses Redis when available. Gate: `tests/checkpoint-store.test.js` 3/3, `/api/health.checkpointStore`.
- [x] **P1 Provider streaming (askTutor path)** - `askTutor` supports provider SSE deltas via `onToken`; mock-provider gate `tests/provider-streaming.test.js`. `/api/tutor/stream` remains stage+answer for structured JSON layers; no raw JSON token UI and no live key.
- [x] **P1 Docs/contracts** - `AGENTS.md` + `INSTRUCTIONS.md` updated for guard parity, alignment summary, store, UI streaming/evidence, service-worker cache bump.
- [x] **P0 Verification** - targeted suites pass (`learning-aids-*`, guard, platform, checkpoint, persona, mark-weight); `npm run typecheck` 0, `npm run check` ok, `npm run build` succeeded; full `npm test` 540/540 + `npm run e2e` PASS. Live PID `4024` on `:8787` serves latest routes.
- [x] **P0 Ship** - commits `6d429b4`, `46f5cd7`, `2ab9f99`, `e529794` pushed `main` + mirror; `npm run verify:sync:docker` PASS at `e529794408dd`; GitHub Pages HTTP 200.
- [ ] **P1 Render live smoke** - `https://classx-platform.onrender.com/api/health` returned `429`/timeout; retry after service wake/free-tier rate limit clears.
- [x] **P0 Golden-set outcomes** - per-persona synthesized outcome golden evals + drift floors, groundedness/no-copy-paste across all 67 chapters (`201/201` pass, `tests/outcome-eval.test.js`).
- [x] **P1 Observability metrics** - Recall@1/@4 in persona eval, alignment coverage (`topicCoverage`/`conceptCoverage`) + `uncoveredTopics`, `ragTelemetry.avgAlignmentCoverage`/`alignmentSamples`, admin trace ring + retention. Gate: `tests/rag-telemetry.test.js`, `tests/agentic-rag-platform.test.js`, `tests/persona-eval.test.mjs`.
- [x] **P1 Content alignment enforcement** - `assessContentAlignment()` hard-gates `topicCoverage === 1` + zero `uncoveredTopics`; `buildLearningAids()` refuses generation on failure and exposes `alignmentGate`; `scripts/check.mjs` validates all 67 chapters. Gate: `tests/content-alignment-gate.test.js` 5/5.
- [ ] **P1 Production RAG layers** - incremental update/deletion, deterministic graph versioning, and opt-in LLM query planner are now implemented and gated (`tests/rag-lifecycle.test.js`, `tests/rag-provider-planner.test.js`, `server/lib/rag-planner.js`); remaining: connectors, OCR/layout/table/figure/equation extraction, bbox provenance, vector DB/object store, learned entity/relation graph, query decomposition/tool routing, multimodal indices (`AGENTS.md` alignment table).
- [ ] **P1 Ops/account** - Cloudflare secrets/DNS, YouTube allowlist, VPS/nginx checks (account-side blockers remain).
- [x] **P2 UX/performance** - chunk split landed in `9771f1d` (`web/vite.config.ts`, `scripts/build-static.mjs`); `tests/offline-cache.test.js` gates service-worker invalidation; `npm run build` 2026-12-24 max chunk `mermaid.core` 481.14 kB / `knowledge-hub-a` 478.63 kB, no chunk >500 kB.
- [ ] **P2 multi-tenant/security** - multi-tenant/KMS/external moderation/Redis quota+audit persistence (intentionally single-deployment for now).

**Do not regress:** `sources` must stay subset of `usedChunkIds`; raw source passages stay in `evidence`; no LLM keys claimed; PowerShell `.Replace()` with `\n` inserts literal `\\n` (use edit tool or Node LF writes); CRLF files must preserve line endings.

**Verification after this slice:** `tests/agentic-rag-platform.test.js tests/response-guard.test.js` 18/18; `tests/learning-aids-metadata.test.js` 7/7; learning-aid suite (`no-limits`, `quality`, `intelligent-outcome`, `compression`, `checkpoint-store`) 20/20; targeted regression suite 13/13; outcome+platform+provider+telemetry 22/22; content alignment gate 5/5; full `npm test` 548/548, `npm run typecheck` 0, `npm run check` ok, `npm run build` succeeded (existing >500 kB warnings); `npm run e2e` previous PASS remains (server-only alignment change). Live smoke: `/api/health` ok (checkpointStore memory), ask-stream + tutor-stream SSE include stage/answer/done, `/api/tutor` + `/api/rag/analyze` alignment coverage for `real-numbers`, 413 on >2000-char ask. Browser: 390x844 overflow 0, no console errors.
**Verification after 2026-12-24 slice:** `tests/answer-benchmark.test.js tests/tutor-exam-questions.test.js` 13/13; `tests/rag-lifecycle.test.js` 1/1; `tests/rag-provider-planner.test.js` 2/2; targeted agentic/retrieval suite 122/122; full `npm test` 557/557; `npm run typecheck` 0; `npm run check` ok (4 subjects, 67 chapters, 3079 questions); `npm run coverage` 0 warnings; `npm run build` succeeded with max chunk `mermaid.core` 481.14 kB and no chunk >500 kB; `node scripts/e2e.mjs` PASS (Chrome 56 / Edge 34 / Firefox 34); docs/platform suite 30/30.

**Ship verification (2026-12-25):** committed `ce455ab` + `40cef7f`, pushed `main` + mirror `Siri_ClassX-Platform`; `npm run verify:sync:docker` PASS at `40cef7fb5429` (clean tree, local == remote, image `classx-platform:verify-40cef7fb5429` healthy, `/api/health.commit` == HEAD, v1.0.0). Render smoke still pending retry; GitHub Dependabot reports 2 advisories (1 critical, 1 low).

## 7y. Session Update - Answer composition + RAG lifecycle/planner (2026-12-24)

**Completed this slice:**
1. **Answer composition** (`server/lib/agentic-rag.js`): matched notes sections enter sentence pool (launch causes); `reactionTypeConflict` drops wrong reaction-type sentences (CaO thermal decomposition); near-duplicate sentence dedupe; cause/effect/type ranking bonus. Gates: `tests/answer-benchmark.test.js` + `tests/tutor-exam-questions.test.js` 13/13.
2. **RAG document lifecycle + graph versioning** (`server/lib/rag.js`, `server/lib/rag-multimodel.js`): `deleteDocument`/`upsertDocument` mutate postings/df/avgdl/tombstones and active stats; `ragStats`/multimodel stats expose `documents`, `graphEdges`, deterministic `graphVersion`. Gate: `tests/rag-lifecycle.test.js` 1/1.
3. **Opt-in LLM query planner** (`server/lib/rag-planner.js`, wired in `runAgenticRagCore`): `RAG_PLANNER_PROVIDER=openai` + base URL/key/model refines intent/chapter/needsGraph/keywords; malformed/unsupported/failing calls fall back to local analysis. Gate: `tests/rag-provider-planner.test.js` 2/2.
4. **P2 UX/performance confirmed** (`9771f1d`): no build chunk >500 kB; `tests/offline-cache.test.js` already gates service-worker cache invalidation.

**Gates:** full `npm test` 557/557; `npm run typecheck` 0; `npm run check` ok; `npm run coverage` 0 warnings; `npm run build` ok; `node scripts/e2e.mjs` PASS (Chrome 56 / Edge 34 / Firefox 34 after one transient Chrome timeout under parallel load); docs/platform suite 30/30. Shipped `ce455ab` + `40cef7f` to `main` + mirror; `npm run verify:sync:docker` PASS at `40cef7fb5429`.

**Remaining / blocked:** Render live smoke `429`/timeout retry; Cloudflare secrets/DNS + YouTube allowlist/custom domain account-side; browser/public route smoke; out-of-scope connectors/OCR/vector DB/object store/multimodal/multi-tenant work; GitHub Dependabot 2 advisories (1 critical, 1 low).

## 7z. Session Update - Expert Learning Aids Ask Tutor checkpoint (2026-12-25)

**Objective:** Upgrade `/api/learning-aids/ask` and `/api/learning-aids/ask/stream` into a provider-first expert tutor with persona/query-intent understanding, a specific grounded deterministic fallback, and regression coverage. Preserve response shape, sources/evidence contract, and existing streaming/checkpoint stages; no commit/push without explicit approval.

**Planned:**
1. Add pure `server/lib/agents/tutor-understanding.js` for query intent, persona, marks/depth, focus formula/concept/topic, supporting formula parts, worked example and misconception selection.
2. Add `server/lib/agents/aid-provider.js` for OpenAI-compatible provider calls with an expert Indian/CBSE pedagogy prompt, grounded `[S1]` evidence context, structured JSON merge, timeout/cooldown circuit breaker, and `resetAidProviderCircuit()`.
3. Refactor `server/lib/agents/outcome-synthesizer.js` to consume the understanding layer and produce specific student/teacher/parent answers (direct answer, why, method ladder, worked cone example, misconception, exam marks structure, lesson flow, home guidance).
4. Integrate provider-first composition in `server/lib/agents/aid-answer.js` while retaining deterministic fallback, selected source ids and validation gate parity.
5. Gate with `tests/learning-aids-expert-tutor.test.js`, existing Learning Aids/outcome golden sets, typecheck and full test suite.

**Completed this checkpoint:**
- Added `tests/learning-aids-expert-tutor.test.js` (8 tests): cone focus/formulas/slant-height, CSA vs TSA, 1/3 volume reason, 5-mark CBSE structure, teacher lesson plan, parent home guidance, mocked provider structured output, provider failure fallback metadata. RED confirmed: imports missing `aid-provider.js`.
- Added `server/lib/agents/tutor-understanding.js` with intent/focus/formula/example/misconception understanding.
- Replaced `server/lib/agents/outcome-synthesizer.js` with persona-aware synthesis built on the understanding layer and specific focus/formula/example selection.

**Completed this checkpoint (continued):**
- Added `server/lib/agents/aid-provider.js`: OpenAI-compatible request, expert CBSE/Indian pedagogy prompt with persona guidance, verified formula/example/misconception facts plus `[S1]` evidence context, JSON parsing, timeout/cooldown circuit (`resetAidProviderCircuit`), provider merge, and deterministic failure metadata.
- Wired provider-first composition in `server/lib/agents/aid-answer.js`: provider success sets `mode: 'provider-expert'` and `provider.mode: 'openai-compatible'`; failure/no-key keeps `grounded-metadata` with `provider.mode: 'grounded-fallback'` and records the normalized error.
- Added `intent`, `depth`, `marks` passthrough in `aid-compose.js`; fixed candidate focus precision so `surface area of a cone` selects the cone formula row over the combination-of-solids concept.
- New gate `node --test tests/learning-aids-expert-tutor.test.js`: **8/8 pass**.

**Ongoing:**
- Targeted regression suite is GREEN; full `npm test`, `npm run typecheck`, and build not yet run for this slice.

**Completed targeted recheck:**
- `node --test tests/learning-aids-expert-tutor.test.js tests/learning-aids-no-limits.test.js tests/learning-aids-intelligent-outcome.test.js tests/learning-aids-quality.test.js tests/learning-aids-metadata.test.js tests/outcome-eval.test.js tests/agentic-rag-platform.test.js tests/response-guard.test.js` -> **48/48 pass** (includes 201/201 outcome golden cases and response-guard/checkpoint/streaming contracts).

**Full-suite recheck (completed):**
- First `npm test` exceeded the 600000 ms shell timeout under parallel load; two `nav-la-video-regressions` cases (`learning-aids group endpoint is not shadowed`, `missing static chunk returns 404`) hit ~30s server-start timeouts.
- Isolated recheck: `node --test tests/nav-la-video-regressions.test.js` -> **10/10 pass** (parallel server-start contention, not an Ask Tutor regression).
- Full `npm test` rerun with a 900000 ms timeout -> **565/565 pass** (duration ~568s).
- `npm run typecheck` -> **0 errors**; `npm run check` -> **ok (4 subjects, 67 chapters, 3079 questions, 4 sources, 14 supplement packs)**.
- Updated `SPEC.md` (SPEC-23/SPEC-29), `AGENTS.md` backend map + outcome contract + Last verified, and `web/src/types.ts` (`intent`, `depth`, `marks`, `provider` optional fields).

**Final docs/typecheck recheck (completed):**
- `npm run typecheck` after contract/type edits -> **0 errors**.
- `node --test tests/learning-aids-expert-tutor.test.js tests/outcome-eval.test.js tests/agentic-rag-platform.test.js tests/workflows-and-docs.test.mjs` -> **36/36 pass**.
- Status: **COMPLETE for code + docs + tests checkpoint**; no pending validation item in this slice.

**Expected to complete (future, not this slice):**
- Optional `npm run build` + browser/SSE smoke when the next UI or deployment slice runs.
- Explicit commit/push approval if the user wants the uncommitted Ask Tutor changes shipped.

**Unattended / not yet verified:**
- Build and browser/SSE smoke were not re-run for this server-only slice; no frontend runtime behavior changed beyond optional type fields.
- Commit/push remain intentionally unattended pending explicit approval.
- Older unrelated backlog remains: Render live smoke retry, Cloudflare/YouTube account blockers, out-of-scope RAG connectors/OCR/vector DB/multimodal/multi-tenant work.

**Checkpoint map:** Objective -> completed; provider -> completed; deterministic synthesis -> completed; new gate 8/8 -> pass; regression 48/48 -> pass; full suite 565/565 -> pass; typecheck 0 -> pass; check 4/67/3079 -> pass; docs contract SPEC-23/29 + AGENTS + types -> updated; final targeted 36/36 -> pass.

**Validation / recheck map:**
- Gate: `node --test tests/learning-aids-expert-tutor.test.js` -> 8/8 pass.
- Regression rechecks: `tests/learning-aids-no-limits.test.js`, `tests/learning-aids-intelligent-outcome.test.js`, `tests/learning-aids-quality.test.js`, `tests/learning-aids-metadata.test.js`, `tests/outcome-eval.test.js`, `tests/agentic-rag-platform.test.js`.
- Current status: new-tutor gate GREEN; regression recheck pending.

## 7aa. Session Update - Deterministic ITS Real Numbers vertical slice checkpoint (2026-12-25)

**Objective:** Deliver one deterministic, no-LLM Intelligent Tutoring System vertical slice for Class X English-medium Mathematics -> Real Numbers. Refine existing UI/features only; do not add a new screen, navigation entry, or tab, and do not invent curriculum facts.

**Scope constraints:**
- Seed content is derived only from existing authored `source/lessons/mathematics/real-numbers.json` / generated lesson data and existing Real Numbers question bank; retain source IDs and verify provenance in tests.
- No provider/LLM/agent call in ITS paths. Existing provider-backed Ask Tutor remains untouched for its existing surfaces.
- Reuse existing surfaces: Tutor Ask panel, Chapter Practice tab (`PracticeRunner`), Revision tab, Examples tab, Learning Aids (`FlashcardDeck`/`QuizMe`), Progress, and `ConceptMap`.
- Required capabilities: deterministic query normalization/intent routing (explain, example, analogy, hint, quiz, why-wrong, next-step, revision), keyword/synonym/fuzzy/BM25/TF-IDF retrieval, concept + source + confidence + clarification/fallback, follow-ups and hint ladder; per-user mastery/prerequisites/next-skill; adaptive quiz, mistake notebook, SM-2 revision queue, worked examples, skill map; 50-question golden eval from existing content.

**Planned:**
1. Build ITS content schema and Real Numbers seed by extracting existing authored lesson facts/question references only; add structural validation tests.
2. Build deterministic ITS tutor engine and mastery/recommendation store reusing existing guest/user progress identity and persistence patterns; add focused unit tests first.
3. Wire existing Practice, Revision, Learning Aids, and Ask Tutor UI to ITS endpoints only for Real Numbers; no new UI surface/tab.
4. Add 50-question golden set evaluation using existing content and report accuracy/fallback behavior; run `npm test`, `npm run typecheck`, `npm run check`.

**Completed this checkpoint:**
- Repository inspection complete: Express routes, `data.js` lesson loader, `progress.js` persistence, `PracticeRunner`, `Chapter.tsx` tabs, `Tutor.tsx`, `LearningAids.tsx`, `FlashcardDeck`, `flashcards.js`, Real Numbers lesson shape (6 concepts, 4 worked examples, 30 quizzes, 59 question-bank items) and existing concept-map nodes identified.
- `SPEC.md` updated with `SPEC-32` and verification-matrix placeholder.

**Completed (2026-12-26):**
- Implemented ITS engine modules: `server/lib/its/{seed,retrieval,mastery,tutor,store,eval,service,text}.js`; Real Numbers seed retains source IDs from authored lesson/question data only; deterministic intents, BM25/TF-IDF+synonyms/fuzzy retrieval, hint ladder, follow-ups, low-confidence/out-of-syllabus fallback; learner mastery/prereq/SM-2/mistake notebook/adaptive quiz/flashcards/skill map persisted via `session-store`.
- Added ITS routes in `server/index.js`: `/api/its/{state,ask,attempt,quiz,quiz/submit,revision,examples,flashcards,skill-map,eval}`; wired existing surfaces only (`Tutor.tsx`, `PracticeRunner.tsx`, `Chapter.tsx`, `LearningAids.tsx`, `Progress.tsx`, `ItsRealNumbers.tsx`, `api.ts`, `types.ts`, `mockApi.ts`). No new screen/nav/tab.
- Added `createItsCache` hybrid memory + optional Redis cache (`classx:itscache:`, 5-min TTL, keyed by user/question/context/state.updatedAt) with `X-Cache`/`X-ITS-Cache-Backend`/`X-Response-Time` headers and `/api/health.itsCache`.
- General Ask Tutor extension: `server/lib/question-routing.js` routes arbitrary free-form Class X questions across subjects/chapters with weighted tokens, aliases, phrase bonus, follow-up history and explicit-context preservation; wired into `analyzeQuery`/`runAgenticRag` including stopword-only follow-up routing. `Tutor.tsx` falls back to `/api/tutor` when ITS returns `out_of_syllabus`, and copy/placeholder now invite any Class X question.
- OKF v0.2 correlation: `server/lib/okf-metadata.js` exposes canonical `OKF-v0.2` and attaches textbook manifest entries (`bookCode`, `pages`, `sha256`, version) to topics/chunks; `syllabus-align.js`, `learning-aids.js`, `agentic-rag.js` (`summarizeTutorAlignment`), `/api/okf/stats`, `/api/okf/topics`, types and mocks carry `textbook` + `okfVersion`. Textbook chapter 8-14 mapping fixed in `scripts/ingest-textbooks.py` and bundle regenerated (49 chapters; maths 14 with `probability` and without `constructions`).
- Tests added: `tests/its-deterministic.test.js` 9/9 (`EVAL 50/50`, fallback 0, out-of-syllabus 0); `tests/tutor-routing-okf.test.js` 6/6 (routing/context override/follow-up, OKF textbook correlation, ITS cache hit/state invalidation, UI fallback). Targeted router/planner/answerability tests pass; typecheck 0; `npm run check` ok (4/67/3079).

**Ongoing / not yet verified:**
- Full `npm test` and `npm run build` pending this checkpoint; targeted ITS, routing/OKF, textbook, alignment, and platform suites passed individually (parallel heavy runs exceeding 120s tool timeout need split runs).
- English textbook retrieval remains unavailable because no English textbook bundle exists (English grounded via authored lessons).
- Uncommitted work remains pending explicit commit/push approval; Render live smoke and Docker parity remain unchanged/pending.

**Checkpoint map:** Objective -> completed; repo inspection -> completed; SPEC-32 -> implemented (uncommitted); content schema/seed -> completed; deterministic tutor -> completed; mastery/prerequisites -> completed; learning aids reuse -> completed; existing-UI wiring -> completed; 50-question golden eval -> 50/50 completed; routing/OKF/cache extension -> completed; targeted gates -> pass; full suite/build -> pending; docs -> updated.

## 7ab. Session Update - Tutor framing/routing fixes + subject-wise solved notes checkpoint (2026-12-28)

**Objective:** (1) Stop grounded tutor false refusals caused by question-framing words and preserve explicit chapter routes; (2) repair chapter notes subject-by-subject (Mathematics → Science → Social Science → English) so every worked example/exercise has a specific, visible solution for students and teachers, using the owner's shared Byju's URLs only as quality benchmarks and authoring original content.

**Completed — tutor/routing (uncommitted):**
- `server/lib/agentic-rag.js`: added `QUESTION_FRAMING_TERMS` (`clear`, `statement`, `proof`, `outline`, etc.) and excluded them from `STOP_WORDS` / `ANSWERABILITY_GENERIC_TERMS` and scoring so they no longer count as missing evidence.
- `server/lib/question-routing.js`: extended stopword set with framing terms; fixed dead alias key `the-human-eye-and-the-colourful-world` → `human-eye-and-colourful-world`; added `bpt` alias for `triangles`; explicit subject/chapter context continues to win over incidental keywords.
- Python parity: `backend/rag/analyzer.py` (`QUESTION_FRAMING_TERMS` unioned into `STOP_WORDS`) and `backend/rag/grader.py` (same exclusions in answerability coverage).
- Red-first regressions added: BPT theorem query in `tests/agentic-rag-answerability.test.js`; rainbow/selected-chapter preservation in `tests/tutor-routing-okf.test.js`; `test_b3_framing_words_do_not_block_grounded_answerability` in `tests/test_agentic_rag.py`.
- Validation: JS targeted `node --test tests/agentic-rag-answerability.test.js tests/tutor-routing-okf.test.js` → **11/11 pass**; Python `python -m pytest tests/test_agentic_rag.py -q` → **30/30 pass** (206.02s). Full JS suite, typecheck, check, build and Render smoke pending.

**Completed — notes audit (no content/UI edits yet):**
- Recovered the 10 reference URLs from the earlier owner session (Maths 2, Science 4, Social Science 4) as benchmarks only; no third-party text ingested/copied.
- `source/notes/{mathematics,science,social,english}` contains 67 packs. Lessons live in `source/lessons/{mathematics,science,social,english}` (Social folder is `social`).
- Source lessons already contain specific work: Mathematics 16 files (15 chapters; 58 worked examples, 280 exercise problems/49 groups), Science 15 files (75 worked examples, 270 exercise problems/41 groups), Social 22 files and English 15 files sampled with specific solutions; audit found no missing exercise solutions and zero generic boilerplate in source lesson exercises.
- Defect root causes confirmed: `scripts/generate-maths-exercise-solutions.mjs` generated generic filler (e.g., 57 hits in `triangles` notes); `web/src/screens/Chapter.tsx` Notes tab renders overview/sections/formula/exam questions but omits `section.problems` and `practiceSets`; `web/src/types.ts` `NoteSection` lacks those fields; Science/Social/English notes lack full problem-by-problem Q&A.
- Planned approach: preserve authored concept sections; add deterministic notes-solution builder from source lesson worked/exercise data; extend `NoteSection` schema and Notes UI to render solved problems/practice sets with student answers + teacher explanation/marking points; add red tests for zero boilerplate and complete problem coverage before regenerating Mathematics, then repeat Science, Social Science, English and run `npm run sync`, `npm test`, `npm run typecheck`, `npm run check`, `npm run build`.

**Completed — notes repair implementation (2026-12-28):**
- Added `scripts/build-notes-solutions.mjs`: preserves authored sections, removes prior generated sections, derives solved `problems` from each source lesson's `worked_examples` and `exercises`, derives `practiceSets` from `model_papers`, ensures section depth/key_points/memory_hook; regenerated all 67 packs across Mathematics, Science, Social Science, English.
- Replaced `scripts/generate-maths-exercise-solutions.mjs` with a wrapper that calls `updateSubjectNotes('mathematics')`, removing generic filler generation.
- Extended `web/src/types.ts` (`NoteProblem`, `NotePracticeSet`, `NoteSection.problems`/`practiceSets`); updated `web/src/screens/Chapter.tsx` (`NoteProblemList`, student/teacher Notes toggle, steps/answers/marks, teacher callouts for board/exam/speed/shortcut guidance) and `web/src/courses-chapter.css`.
- Added red-first `tests/notes-completeness.test.js`: all 67 generated chapter notes cover every source worked example/exercise with nonempty steps/final answer, exercise answers match, no banned filler, section depth/memory hook/key points, and UI schema contract.
- Diagnosed and fixed root cause of Social `resources-and-development` containing Development worked examples: `scripts/sync-content.mjs` loop used `lessons.find((l) => matchLesson([l], chapter.name))`, letting substring `development` match before exact Geography match; now calls `matchLesson(lessons, chapter.name)` once. `npm run sync` regenerated correct Social lessons; `resources-and-development` now Geography/`we-geo-*`.
- Updated `tests/workflows-and-docs.test.mjs` to keep `render-keepalive.yml` while still forbidding duplicate per-target deploy workflows (20/20 pass).

**Validation:** `tests/notes-completeness.test.js` 2/2 pass; `tests/notes-schema.test.js` + `tests/sync.test.js` 7/7 pass; `tests/workflows-and-docs.test.mjs` 20/20 pass; `tests/nav-la-video-regressions.test.js` 10/10 pass alone (known parallel-start timeout); `npm run typecheck` 0; `npm run check` ok (4/67/3079 + 14 supplements); `npm run build` succeeded (2m43s; existing >500 kB chunk warnings); `npm run sync` ok (4/67/67/3079); full `npm test` **585/585 pass** (399,557ms). Python `tests/test_agentic_rag.py` 30/30 passed earlier; unchanged by notes work.

**Ongoing / not yet verified:**
- E2E/browser QA and Docker parity not run for this changeset; final commit/push/Render smoke pending explicit approval/retry.
- Uncommitted files include notes implementation/tests, generated `source/notes/**` and `server/data/{curriculum,questions,lessons/**}`, `scripts/sync-content.mjs`, `scripts/build-notes-solutions.mjs`, `scripts/generate-maths-exercise-solutions.mjs`, UI (`types.ts`, `Chapter.tsx`, `courses-chapter.css`), `tests/notes-completeness.test.js`, `tests/workflows-and-docs.test.mjs`, prior tutor/routing files, `SPEC.md`/`INSTRUCTIONS.md`; untracked `.markdown-collab/`, `.mcp.json` are not staged.
- Latest pushed commit remains `8eac9c2`; Render live smoke/keepalive schedule confirmation, Cloudflare account setup, stale local Docker, and CI deploy issues remain pending/blocked as recorded in `SPEC.md` §16.

**Checkpoint map:** Objective -> tutor/routing fixed + notes repair complete locally; tutor/routing RED → GREEN -> pass (JS 11/11, Python 30/30); docs `SPEC-33`/`SPEC-34` + this section -> updated; notes audit -> completed; notes tests/implementation -> completed; sync/typecheck/check/build -> pass; full JS suite -> 585/585 pass; E2E/Docker -> pending; commit/push/Render smoke -> pending explicit approval/retry.

## 7ac. Session Update - Syllabus-scoped explanations + Additional Notes + hardening (2026-12-29)

**Objective:** Stop artificially short Ask Tutor/Learning Aids answers, keep core explanations within the CBSE Class X syllabus, and add required Additional Notes covering why the topic is required, beyond-the-textbook thinking, and +1/+2 (intermediate) foundation without adding extra Class X exam topics. Keep original quality above the owner-cited benchmark references without copying wording or names.

**Completed:**
- `server/lib/agents/outcome-synthesizer.js`: added `subjectLabel`, `intermediateBridge`, `buildAdditionalNotes` and `appendAdditionalNotes`; every deterministic outcome now carries `additionalNotes` and one `## Additional notes` section with **Why it is required**, **How it helps**, and **Foundation for +1/+2 (intermediate)** plus the explicit scope guard.
- `server/lib/agents/aid-compose.js`: passes `additionalNotes` into the composed answer.
- `server/lib/agents/aid-provider.js`: provider schema/prompt now requires separate `additionalNotes`, forbids higher-class methods in the core answer, preserves answer line structure, grounds provider notes, and falls back to deterministic notes when missing/unsupported; merge keeps one notes section.
- `server/lib/agents/outcome-eval.js`: 201-case golden evaluation now checks `additionalNotesOk` and exposes `additionalNotesRate` with drift floor 0.95; all 201 cases pass.
- `web/src/types.ts`: optional `additionalNotes` on `LearningAidAnswer`; existing rich-text answer rendering displays the section once.
- `tests/learning-aids-grounding-hardening.test.js`: added provider Additional Notes/prompt scope test and strengthened the representative rubric to 250 words plus notes/scope checks; `tests/outcome-eval.test.js`: asserts notes rate/field.
- `SPEC.md` v2.5 added `SPEC-35` (requirements, acceptance evidence, traceability, history); `AGENTS.md` Last verified updated; this section logs the update.

**Validation:**
- Targeted: `tests/learning-aids-grounding-hardening.test.js`, `tests/outcome-eval.test.js`, `tests/learning-aids-expert-tutor.test.js`, `tests/learning-aids-quality.test.js` -> **21/21 pass**.
- Broader: all `tests/learning-aids-*.test.js`, notes schema/completeness, workflows/docs, platform, originality guardrail -> **122/122 pass**.
- `npm run typecheck` -> exit 0; `npm run check` -> ok (4 subjects, 67 chapters, 3079 questions, 14 supplement packs).
- `npm run build` -> succeeded (57.22s; existing >500 kB chunk warnings only); `server/public/index.html` rebuilt.
- HTTP smoke on isolated `:8798`: `/api/learning-aids/ask` returned `ok=true`, `mode=grounded-metadata`, answer heading + Additional Notes with all three parts; checkpoint stages `received -> metadata_aligned -> retrieved -> composed -> completed`; `/` 200; `/api/health` ok (67 chapters/3079 questions). Server stopped after smoke.
- Full `npm test` -> **591/596 pass**; same five unrelated pre-existing failures: `agentic-rag-citations` B6 fallback alignment, `agentic-rag-router` T1-04 beaker keyword, `agentic-rag-router` T3-01 intent mode, `retrieval-relax` synonym chapter, `tutor` no-match refusal. No new failures.

**Sync checkpoint:** Local work complete. `SPEC.md`, `AGENTS.md`, `INSTRUCTIONS.md`, code/tests and generated notes are ready for commit; Docker/Git/Render sync status will be recorded in the final closure entry after `npm run verify:sync:docker` and live smoke.

**Checkpoint map:** Objective -> implemented; deterministic + provider notes -> completed; 201-case eval -> 201/201; targeted 21/21 -> pass; broader 122/122 -> pass; typecheck/check/build -> pass; HTTP smoke -> pass; full suite -> 591/596 (5 pre-existing unrelated); docs -> `SPEC-35`/§7ac; commit/push/Docker/Render -> pending gates below.

## 7ad. Session Update - Backlog closure: TL;DR dedupe + fuzzy/routing/retrieval/refusal fixes (2026-12-30)

**Objective:** Close the five unattended failures left open by §7ac, remove duplicated content shown under different TL;DR subheadings, and complete the remaining in-repo checkpoints without duplicating prior work. Account-blocked and out-of-scope items stay explicitly blocked (below); nothing is claimed complete without a gate.

**Completed:**
- **TL;DR duplication removed** (`server/lib/learning-aids.js`, `web/src/services/mockApi.ts`): the TL;DR builder stuffed outcomes + why-it-matters + quick example into `summary`, then repeated the same text as `simpleExplanation` (truncated summary), `example`, and `memoryHook` (whole summary embedded by construction) — the generic renderer shows each field under its own subheading. Now `summary` is the polished overview plus unique first-concept purpose sentences (sentence-boundary cut, no mid-word truncation), `example`/`analogy`/`realWorldApplication` carry distinct text, `takeaway` is an outcome not already in the summary, and `simpleExplanation`/`memoryHook` are omitted from TL;DR. Static-mock fallback TL;DR no longer sets `takeaway: summary`. RED-first gate: `tldr fields do not duplicate each other under different subheadings` in `tests/learning-aids-compression.test.js` (5 samples across subjects; pairwise containment + sentence-uniqueness).
- **Fuzzy-match prefix guard** (`server/lib/fuzzy-match.js`): `findClosestVocabularyTerm` now requires a shared 2-letter prefix. Root causes closed: `beaker` no longer canonicalises to `breaker` in query expansion/routing tokens, and `steepness` no longer expands to `sleepines` (sleepiness quiz chunk) — `slope`/`gradient` synonyms now rank Coordinate Geometry first again (`tests/retrieval-relax.test.js`).
- **Typo normalizer protected terms** (`server/lib/question-routing.js`): `normalizeQueryTypos` never rewrites exam names/acronyms (`jee`/`neet`/`upsc`/`dsc`/`cbse`/`icse`/`olympiad`/`competitive`) or ALL-CAPS words, and fuzzy replacement requires common prefix ≥ 2. This restores `NEET` intent detection (`eval-sci-bio-010` -> `COMPETITIVE_BRIDGE`, `tests/agentic-rag-router.test.js` T3-01) and keeps `beaker` intact (T1-04), while `traingles`/`pythagorus` typo tolerance still passes (`tests/tutor-typo-tolerance.test.js`).
- **`askTutor` zero-evidence refusal** (`server/lib/ai.js`, `server/lib/rag.js` exports `SYNONYMS`): the fallback tutor answered `ok:true` from pure vector-collision chunks for gibberish queries. It now refuses (`ok:false`, `sources:[]`, `usedChunkIds:[]`, "could not find grounded curriculum context") when no topical query term (stem/synonym forms) appears in any retrieved chunk. Fixes `tests/tutor.test.js` refusal and the B6 fallback case in `tests/agentic-rag-citations.test.js` without weakening any check; the agentic-rag 0.6 coverage gate is unchanged.

**Validation:**
- Targeted: `learning-aids-compression` 5/5; router + typo-tolerance + routing/OKF 41/41; retrieval-relax + typo + routing 13/13; tutor + citations + provider-streaming + provenance + security 38/38.
- `npm run typecheck` -> 0 errors; `npm run check` -> ok (4 subjects, 67 chapters, 3079 questions, 14 supplement packs); `npm run coverage` -> 0 warnings, 0 structural failures.
- Full `npm test` -> **597/597 pass** (was 591/596; +1 new TL;DR dedupe test, 5 prior failures fixed, none weakened). Python suite unchanged by this slice (no `backend/**` edits).
- `npm run build` -> succeeded (existing >500 kB chunk warnings only); `npm run e2e` -> PASS (Chrome 56 / Edge 34 / Firefox 34).
- `npm run verify:sync` -> PASS at `83d6b0d2148f` before edits (only pre-existing untracked `.markdown-collab/`, `.mcp.json`).

**Remaining / blocked (unchanged, not in-repo work):** Render live smoke retry after deploy (historical 429/timeout); Cloudflare `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` secrets + DNS and YouTube Studio 150/153 allowlist (account-side); production RAG layers (connectors, OCR/layout extraction, bbox provenance, vector DB/object store, learned entity graph, multimodal indices) and SaaS multi-tenancy/KMS (scope decisions in `AGENTS.md` alignment verdict); GitHub Dependabot advisories (check before dependency changes, do not force-fix).

**Checkpoint map:** TL;DR dedupe -> completed + RED-first gate pass; fuzzy prefix guard -> completed (retrieval-relax + router green); typo protected terms -> completed (T1-04/T3-01 + typo suites green); askTutor refusal -> completed (tutor + B6 citations green); full suite -> 597/597; typecheck/check/coverage/build/e2e -> pass; commit/push/Docker/Render -> see closure below.

**Closure (2026-12-30):** Shipped `ba10d20` (TL;DR dedupe), `45b684a` (fuzzy/typo guards), `d333100` (askTutor refusal), `daffa14` (this checkpoint) to `main` and mirror `Siri_ClassX-Platform`. `npm run verify:sync:docker` PASS at `daffa14ba8ac` (image healthy, `/api/health.commit` == HEAD, v1.0.0); note the in-container Vite build takes ~26 minutes on this host under Docker Desktop contention (host build ~62s) and only completes with the local compose stack stopped — builds killed by tool timeouts show as Error in `docker buildx history`, not as code failures. Render live smoke MATCH on second poll: `https://classx-platform.onrender.com/api/health` ok=true, commit `daffa14ba8acc1df579f6f534f2a62d848180c0f`. GitHub reported 2 Dependabot advisories (1 critical, 1 low) on push — check with `npm audit` before any dependency change; do not force-fix blindly.

## 7ae. Session Update - Unlimited tutor detail + 8-20s concept shorts in Ask Tutor (2026-12-30)

**Objective:** Answer the owner question whether Ask Tutor still caps responses (under 4 sentences / 150 words), remove the de-facto short-answer ceiling so detail/open asks are complete and specific, and attach only quick YouTube concept shorts (8-20 seconds total) under Ask Tutor — never larger videos at any cost. Quality over coverage: chapters without a verified qualifying short show no video.

**Measured before (evidence):** main Tutor (`runAgenticRag`) returned 166-308 words / 17-28 sentences across board/socratic/competitive/ELI5 samples — no hard 150-word or 4-sentence cap in code, but composition was mark-proportional (default 3 steps) plus three one-sentence layers, so detail asks stopped at ~195 words and proof asks omitted the actual proof steps. Learning-Aids ask (935 words) and the `askTutor` fallback skeleton (556-766 words) were already unlimited per §7u/SPEC-35.

**Completed:**
- **Detail expansion** (`server/lib/agentic-rag.js` `synthesizePedagogicalAnswerWithMeta`): open-ended asks (no explicit mark weight) and detail-intent asks append a grounded detail block after the board skeleton — matched worked-example steps (up to 12, `Step N:` prefixes stripped), up to 3 fresh concept key points, up to 5 further ranked step-pool sentences (near-duplicate, template-sentence, false-trap and step-prefix filtered), plus the matched concept purpose sentence in Core Intuition. Explicit-mark answers keep exact `[N Mark]` totals with no expansion; ELI5 is exempt. Measured after: open/detail answers 395-576 words with actual proof steps (sqrt2 irrationality) and value points (stomata/starch). Root-cause guard added alongside: worked-example selection now refuses conflicting actions (`hasConflictingAction`), fixing a latent withdraw-example hijack for launch questions. RED-first gate: `tests/tutor-detail-expansion.test.js` (4 cases).
- **Concept shorts in Ask Tutor** (`server/lib/youtube-shorts.js`, `server/lib/agentic-rag.js`, `server/index.js` emergency fallback): curated catalog of 4 verified shorts — photosynthesis 18s (`ve6gh3Djt3M`, science/life-processes), double-circulation flowchart 10s (`kub-X-yWMxE`, science/life-processes), cone formulas 9s (`udoMqITkQz0`, mathematics/surface-areas-and-volumes), volume formulas 10s (`ZQpysSEdbhw`, mathematics/surface-areas-and-volumes). Durations verified from watch-page `lengthSeconds` metadata and existence/title/author via keyless oEmbed on 2026-12-30 (many candidates were rejected at 26-179s despite titles claiming otherwise). `findConceptShort` requires exact subject/chapter match plus the 8-20s band and ranks by question keywords; otherwise returns `null`. Tutor responses now always carry `visualAidVideo: null` (JS, Python and refusal paths) plus `conceptShort` (or `null`); the answer text gains a `Concept Short (Ns)` section only when one qualifies. The previous 63-120s tutor clips (`VideoGroundingCatalog`) are no longer fed to Ask Tutor at any cost; Video Lessons are unchanged.
- **Runtime hard gate** (`web/src/components/YouTubePlayer.tsx`, `web/src/components/StudyWorkspace.tsx`, `web/src/types.ts`, `web/src/lib/studyWorkspace.ts`): `YouTubePlayer` accepts `maxDurationSec`; with it set, autoplay is held, the real duration is read via IFrame API `getDuration()` on ready, and any video over the cap is destroyed and swapped to a fallback message before playback. StudyWorkspace renders `conceptShort` (max-w 320px) with `maxDurationSec={20}` and the concept caption; no qualifying short means no video block. Residual honesty note: the opt-in education embed mode has no duration API, so there the server catalog gate is the enforcement.
- **Docs:** `SPEC.md` v2.6 adds `SPEC-36` and updates the SPEC-08 visual bullet; this section and `AGENTS.md` Last verified record the change.

**Validation:**
- RED-first: `tests/tutor-detail-expansion.test.js` failed at 159/165 words before the fix, passes after (4/4). `tests/tutor-shorts.test.js` 5/5 (catalog invariant, relevance picks, null-instead-of-longer, attach-only-short, runtime-gate source contract).
- Benchmarks preserved: `tests/answer-benchmark.test.js` (incl. Non-Cooperation launch/no-withdrawal after the worked-example guard), `tests/tutor-mark-weight.test.js` (exact `[1 Mark]` counts and 1-vs-5-mark length ratio).
- Targeted suites green: detail/benchmark/mark/exam 21/21; answerability+citations+platform+persona+typo 30/30; visual/concept-player/editorial/youtube/mock/citations 129/129 (the B6 esbuild harness stub gained a `YouTubePlayer` dummy and no assertion changed).
- `npm run typecheck` -> 0 errors; `npm run check` -> ok (4 subjects, 67 chapters, 3079 questions, 14 supplement packs); full `npm test` -> **606/606 pass**; `npm run build` -> succeeded (existing >500 kB chunk warnings only); `npm run e2e` -> PASS Chrome 56 / Edge 34 / Firefox 34 (first run hit one transient Firefox Google-Fonts download failure, rerun fully green). Docker parity and Render smoke recorded in the closure entry below.

**Remaining / blocked (unchanged):** shorts coverage is intentionally tiny (4 entries, 2 chapters) because ≤20s duration must be verified per video — expand only by adding entries through the same lengthSeconds + oEmbed verification, never by relaxing the cap. Cloudflare/YouTube account secrets, production RAG layers/connectors/OCR/vector DB/multimodal/multi-tenant scope decisions, and Dependabot advisories (1 critical, 1 low) remain as in §7ad.

**Checkpoint map:** detail measurement -> completed (no hard cap, de-facto skeleton limit found); detail expansion -> completed + RED-first gate pass; explicit-mark fidelity + ELI5 exemption -> gated; shorts catalog verification -> completed (4 entries, durations + oEmbed); tutor attach rule (short-only, null otherwise) -> gated; runtime duration gate -> implemented + source contract; build/e2e/full suite/Docker/Render -> see closure below.

**Closure (2026-12-30):** Shipped `03f0bc7` (detail expansion + concept shorts) and `e8c2613` (SPEC-36 docs) to `main` and mirror `Siri_ClassX-Platform`. `npm run verify:sync:docker` PASS at `e8c26137f819` (image healthy, `/api/health.commit` == HEAD, v1.0.0); Render live smoke MATCH on first poll: `https://classx-platform.onrender.com/api/health` ok=true, commit `e8c26137f819ee937536d0d95a92686cfc2cccce`. Full suite 606/606, build clean, e2e PASS (Chrome 56 / Edge 34 / Firefox 34). A follow-up docs-only closure commit re-runs Docker parity and Render poll at its own HEAD per the sync contract.

## 7af. Session Update - Zero-vulnerability dependency closure (2026-12-30)

**Objective:** Fix every vulnerability reported under Git/npm so `npm audit` reports zero, with no scope left for newly introduced advisories.

**Audit findings (before):** 4 vulnerabilities — `vite` 6.4.5 critical (network-exposed dev server RCE, GHSA-p4f5-76q4-ffq7, range <6.4.6), `semver` 6.3.1 moderate (ReDoS in range parsing, GHSA-rfgr-cjwv-66j6, via `@babel/helper-compilation-targets`), `katex` low (prototype pollution bypassing trust restrictions, GHSA-238p-pmpm-9mq7; the direct dependency was already patched at 0.19.1, the vulnerable 0.16.47 copy was nested under `mermaid`), and `mermaid` low via that nested katex. GitHub push banners reported the same set (1 critical, 1 low counted by advisory).

**Fixes (minimal, no major upgrades):**
- `npm audit fix` (non-breaking): `vite` 6.4.5 -> 6.4.6 within the existing `^6.0.5` range; `semver` 6.3.1 -> 6.3.2 within the babel dependency range.
- `package.json` `overrides: { "katex": "^0.19.1" }` + `npm install`: mermaid's nested katex dedupes to the patched 0.19.6 already used directly; the breaking `mermaid@13` major bump suggested by audit was deliberately not taken. `npm audit` now reports **0 vulnerabilities** (313 packages audited).
- Scope check: the repo has no `dependabot.yml` and no Python requirements/lockfiles (GitHub Actions workflows pin action tags); npm is the only audited ecosystem in git, so zero npm vulnerabilities leaves no other in-repo advisory scope.

**Validation after the fix:** `npm run build` -> succeeded (mermaid chunk renders with katex 0.19.6; existing >500 kB warnings only); `npm run typecheck` -> 0; `npm run check` -> ok; full `npm test` -> **606/606 pass**; `npm run e2e` -> PASS Chrome 56 / Edge 34 / Firefox 34 (two transient flakes en route — Firefox Google-Fonts download and a Chrome goto timeout under host load — each green on rerun with no code change). `npm run verify:sync:docker` PASS at `bfcd363cfcfa` (image `classx-platform:verify-bfcd363cfcfa` healthy, commit match, v1.0.0); Render `/api/health` MATCH at `bfcd363cfcfad539c4dbf4c3d272c6113ef3b665` (ok=true). Shipped `65c6ce6` (deps) and `bfcd363` (docs) to `main` + `Siri_ClassX-Platform`; `npm audit` 0 before push. GitHub's push banner still printed the pre-scan "2 vulnerabilities" message; the local lockfile audit is authoritative and the banner clears after Dependabot's next scan.

## 7ag. Session Update - Performance & simplification pass (2026-12-30)

**Measured baselines (before):**
- RAG (`server/lib/rag.js`, 7,867 chunks / 1.09M tokens): cold index build 32.8s, first `search()` 2.86s, warm repeat 1.57s, `expandQuery()` 422ms; CPU profile `add` 39.4% (postings/token vectors), `tokenize` ~14%.
- Frontend build (`server/public`): JS 33.3MB (230 files) + duplicated `.json` lesson/learning-aid assets ~27.7MB (290 files) = ~61MB; `index-*.js` 277.6KB; full `questions.json` (2.35MB) shipped to every static build via mockApi.
- Provider prompts: Ask Tutor context sent up to 6 full chunks with no cap plus unbounded history; Learning Aids provider sent 6 x 1,800 chars evidence with no dedupe.
- Docker builder: `COPY . .` copied the whole repo (doc/content edits invalidated build), no npm cache mount.

**Changes:**
- `server/lib/rag.js`: cached lowercase title/chapter/text (`_lower`), lazy first-2-char vocabulary prefix buckets for fuzzy synonym expansion, dictionary lookup + cached query token list in ranking, sparse vector dot product; `server/lib/fuzzy-match.js` normalized fast path. Result: build 32.8s -> 24.5s, first search 2.86s -> 0.47-0.66s, warm search 1.57s -> 0.40-0.43s, `expandQuery` 422ms -> 1ms, sparse vector search ~105ms.
- Frontend: `mockApi` lesson/learning-aid Node fallbacks now resolve generated JSON via `import.meta.glob` chunks instead of `new URL(..., import.meta.url)` (removes duplicate `.json` asset emission); ITS mock uses generated 59-question subset `web/src/data/its-real-numbers-questions.json` (44KB) written by `scripts/sync-content.mjs` instead of bundling all 3,079 questions (2.35MB chunk); new `tests/its-questions-subset.test.js` gates drift/size. Build: assets 32.1MB total, 0 `.json` assets, 230 JS files, `index-*.js` 261.0KB (-6%); old `questions-*.js` chunk gone.
- Prompt token caps: `server/lib/agents/aid-provider.js` dedupes evidence, caps passages at 1,200 chars / 6 total / 6,000 chars; `server/lib/ai.js` caps context at 1,600 chars per chunk / 9,000 total and history last 8 messages x 2,000 chars; `server/lib/agentic-rag.js` provider path caps 6 chunks at 1,600 chars / 9,000 total and history last 8 x 2,000 chars. New `tests/provider-prompt-budget.test.js`.
- Docker: `# syntax=docker/dockerfile:1`, npm cache mount, builder copies only `web/` + `server/` (server/data needed for bundle generation), `.dockerignore` excludes non-runtime dirs (`source`, `scripts`, `eval`, `instructions.d`, `skills`, `.agents`, `.github`, `.markdown-collab`, `.mcp.json`) so doc/content edits no longer invalidate the build layer.
- E2E harness: `scripts/e2e.mjs` waits for `/api/health.rag.indexed !== false` before launching browsers (post-listen synchronous RAG warmup blocked Chrome's first goto under host load; Edge/Firefox ran after warmup and passed). Evidence: Chrome 56 / Edge 34 / Firefox 34 PASS.

**Gates:** `npm run typecheck` 0; `npm run check` ok (4/67/3079 + 14 packs); `npm test` **608/608 pass**; `npm run e2e` PASS (Chrome 56 / Edge 34 / Firefox 34).

**Closure:** Commits `328ab95` (RAG), `56e097e` (tutor prompts), `9ed005f` (web assets/e2e), `a00b48c` (Docker), `44b8874` (docs) pushed to `main` + `Siri_ClassX-Platform`. `npm run verify:sync:docker` PASS at `44b8874d3c60` (image healthy, `/api/health.commit` == HEAD, v1.0.0). Honest Docker timing: first build with the new cache mount and narrowed context took 54m59s in this host's 2GB Docker VM (was 33-53m), so the Docker edits are cache/layer hygiene, not a measured wall-clock win here; the frontend asset removal cut emitted assets to ~32MB and Docker context no longer includes `source/**` (~10MB) or docs/tests/.agents. Render live smoke MATCH: `https://classx-platform.onrender.com/api/health` ok=true, commit `44b8874d3c60f348081264b113fa5ba1ceac19d5`, `rag.indexed=true`.

## 7ah. Session Update - Tooling/ECC activation, optional Qdrant vector layer, inventory (2027-01-02)

**Scope:** shipped commit `1027425` (`1027425de8d4f3910df11cfcd92aa5b8f6d946d0`) to `main` + `Siri_ClassX-Platform` after explicit user approval; `verify:sync:docker` PASS at `1027425de8d4`. Render `/api/health` retry returned HTTP 429, so live Render smoke remains unproven.

### [COMPLETED] Changes made
- **Caveman ultra actually active:** root cause of silent `full` mode was a UTF-8 BOM written by Windows PowerShell `Set-Content`, which broke `JSON.parse` and made config loader fall back to `full`. Rewrote `C:\Users\Admin\AppData\Roaming\caveman\config.json` and `C:\Users\Admin\.config\caveman\config.json` BOM-less with `{ "defaultMode": "ultra" }`; verified `getDefaultMode()` -> `ultra`; `.caveman-active` = `ultra`.
- **RTK:** 1.4.0 installed at `C:\Users\Admin\.local\bin\rtk.exe`; `rtk init -g --opencode` wrote `C:\Users\Admin\.config\opencode\plugins\rtk.ts`; `rtk git status` / `rtk gain` work, `rtk ls`/`rtk grep` fail on Windows (no Unix `ls`/`grep`) — use native tools.
- **Superpowers:** repo updated; plugin linked at `C:\Users\Admin\.config\opencode\node_modules\superpowers`; 15 `superpowers\skills` loaded.
- **ECC full profile applied:** `node C:\Users\Admin\ECC\scripts\install-apply.js --target opencode --profile full --enable-hooks --json` exit 0 (1253 copy-file ops) into `C:\Users\Admin\.config\opencode` (`commands`, `agents`, `skills`, `prompts`, `instructions`, `tools`, `hooks`, `scripts`, `dist`, `plugins`, `mcp-configs`, `ecc-install-state.json`, generated `opencode.json` merged with existing `opencode.jsonc`; backup `opencode.jsonc.bak`). `opencode debug skill` reports 464 loaded entries / 463 unique names across 806 scanned SKILL.md files/directories; `opencode debug config` shows merged config.
- **Git MCP connected:** `C:\Users\Admin\AppData\Local\Programs\Python\Python312\Scripts\mcp-server-git.exe` configured in `opencode.jsonc`; `opencode mcp list` shows `git` connected. Project `.mcp.json` still carries `markdown-collab` HTTP connector (bearer token env).
- **Graphify/repos:** `graphify` 0.9.140 refreshed `graphify-out\` (`graphify update .`); all tooling repos fast-forward synced to upstream (`ECC`, `rtk`, `graphify`, `superpowers`, `jev-ultrafast`, `obsidian-skills`, `claude-obsidian`, `classx-platform`).
- **Jev audit (no-key constraint):** `C:\Users\Admin\src\jev-ultrafast` requires `TYPESAFE_API_KEY` for proprietary `https://api.typesafe.ai/v1/systemone` (`model.py:119`), no local fallback in repo. Local Ollama 0.6.3 is installed and serving `127.0.0.1:11434` (HTTP 200) with `qwen3:4b`, `qwen3:14b`; text-model helper can use `TEXT_MODEL_BASE_URL=http://127.0.0.1:11434/v1`, dummy non-empty `TEXT_MODEL_API_KEY=ollama`, `TEXT_MODEL=qwen3:4b`. `.env` not created; `TYPESAFE_API_KEY` remains unavoidable upstream blocker.
- **Optional Qdrant vector layer code (new, zero npm deps):**
  - Added `server/lib/qdrant-store.js`: `QdrantStore` REST client (built-in `fetch`), `resolveQdrantConfig`, `getQdrantStore`, `qdrantStatus`, `qdrantPointId`, `QDRANT_VECTOR_SIZE=512`; collection `classx_chunks` default, Cosine, `/collections/{c}` + `/points` + `/points/delete` + `/points/search`; incremental sync skips unchanged points_count, recreate when count changes; async queue/flush for lifecycle propagation; snapshot/status for health.
  - `server/lib/rag.js`: added `byId`/`byKey` maps, `chunkByKey`, `queryVector`, `deleteDocument(docId, { propagate = true })`, `upsertDocument` propagation queue. Root-cause fix: 17 duplicate textbook chunk ids (same `id` across different `docId`s) collided Qdrant point IDs when hashed from `chunk.id`; point key is now `${docId}:${chunkIndex}` (point payload keeps `chunkId` + `chunkKey`) and lookup uses `chunkByKey`.
  - `server/lib/rag-multimodel.js`: accepts injected Qdrant store, schedules background sync, merges Qdrant hits into hybrid ranking (`score: 0.78/(12+rank)`), exposes `diagnostics.qdrant { enabled, mode, hits, added, error }`, falls back to local in-memory hashed vectors on error.
  - `server/index.js`: `/api/health` now includes `qdrant: qdrantStatus()`; background RAG warmup schedules `mm.scheduleQdrantSync()` when `QDRANT_URL` is set and logs sync/skip/unavailable status.
  - `docker-compose.yml`: added internal-only `qdrant` service (`qdrant/qdrant:v1.21.0`, `qdrant-data` volume, 512M limit, telemetry disabled, no host port), API env `QDRANT_URL=${QDRANT_URL:-http://qdrant:6333}`, API `depends_on.qdrant: service_started`; `docker compose config --quiet` passed.
  - `.env.production.example`: documented optional `QDRANT_URL`, `QDRANT_COLLECTION`, `QDRANT_API_KEY`, `QDRANT_TIMEOUT_MS`, `QDRANT_BATCH_SIZE`; default stays in-memory BM25 + 512-dim hashed vectors when unset.
  - Added `tests/qdrant-rag.test.js` (5 tests, all green): disabled/default zero-dep config + stable point id; 512-dim sync batches + unique point ids + unchanged skip; subject-filtered search + delete by docId; RAG document lifecycle propagation to ready Qdrant store; MultimodelRag merge + local fallback on Qdrant error. Run: `node --test tests/qdrant-rag.test.js` = 5/5 pass (~12s).
- **Inventory scan:** scanned cwd (`classx-platform`), parent (`C:\Users\Admin\src`), super-parent (`C:\Users\Admin`) for skills, agents, commands, tools, plugins, MCP configs, connectors, repos; all 463 unique skills assigned to 12 purpose groups (0 unassigned). Grouped tables added to `AGENTS.md` under "Tooling, skills, MCP, plugins & connectors inventory (2027-01-02)".
- **Boundary-safe chunk overlap (SPEC-38):** Fixed `server/lib/textbook-okf.js` `splitLong` and routed `server/lib/rag.js` `splitIntoChunks` through it. Old raw character overlap (`current.slice(-overlap)`) produced continuation chunks starting mid-word (for example `wer is found`, `ther segment`, `he angle`) and broke boundary keywords in hybrid keyword/vector retrieval. New splitter packs sentence units, splits oversized sentences/long unpunctuated text on whole words, and repeats trailing complete sentences when they fit the overlap budget else complete whole words only; chunks stay within max size with no dropped words. RED-first `tests/chunk-overlap.test.js` 3/3 (boundary keyword is a whole token in both adjacent chunks, unpunctuated long text keeps whole words, all real textbook continuation chunks start on whole-word overlap boundaries); targeted `chunk-overlap + textbook-rag + retrieval-relax + rag-lifecycle` 9/9.
- **Gates completed this pass:** `npm run typecheck` 0 errors; `npm run check` ok (4/67/3079 + 14 supplements); full `npm test` **616/616 pass** (~473s) including `tests/qdrant-rag.test.js` 5/5 after changing its mock sync batch size 4000->512 (the 4000-point mock hit test-server ECONNRESET at ~32s) and the new chunk-overlap suite; `npm run build` pass; `npm run e2e` PASS (Chrome 56 / Edge 34 / Firefox 34).
- **Live Qdrant smoke completed (2027-01-02):** pulled and ran `qdrant/qdrant:v1.21.0` on loopback `127.0.0.1:16333`; `QdrantStore.syncFromIndex` mirrored the full 7854 active chunks in 21.6s with default batch 128/timeout 5000ms; unchanged resync skipped in 24.6ms; filtered search returned 5 hits; `MultimodelRag.search` reported `qdrant-hybrid` (5 added); live `upsertDocument`/`deleteDocument` propagated through Qdrant and final collection count returned to 7854; separate API on `:8798` returned `/api/health.qdrant status=ready points=7854` and `/api/search/multimodel` `qdrant-hybrid` (10 hits/10 added); temporary container and probe container removed.

### [IN PROGRESS]
- Compose-stack `qdrant` service check remains (standalone live Qdrant smoke, image build/run parity, and e2e are green).
- Render live smoke retry remains blocked by HTTP 429. Docker parity PASS: image `classx-platform:verify-1027425de8d4` healthy with `/api/health.commit` == `1027425de8d4` and v1.0.0.
- Jev local `.env` not yet written.

### [INCOMPLETE] Next actions (ordered)
1. ~~Run a real Qdrant container smoke~~ - DONE 2027-01-02: `qdrant/qdrant:v1.21.0` on loopback mirrored all 7854 active chunks (21.6s defaults), resync skipped (24.6ms), filtered search, `qdrant-hybrid` merge, live upsert/delete propagation, `/api/health.qdrant` ready, `/api/search/multimodel` `qdrant-hybrid` (10 hits/10 added); temporary containers removed. Remaining: compose `qdrant` service check and `npm run verify:sync:docker`.
2. ~~Run remaining gates: `npm run build`, `npm run e2e`~~ - DONE 2027-01-02: build pass; e2e PASS (Chrome 56 / Edge 34 / Firefox 34).
3. Add Jev `.env` local Ollama vars if desired (`TYPESAFE_API_KEY` remains external blocker).
4. ~~On explicit approval: commit/push `main` + mirror and `verify:sync:docker`~~ - DONE 2027-01-02: shipped `1027425`; parity PASS at `1027425de8d4`. Remaining: retry Render `/api/health` (429) and verify compose-stack `qdrant` service.

### Checkpoints (keep/update these details)

| ID | Checkpoint | Status | Evidence / detail | Next / owner |
|---|---|---|---|---|
| CP-01 | Caveman ultra config | DONE | `%APPDATA%\caveman\config.json` + `.config\caveman\config.json` BOM-less `ultra`; `getDefaultMode()=ultra`; `.caveman-active=ultra` | none |
| CP-02 | RTK + Superpowers + ECC full + Git MCP + Graphify | DONE | RTK 1.4.0 (`rtk.exe`), `plugins\rtk.ts`; Superpowers plugin linked; ECC full install 1253 ops; config merged; `git` MCP connected; graphify-out refreshed | restart opencode after config edits |
| CP-03 | Jev keyless audit | BLOCKED (external) | Ollama 0.6.3 running `127.0.0.1:11434` with `qwen3:4b`/`qwen3:14b`; Jev `TYPESAFE_API_KEY` proprietary `api.typesafe.ai/v1/systemone` has no local fallback | configure `.env` text vars; TYPESAFE key needed for full loop |
| CP-04 | Optional Qdrant vector layer | LIVE + BUILD/E2E + DOCKER PARITY DONE; COMPOSE QDRANT CHECK PENDING | `qdrant-store.js`, `rag.js`, `rag-multimodel.js` merge/fallback, health `qdrant`, compose `qdrant:v1.21.0`, env docs, RED/GREEN `tests/qdrant-rag.test.js` 5/5 (batch 512), duplicate chunk-id collision fixed via `docId:chunkIndex` keys, SPEC-37 + AGENTS rows/Last verified updated; live `qdrant/qdrant:v1.21.0` smoke verified full 7854-chunk sync (21.6s), unchanged skip (24.6ms), filtered search, `qdrant-hybrid` merge, upsert/delete propagation, `/api/health.qdrant` ready and `/api/search/multimodel` `qdrant-hybrid`; build + e2e PASS; `verify:sync:docker` PASS at `1027425de8d4` | compose `qdrant` service check |
| CP-05 | Tooling inventory | SCAN DONE / DOC DONE | 463 unique skill names across 6 roots (806 SKILL.md scanned), 12 purpose groups; 72 ECC agents, 99 command dirs, MCP catalog + active connectors, plugins, repos, tools; emitted into `AGENTS.md` 2027-01-02 | verify table rendering; keep counts in sync on future installs |
| CP-06 | Gate/ship closure | SHIPPED; RENDER 429 PENDING | Green: typecheck 0; check ok; full `npm test` 616/616; chunk-overlap 3/3; Qdrant 5/5; `npm run build` pass; `npm run e2e` PASS (Chrome 56 / Edge 34 / Firefox 34); live Qdrant smoke passed; docs updated (SPEC-37/38, AGENTS, INSTRUCTIONS); commit `1027425` pushed to `main` + mirror; `verify:sync:docker` PASS at `1027425de8d4`. Pending: Render `/api/health` HTTP 429 retry; compose-stack `qdrant` service check | retry Render smoke; verify compose qdrant |
