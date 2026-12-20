# Build log

## Repository audit

- Repository contains a root npm workspace, `backend/` NestJS shell and provider/schema utilities, `frontend/` Next.js App Router overview, `output/` CSV header files, `docker-compose.yml`, `.env.example`, `README.md`, and this log. No Git metadata was found.
- Existing runnable features before this implementation slice: health/readiness routes, Serper indexed Google search normalization, deterministic URL/content identity utilities, signal/catalog schemas, and an empty-state overview page. No login, collection route, real database writes, AI analysis, benchmarks, or dashboard API existed.
- The brief prioritizes recurring real questions and sources, actionable drafts, and repeatable visibility measurement.
- No runtime features or integration results exist yet.

## Architecture and phases

Planned structure: `backend/` for NestJS API and BullMQ worker, `frontend/` for Next.js App Router, MongoDB for durable records, Redis for queues, and `output/` for generated artifacts.

1. Repository and configuration foundation.
2. Backend configuration, database, auth/RBAC, health, and logging.
3. Search providers with explicit capability limits and resilient HTTP handling.
4. Collection, normalized identities, atomic deduplication, and observations.
5. Validated Groq analysis and stable question grouping/ranking.
6. Traceable content drafts and fixed-set visibility benchmarks.
7. Scheduled pipelines, recovery, monitoring, and CSV exports.
8. Authenticated dashboard, verification, deployment, and documentation.

## Repository audit risks and configuration

- Core runtime dependencies are MongoDB, Redis, NestJS/Next.js workspaces, and optional Serper/SerpApi/Groq credentials. Production auth requires independent JWT secrets (32+ chars), a restricted `FRONTEND_URL`, MongoDB URI, and secure Redis credentials. `SERPER_API_KEY` is needed for current collection; `GROQ_API_KEY` and the remaining provider credentials are not yet consumed by implementation.
- The local npm dependency tree reported 31 vulnerabilities (3 low, 14 moderate, 11 high, 3 critical) after backend dependency setup. A frontend-only audit reported 3 (2 high, 1 critical). The exact advisories were not investigated or auto-fixed; `npm audit fix --force` can introduce incompatible major versions.
- The backend uses synchronous collection so large provider batches can occupy an HTTP request. It has no per-user ownership data model; role authorization is currently limited to collection actions.

## Verification after the auth and collection slice

- Backend `npm run typecheck --workspace backend`: passed.
- Backend `npm run build --workspace backend`: passed.
- Frontend `npm run typecheck --workspace frontend`: passed.
- Frontend `npm run build --workspace frontend`: passed after reinstalling the pinned Next.js 14.2.35 workspace dependency; Next printed lockfile SWC dependency patch warnings but exited successfully.
- No unit, integration, e2e, or live service tests were run. MongoDB, Redis, Serper, and Groq credentials/services were not exercised.
- No implementation should be described as complete from these builds alone. The public overview remains an empty static shell, and the broad definition of done is not met.

## Durable collection queue slice

- Manual collection requests now enqueue a BullMQ `collection-queue` job and return a run/job ID immediately. Workers retry up to three times with exponential backoff; completed jobs are bounded by age/count and failed jobs are retained.
- `Idempotency-Key` is supported for duplicate-trigger prevention. A job status endpoint reports queue state and progress. The collection processor calls the existing atomic signal upsert service, so retried jobs do not create additional unique signals.
- Backend typecheck and Nest production build passed after this change. No Redis-backed worker execution was tested because service availability was not verified. The processor is currently loaded in the API process; a separately deployable worker entrypoint and scheduler lock are still missing.

## Frontend authentication and collection slice

- Added `/login` with authenticated login and administrator-managed account messaging. The overview route checks the session, redirects unauthenticated users, and keeps access tokens in React memory (refresh tokens remain HTTP-only cookies).
- Added a CSRF token bootstrap endpoint so the browser can obtain a double-submit token even when the API and frontend have different origins; all state-changing refresh/logout calls send the token header.
- Replaced placeholder collection history with API-backed signal counts and actual recent run data. Added a manual collection form that queues a BullMQ task and polls the task status. Metrics that have no backend implementation remain explicitly unavailable.
- Added `NEXT_PUBLIC_API_URL` to `.env.example`. Production refresh cookies use `Secure; SameSite=None`; deployment must still configure strict CORS and HTTPS.
- Backend typecheck/build and frontend typecheck/build passed. These are compile checks only; login, cookies, collection, MongoDB and Redis were not exercised end-to-end.

