# Pilgrim GEO/AEO Visibility Engine

NestJS, MongoDB, Redis/BullMQ and Next.js application for collecting public search results, analyzing source snippets, grouping observed questions, drafting source-linked content, and tracking a clearly labeled Groq answer benchmark.

Provider calls require valid credentials. The application targets managed MongoDB Atlas, Upstash Redis, Render, and Vercel. Provider outputs are stored as public indexed evidence and do not imply complete platform coverage.

## Architecture

- `backend/`: NestJS REST API, Mongoose schemas, Serper and SerpApi adapters, BullMQ processors, Groq analysis, content drafts, visibility benchmark, CSV generation.
- `backend/src/worker.ts`: separately deployable Nest application context for BullMQ workers and schedules.
- `frontend/`: Next.js App Router with login, session context, overview and API-backed question, source, visibility, content and user pages.
- MongoDB stores users, token families, collection runs, signals, observations, question groups, drafts, benchmarks and results. Redis backs BullMQ.
- `output/`: generated `questions.csv`, `share_of_voice.csv`, and evidence-linked Markdown exports.

### Request and data flow

```text
Serper / SerpApi
      │
      ▼
NestJS API ── enqueue ──► Redis / BullMQ
      │                         │
      │                         ▼
      │                 collection + analysis workers
      │                         │
      │                         ▼
      ├────────────────────► MongoDB
      │                         │
      ├── Groq / Sarvam ◄───────┤  visibility + draft generation
      │                         │
      ├── CSV / Markdown ◄──────┘  scheduled exports to output/
      │
      ▼
Next.js dashboard (authenticated API requests)
```

The API starts the queue processors and schedulers through the application module. `backend/src/worker.ts` is an alternative worker-only process; run it only when the API process is not also consuming the same queues or registering the same schedules.

### Repository structure

```text
backend/
  src/
    ai/           LLM adapters and validated prompts
    analysis/     signal analysis and question-group updates
    auth/         login, refresh, CSRF, workspace and role controls
    collection/   provider search, signal storage and collection jobs
    content/      evidence-backed opportunities and drafts
    data-sources/ Serper / SerpApi clients and resilient fetching
    exports/      CSV, citations and Markdown file generation
    questions/    question quality, grouping and source occurrences
    scheduling/   persistent cron configuration and run-now actions
    visibility/   fixed-question model benchmark and share of voice
    main.ts       HTTP API entry point
    worker.ts     optional queue worker entry point
frontend/
  app/            Next.js routes, auth provider and UI components
output/
  questions.csv
  share_of_voice.csv
  share_of_voice_sources.csv
  content/        source-linked Markdown drafts
```

## Prerequisites and setup

- Node.js 24 or later and npm 11.
- MongoDB Atlas and Upstash Redis URLs for hosted services.

1. Create an Atlas database and allow inbound connections from the Render service. Use the Atlas application connection string for `MONGODB_URI`.
2. Create an Upstash Redis database and set `REDIS_URL` to its TLS URL.
3. Set independent `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values (32+ characters), plus `WEB_URL` and `FRONTEND_URL` for the deployed Vercel URL.
4. Configure the optional provider keys below only for providers you intend to use. Missing keys leave those integrations unavailable; no live results are fabricated.
5. Deploy the API service to Render using `render.yaml`; its process serves the API and runs the queues and schedules. Deploy the frontend to Vercel and set `NEXT_PUBLIC_API_URL` to the Render API base URL. A separate worker process is optional and must not run duplicate queue consumers or schedules.
6. Set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` (12+ characters) for one-time super-admin bootstrap. The bootstrap does nothing if that email already exists.

## Environment variables

