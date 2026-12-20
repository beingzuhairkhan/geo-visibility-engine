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