## Provider expansion and business-logic tests

- Added SerpApi adapters for Google, Bing, YouTube search, Amazon product search, Google News tab results, and Instagram Popular keyword results. Adapter mappings use the provider's documented `organic_results`, `video_results`, `news_results`, and `popular_results` shapes. Google Trends time series is mapped to a separate trend-point structure rather than incorrectly persisted as a discussion.
- Added an authenticated source status endpoint for the ten requested surfaces. It reports configuration presence, not live health. Reddit/Quora/Instagram via Serper remain indexed Google search only. YouTube results are search metadata without comments; Amazon results are product listings.
- Collection accepts a source list and records provider separately from original source platform and collection method. Google and Bing results use the linked page's host as source platform, while SerpApi is retained as provider.
- Added Jest tests for URL/content identity, provider response normalization/configuration handling, and share-of-voice denominator/counting rules. Backend typecheck, tests (3 suites, 9 tests), and build passed after provider additions. Tests mock provider responses and do not demonstrate live API access.
- Latest dependency audit after adding Jest reports 52 findings (3 low, 32 moderate, 13 high, 4 critical) across the full tree; production-only audit reports 22 (9 moderate, 9 high, 4 critical). Transitive NestJS/Express, Next.js/PostCSS, Zod and queue packages are involved. No upgrades have yet been applied; major Nest/Next/Zod upgrades were marked breaking by npm's resolver.

## Signal integrity follow-up

- Signal URL normalization now rejects non-HTTP(S) schemes, empty hosts, and URLs containing user credentials.
- Collection upserts now match provider-independent signal identity, platform plus canonical URL, or platform plus external ID, and increment `observationCount` while updating `lastCollectedAt`. Unique signal count remains the number of persisted signal documents.
- Added a regression test for unsafe URL rejection. Verification was attempted with workspace TypeScript checking, but the process stalled after startup without producing a result and was stopped. This pass is not claimed as typechecked or tested; rerun backend checks in an environment where the TypeScript process completes.

## Work completed in the initial build slice

- Added npm workspaces for `backend/` and `frontend/`, a local MongoDB/Redis Compose file, and an environment template with no credentials.
- Added a NestJS app shell with strict startup validation for database, Redis, frontend origin, and JWT secrets; Helmet, restrictive CORS, global DTO validation, Swagger, throttling, and live/ready health routes.
- Added the Next.js App Router overview shell. It displays explicit empty states; its navigation and charts are not yet connected to authenticated APIs.
- Added a reusable URL normalization and content hashing utility and an indexed signal schema with unique source identity/canonical URL indexes and lease state fields. Atomic collection upsert and race tests remain outstanding.
- Added the first real provider adapter: Serper Google organic indexed search. It maps `organic[]` title/link/snippet/date fields, retains source URL, and marks the result as indexed-search-only. The Serper credential was not available, so no live request has been verified.
- Added empty required CSV headers under `output/`; there are no collected records or benchmark data to export yet.

## Subsequent implementation slice

- Added user and refresh-token MongoDB schemas. Passwords use bcrypt (cost 12); refresh JWTs are stored as bcrypt hashes, rotated atomically, and family revocation occurs on token reuse.
- Added login, registration (disabled unless `REGISTRATION_ENABLED=true`), refresh-cookie, logout, logout-all, and current-user endpoints. Access tokens validate issuer/audience and are returned for bearer authorization. Refresh cookies are HTTP-only, secure in production, and SameSite strict.
- Added an optional first-super-admin bootstrap from `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD`; the password must be at least 12 characters and no default account is seeded.
- Added role guard primitives and protected manual collection for super-admin, admin, and analyst roles.
- Added a MongoDB collection-run record and an authenticated synchronous Serper collection endpoint. Signal identity is deterministic and DB-enforced; repeated results update last-seen and count as duplicates rather than new signals. Indexed Reddit/Quora/Instagram results remain explicitly labeled as indexed search.
- Verification in progress: first backend TypeScript pass exposed two typing issues, now fixed. An install attempt reported dependency tree conflicts before retrying with Nest 10 compatible package versions. npm reported 31 advisories in the current dependency graph (3 low, 14 moderate, 11 high, 3 critical); these have not been audited or remediated. No live MongoDB, Redis, or API credentials are available for integration verification.