Required: `MONGODB_URI`, `REDIS_URL`, `WEB_URL` or `FRONTEND_URL`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`. Optional provider keys: `SERPER_API_KEY`, `SERPAPI_API_KEY`, `GROQ_API_KEY`, `SARVAM_API_KEY`. Optional provider controls: `GROQ_MODEL`, `SARVAM_MODEL`, `GROQ_TIMEOUT_MS`, `HTTP_TIMEOUT_MS`, `PROVIDER_MAX_RETRIES`, `PROVIDER_RATE_LIMIT`, `GROQ_VISIBILITY_MODELS`. Optional bootstrap and account settings: `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, `REGISTRATION_ENABLED`. Scheduling settings: `COLLECTION_CRON`, `COLLECTION_QUERIES`, `ANALYSIS_CRON`, `VISIBILITY_CRON`, `EXPORT_CRON`, `APP_TIMEZONE`. Deployment settings: `PORT`, `NODE_ENV`, `API_URL`, `BACKEND_URL`.

The API listens on port 4000 and frontend on port 3000 by default. Swagger is at `/api/docs`. Health routes are `/api/health/live`, `/api/health`, and `/api/health/ready`.

## Workers and collection

The API process loads the BullMQ processors and schedules alongside its HTTP routes, so a single API service both serves requests and processes background jobs. The standalone `npm run start:worker --workspace backend` entry point is optional; do not run it alongside the API for the same queues and schedules.

Collection is queued with `POST /api/collection/run` and can be polled at `/api/collection/jobs/:id`. The scheduler runs at `COLLECTION_CRON` (default 03:00 Asia/Kolkata), with `COLLECTION_QUERIES` as newline-separated terms. The default query set covers 20 Reddit and Quora hair-care searches. Scheduled enqueue IDs are deterministic within a minute to prevent duplicate jobs across API replicas; signal identity upserts prevent repeated collection from duplicating stored signals.

The Serper adapter provides indexed Google results, including matching Reddit, Quora and Instagram URLs; it does not query full platform discussion or comment APIs. SerpApi adapters cover Google, Bing, YouTube search metadata, Amazon listings, Google News, Instagram popular posts and the public posts returned for a supplied Instagram profile username. Profile collection is first-page only and does not cover private accounts or all Instagram data. Google Trends is available as a separate trend-series call and is not stored as discussion volume. YouTube comments are not included. Credentials and account-specific support must be verified with each provider.

Groq is used for excerpt classification and an internal, named Groq benchmark. It is not a ChatGPT, Gemini, Perplexity or Google AI Overviews integration. Only real stored responses are exported; no answer or citation is synthesized as if it came from an external assistant.

## Operations, schedules, and reports

- Admins can configure collection, analysis, visibility, and export schedules from **Schedules**; schedule records persist in MongoDB and apply across API replicas. Set `APP_TIMEZONE` to an IANA timezone such as `Asia/Kolkata`. Defaults are daily collection at 03:00 and weekly analysis, visibility, and export at 03:00, 04:00, and 05:00 Monday respectively; each cron can be overridden with its environment variable or in the UI.
- `POST /api/schedules/:task/run` runs `collection`, `analysis`, `visibility`, or `export` immediately. Schedule edits and manual runs require an admin role. Collection uses deterministic daily queue IDs; scheduled visibility runs use a deterministic minute-scoped ID.
- Admin pipeline metrics are available at `GET /api/health/metrics`; queue counts are snapshots, not a time-series metrics backend. Admins can request expired analysis lease recovery with `POST /api/analysis/recovery/run`.
- The Reports page downloads question and share-of-voice CSVs. The weekly export scheduler refreshes those files and generates missing drafts for the three highest-ranked evidence-backed opportunities before exporting up to three Markdown files. The default workspace writes to `output/`; other workspaces use isolated `output/<workspace-id>/` directories.
- Provider fetches are restricted to the configured Serper, SerpApi, and Groq HTTPS hosts. Resilient requests honor `Retry-After`, retry transient failures, and use per-process circuit breakers. API throttling uses atomic Redis counters shared by API replicas; if Redis is unavailable, throttling falls back to bounded process-local counters and queue submissions return an unavailable status rather than failing the API request. Redis connection retries are capped at three, and `/api/health` reports Redis state while returning HTTP 200.
- Citation status means the HTTPS URL responded successfully to a safe reachability check; it does not verify that the source supports the answer's claims. Redirects, private addresses, and non-HTTPS URLs are not followed.