## Current implementation gaps

- Auth does not yet include password reset/change flows, admin user management, audit logging, or a frontend login/refresh client. Refresh/logout/logout-all use a double-submit CSRF cookie/header check. Access authentication uses a Passport JWT strategy.
- Collection is synchronous and only wired to Serper Google indexed search. It has no job queues, observation collection, full provider set, retry/circuit breaker, source configuration, or ingestion analysis.
- Question extraction/grouping, Groq content drafting, visibility benchmarks, historical share-of-voice, generated exports, and authenticated dashboard wiring remain unimplemented.
- No production Dockerfiles, worker process, CI, or completed test suites exist. The work is not production-ready.

## Verified Pilgrim product references

Public Pilgrim product pages found during repository setup:

- Advanced Hair Growth Serum: https://discoverpilgrim.com/products/3-redensyl-4-anagain-hair-growth-serum/1000
- Redensyl & Anagain Hairfall Control Shampoo: https://discoverpilgrim.com/products/redensyl-anagain-hairfall-control-shampoo
- Spanish Rosemary & Multi-Protein Serum Anti-Hairfall Shampoo: https://discoverpilgrim.com/products/spanish-rosemary-biotin-anti-hairfall-shampoo

These are source references only; product records have not yet been persisted. Product marketing claims on these pages should not be repeated as independent medical evidence.

## Data-source and measurement limits

Serper-based Reddit, Quora, and Instagram discovery is indexed Google search, not direct access to complete platform discussions or engagement. Search results may expose snippets only. Groq benchmarks measure the named Groq model only; they do not represent ChatGPT, Gemini, or Perplexity. Real provider behavior remains unverified until credentials and integration runs are available.

## Security and configuration

Secrets are environment-only. Registration is disabled by default. Access and refresh token secrets must be supplied for the backend to start. The admin bootstrap must be explicitly configured. No production credentials are included.

## Verification and known gaps

Verification performed after the initial slice:

- `tsc --noEmit -p backend/tsconfig.json`: passed.
- `nest build` (invoked directly through the unpacked Nest CLI): passed.
- `tsc --noEmit` in `frontend/`: passed.
- `next build` in `frontend/`: passed; `/` was statically prerendered.
- No Jest or integration tests have been added or run yet.
- `npm install` did not finish normally and no `package-lock.json` was produced. The compiler and build commands above used packages unpacked during the install attempts. Reproducible clean installation is therefore unverified.
- Workspace is not a Git repository, so Git status/commit checks are unavailable.

The initial overview is a static empty-state shell, not an authenticated dashboard. No provider credentials or database/Redis services were available for live checks, and no collection, product persistence, AI analysis, content drafts, visibility results, or source-backed question groups have been generated. No feature is considered complete until its implementation and verification evidence are recorded here.

Missing implementation includes authentication and refresh rotation, RBAC, audit logs, all remaining provider adapters, pipeline execution and scheduling, Groq analysis, question grouping, visibility and share-of-voice, export generation, authenticated API routes, frontend API wiring, test suites, CI, deployment Dockerfiles, and production worker configuration. Product references have not been seeded into MongoDB. Real integrations cannot be exercised without credentials.

## End-to-end continuation (2026-12-20)

### Implemented in this continuation