## Render and Vercel deployment

`render.yaml` defines one API web service; that process serves HTTP and runs queue processors and schedules. It does not define a separate worker service. Provision MongoDB Atlas and TLS-enabled Upstash Redis, then deploy the blueprint. Set `DATABASE_URL`, `REDIS_URL`, `WEB_URL` (the exact Vercel origin), independent strong JWT secrets, and the provider keys being used. Do not put backend secrets in Vercel or `NEXT_PUBLIC_*` variables.

For Vercel, set the project root to `frontend/` and set `NEXT_PUBLIC_API_URL` to the Render API origin plus `/api` (for example `https://api.example.com/api`). Set the API's `WEB_URL` to the exact deployed Vercel origin so credentialed CORS accepts the frontend.

## Scripts

```powershell
npm ci --legacy-peer-deps
npm run typecheck
npm test --workspace backend -- --runInBand
npm run build
npm run dev:backend
npm run dev:frontend
npm run start:worker --workspace backend
```

## Security notes

The API uses HTTP-only refresh cookies, short-lived bearer access tokens, refresh token hashes and family revocation on reuse, double-submit CSRF checks for cookie mutations, Redis-backed global throttling, global validation, Helmet, exact-origin CORS and role guards. Provider fetches reject destinations outside fixed provider hosts and reject private DNS resolutions. Admin invitations issue a single-use setup token for out-of-band delivery. Each signup creates a personal workspace; invitations join the inviter's workspace, and persisted resources and background jobs are workspace-scoped. Existing unscoped resources are assigned to the default workspace during startup migration. Platform administrators can access resources across all workspaces.

Do not expose provider secrets through frontend variables. Do not use public snippets as clinical evidence. Review provider terms, budgets, retention, and API capabilities before enabling collection.

The initial product URL references are seeded inactive until an administrator verifies the live page and explicitly marks them active. A source reference is not treated as confirmation that a current catalog item or product claim is valid.

## Current limitations

- The backend uses MongoDB and Redis in the application but live integration verification is pending.
- Groq-assisted semantic question grouping and Google Trends interest growth are available. Configurable ranking, provider-specific concurrency controls, and a time-series metrics backend remain incomplete. Analysis lease recovery and provider circuit breakers are implemented.
- Question group detail, rename, merge and split APIs are available, but remain unverified against a running database and are not wired into the dashboard.
- Collection job cancellation, retry, resume, scheduled execution, and queue-stage metric snapshots are available. Queue snapshots are not durable per-stage execution history.
- User session listing/revocation and user detail/update APIs are available. Role changes revoke refresh-token sessions; already-issued access tokens may remain valid until their short expiry.
- No SMTP/email delivery, complete password recovery workflow, full account invitation UI, account audit log viewer, full brand/product CRUD, or complete RBAC resource scoping.
- The dashboard includes analytics filters, settings, schedules, report downloads, and collection job controls; filters operate on the records returned by the API and are not an unrestricted historical query interface.
- Draft generation requires real source evidence and at least one configured LLM provider (Groq or Sarvam). When model generation fails, scheduled top-draft exports can use evidence-only outlines; no missing source data is invented.
- The committed question export may contain fewer than 30 rows when fewer than 30 distinct, source-backed groups are available. Collection must run to gather more evidence; placeholder rows are not added.
- Unit tests cover selected normalization, provider, prompt-validation, CSV, and share-of-voice behavior. They do not replace live MongoDB/Redis/BullMQ or browser end-to-end verification.
- The latest verification status and exact command outcomes are recorded in `BUILD_LOG.md`; hosted deployment and live provider tests must be verified separately.

Read `BUILD_LOG.md` before relying on any feature or verification claim.