- Added Groq signal extraction with validated structured JSON, untrusted-content instructions, prompt version, latency and token-usage capture. Draft generation requires collected source URLs and rejects selected unsupported medical/promissory phrases.
- Added BullMQ analysis and question-group processors. Unique question occurrences have a compound unique index; group mention totals reconcile from occurrences so retries after partial persistence do not increment counts twice. Ranking combines log unique-signal frequency, source diversity, recency decay and purchase intent. Grouping currently uses normalized exact question strings; semantic clustering and group merge/split workflows remain incomplete.
- Added unique signal observations, repeated observation counts, run history, manual retry, a queue worker entry point and a deterministic daily scheduler with configurable cron and Asia/Kolkata default timezone. Provider throttling, circuit breakers, lease reconciliation, cancellation, resume and complete stage telemetry remain incomplete.
- Added Mongo-backed overview analytics and dashboard pages for overview, questions, sources, content, visibility and users. Dashboard values now come from APIs; source status distinguishes configuration from live health. Full charts, advanced filters, pagination, settings and all admin actions remain incomplete.
- Added initial protected brand, competitor and product endpoints and idempotent seeds for Pilgrim, the five named competitors and three existing Pilgrim product page references. Product references are seeded inactive until an administrator verifies the live page. No efficacy assertions were added.
- Added Groq-labeled visibility run/result persistence, valid-answer-only share-of-voice and atomic CSV serialization. Exports are API-generated; generated content requires real groups, source evidence and Groq credentials.
- Added user listing/creation, role/status changes, password change, selected auth/admin audit records, and single-use setup tokens for admin invitations. Email delivery is not configured, so automated forgot-password email delivery is not implemented. No audit viewer, session listing/revocation endpoint, or tenant/resource ownership model exists.
- Added separate API/worker Docker entry points, compose service definitions and CI workflow. Docker Compose syntax validated with temporary process-local JWT values. Docker daemon was unavailable, so containers were not built or started.
- Added the documented SerpApi public Instagram Profile engine. It accepts a username and normalizes returned public posts only; it does not collect private profiles or all Instagram data.

### Verification state

- `git diff --check`: passed (line-ending warnings only).
- `docker compose config --quiet`: passed with temporary process-local JWT values; no secret values were written to files.
- `docker compose up -d mongodb redis`: blocked because the Docker Engine pipe/daemon is unavailable.
- Clean `npm ci --legacy-peer-deps --ignore-scripts` did not complete in the available session. The initial Nest CLI 12 upgrade emitted a Node 24.15+ engine warning; the CLI was moved to Nest CLI 11 (the lock now resolves CLI 11.0.24/Schematics 11.1.0, compatible with local Node 24.12.0). The subsequent install still stalled before a usable `node_modules/.bin` was present. A typecheck attempt then failed because `@types/node` was not installed, so no current typecheck, Jest run or production build is claimed.
- Lockfile vulnerability audit completed after safe updates: 21 moderate findings in the full dependency graph, no low/high/critical; production-only has 2 moderate findings (`bullmq`/transitive `semver`). A Jest version with a reported moderate issue was moved to 30.4.2. `npm audit fix --package-lock-only` was used without `--force`; remaining advisories concern transitive `glob`/`minimatch` in the CLI/test tooling and BullMQ's semver dependency. No forced major upgrade was applied. A clean install still did not finish, so the audited lock has not been build-verified.
- MongoDB/Redis integration, provider smoke tests and Groq live tests were not run. No mocked result is represented as a live integration.
- Existing output CSV files contain the exact required headers; no database records are available here to produce data rows. `output/content/` contains only `.gitkeep`; three evidence-based drafts have not been fabricated.

### Remaining definition-of-done gaps

- No all-55-edge-case suite or browser E2E suite; focused tests cover identity, providers, Groq validation, share-of-voice and CSV serialization only.
- No semantic clustering, trend-growth pipeline, question history operations, full content opportunity workflow, external provider visibility, actual citation benchmarking across assistant APIs, or complete analytics charts.
- No provider circuit breaker, bounded Retry-After-aware retry strategy, distributed concurrency/rate limits, stage recovery manager, cancellation/resume, Redis outage recovery tests, or comprehensive worker recovery verification.
- No email-based password-reset delivery, full session management, audit viewer, resource-level authorization, complete catalog settings UI, or comprehensive pagination/validation.
- Ten source surfaces are represented: Google, Bing, YouTube, Amazon, Google Trends, Google News, Instagram Popular/Profile through SerpApi; indexed Reddit/Quora/Instagram through Serper. Trends are separate search-interest points and are not persisted by collection; availability/quotas depend on credentials. Search-result counts are not platform-wide discussion counts.
- Three Markdown drafts require real source evidence and a configured Groq key. Creating those without evidence would violate the no-fabrication requirement.

### Security review notes

- Verified in code: JWT secrets are required and distinct; access/refresh tokens use separate secrets and issuer/audience claims; passwords and refresh tokens are hashed; refresh family reuse revokes the family; refresh/logout mutations use double-submit CSRF; access cookies are HTTP-only and production cookies secure; Helmet and exact-origin credentialed CORS are enabled; auth and reset/setup endpoints have throttles; DTO validation is globally enabled; role guards protect privileged actions; query regex is escaped; source URL normalization rejects unsafe schemes and embedded credentials.
- Server-side arbitrary URL fetching is not implemented. Provider and Groq calls target fixed API hosts. Citation URLs are only extracted from model answer text and explicitly labeled unverified; the backend does not fetch them.
- React renders source/draft strings as escaped text; generated Markdown is shown in a `pre`, not interpreted as HTML.
- Remaining security risks/limits: no tenant or resource-ownership checks; refresh role claims remain valid until access token expiry after role change; no email reset delivery; admin setup token must be securely delivered out of band; no final-super-admin lockout prevention; no custom error envelope; no audit viewer; and no complete security/E2E test suite. Provider response size and provider rate limits do not yet have complete application-level guards.

## Audit continuation (2026-12-20, verification run)

### Changes made

- Added question group detail, rename, merge, and split endpoints. Merge/split operations preserve occurrence uniqueness and recompute mention totals; actions are recorded in question history. These are API workflows and currently have no dashboard controls or integration-test verification.
- Added authenticated session listing and per-session revocation, user detail/update endpoints, collection job/run/signal status APIs, and manual failed-job retry. Role changes now revoke refresh-token sessions.
- Moved visibility benchmark execution to a BullMQ worker and added queue job status. Updated the dashboard to submit and poll the queued job instead of expecting a synchronous response.
- Fixed dependency-upgrade type incompatibilities in BullMQ configuration, JWT expiry options, product brand ObjectId handling, Redis health checks, and visibility result model filters.
- Preserved the pre-existing `.env.example` worktree change and did not stage it.

### Verification executed during this audit

- `backend/npm run typecheck`: passed after the fixes above.
- `backend/npm run build`: passed.
- `backend/npm test -- --runInBand`: blocked; Jest executable is absent from the partial installation (`'jest' is not recognized`). No unit tests are claimed as run.
- `frontend/npm run typecheck`: failed because the partial installation lacks Next type files (`next/types.js`, `next/navigation` declarations).
- `frontend/npm run build`: blocked; Next executable is absent (`'next' is not recognized`).
- `docker compose config --quiet`: passed with temporary process-only JWT secret values. Starting MongoDB/Redis remains blocked by unavailable Docker Engine.
- `npm audit --json --offline`: reported 0 vulnerabilities from the available offline audit metadata (801 dependency records). This does not replace an online advisory refresh or a clean-install build.
- `git diff --check`: passed; Git reports only normal LF-to-CRLF conversion warnings.
- `output/questions.csv` and `output/share_of_voice.csv` exist and contain the exact required header rows, with no result records. `output/content/` contains only `.gitkeep`; evidence-based drafts are not available without collected evidence and Groq access.

### Remaining audit gaps

- The complete 55-case suite, authenticated API integration tests, MongoDB/Redis integration tests, BullMQ recovery tests, browser E2E tests, and live provider/Groq flows remain unimplemented or unverified.
- Production pipeline gaps remain: no robust Retry-After-aware retry policy, circuit breaker, distributed provider rate limiter, lock/lease recovery, true stage execution telemetry, or complete restart reconciliation. Scheduled collection exists; scheduled analysis, visibility, and exports are not fully wired.
- Question grouping uses normalized exact text; semantic similarity thresholding and trend growth analysis are not implemented. Merge/split APIs have not been verified against a running database.
- There is one benchmark provider (Groq), not a comparison across assistant providers. Returned URLs are unverified model text and are not provider-confirmed citations. Benchmark questions are seeded defaults, not validated from live consumer data.
- Password reset email delivery and user-facing recovery flow are absent; invitation setup tokens require secure out-of-band delivery. Admin audit browsing, tenant/resource ownership, complete session-management UI, and complete catalog/dashboard controls remain absent.
- No live data-backed output rows or three evidence-based content drafts exist because MongoDB/Redis and external provider credentials were unavailable. No real provider results have been fabricated.
- Clean dependency installation is still unavailable. Backend typecheck/build pass in the current partial local dependency tree; frontend typecheck/build and Jest cannot be verified until dependencies install reproducibly.
