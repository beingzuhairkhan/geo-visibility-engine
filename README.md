# Pilgrim GEO/AEO Visibility Engine

NestJS, MongoDB, Redis/BullMQ and Next.js application for collecting public search results, analyzing source snippets, grouping observed questions, drafting source-linked content, and tracking a clearly labeled Groq answer benchmark.

Provider calls require valid credentials. The application targets managed MongoDB Atlas, Upstash Redis, Render, and Vercel. Provider outputs are stored as public indexed evidence and do not imply complete platform coverage.

## Architecture

- `backend/`: NestJS REST API, Mongoose schemas, Serper and SerpApi adapters, BullMQ processors, Groq analysis, content drafts, visibility benchmark, CSV generation.
- `backend/src/worker.ts`: separately deployable Nest application context for BullMQ workers and schedules.
- `frontend/`: Next.js App Router with login, session context, overview and API-backed question, source, visibility, content and user pages.
- MongoDB stores users, token families, collection runs, signals, observations, question groups, drafts, benchmarks and results. Redis backs BullMQ.
- `output/`: generated `questions.csv`, `share_of_voice.csv`, and evidence-linked Markdown exports.

## Prerequisites and setup

- Node.js 24 or later and npm 11.
- MongoDB Atlas and Upstash Redis URLs for hosted services.

1. Create an Atlas database and allow inbound connections from the Render service. Use the Atlas application connection string for `MONGODB_URI`.
2. Create an Upstash Redis database and set `REDIS_URL` to its TLS URL.
3. Set independent `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values (32+ characters), plus `WEB_URL` and `FRONTEND_URL` for the deployed Vercel URL.
4. Configure the optional provider keys below only for providers you intend to use. Missing keys leave those integrations unavailable; no live results are fabricated.
5. Deploy the API and worker from the repository to Render using `render.yaml`. Set the environment variables on both services. Deploy the frontend to Vercel and set `NEXT_PUBLIC_API_URL` to the Render API base URL.
6. Set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` (12+ characters) for one-time super-admin bootstrap. The bootstrap does nothing if that email already exists.

## Environment variables

Required: `MONGODB_URI`, `REDIS_URL`, `WEB_URL` or `FRONTEND_URL`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`. Optional provider keys: `SERPER_API_KEY`, `SERPAPI_API_KEY`, `GROQ_API_KEY`. Optional provider controls: `GROQ_MODEL`, `GROQ_TIMEOUT_MS`, `HTTP_TIMEOUT_MS`, `PROVIDER_MAX_RETRIES`, `PROVIDER_RATE_LIMIT`, `GROQ_VISIBILITY_MODELS`. Optional mail: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `PASSWORD_RESET_URL`. Optional bootstrap and account settings: `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, `REGISTRATION_ENABLED`. Scheduling settings: `COLLECTION_CRON`, `COLLECTION_QUERIES`, `ANALYSIS_CRON`, `VISIBILITY_CRON`, `EXPORT_CRON`, `APP_TIMEZONE`. Deployment settings: `PORT`, `NODE_ENV`, `API_URL`, `BACKEND_URL`.

The API listens on port 4000 and frontend on port 3000 by default. Swagger is at `/api/docs`. Health routes are `/api/health/live`, `/api/health`, and `/api/health/ready`.

## Workers and collection

For a separately deployed worker, build first and run `npm run start:worker --workspace backend`. The API currently also imports the BullMQ processors, so API replicas can process jobs too; use one deployment mode consistently until role separation is completed.

Collection is queued with `POST /api/collection/run` and can be polled at `/api/collection/jobs/:id`. The scheduler runs at `COLLECTION_CRON` (default 03:00 Asia/Kolkata), with `COLLECTION_QUERIES` as newline-separated terms. Deterministic daily job IDs prevent duplicate enqueue on replicas.

The Serper adapter provides indexed Google results, including matching Reddit, Quora and Instagram URLs; it does not query full platform discussion or comment APIs. SerpApi adapters cover Google, Bing, YouTube search metadata, Amazon listings, Google News, Instagram popular posts and the public posts returned for a supplied Instagram profile username. Profile collection is first-page only and does not cover private accounts or all Instagram data. Google Trends is available as a separate trend-series call and is not stored as discussion volume. YouTube comments are not included. Credentials and account-specific support must be verified with each provider.

Groq is used for excerpt classification and an internal, named Groq benchmark. It is not a ChatGPT, Gemini, Perplexity or Google AI Overviews integration. Only real stored responses are exported; no answer or citation is synthesized as if it came from an external assistant.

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

## Docker

Set the required secrets in the shell or a local, untracked `.env`, then run `docker compose up --build`. Compose starts MongoDB, Redis, backend API, worker, and frontend. MongoDB/Redis are development defaults without authentication; use managed secured services in production. Production deployments must set TLS, secure cookies, exact CORS origin, private service networking and strong database/Redis credentials.

## Security notes

The API uses HTTP-only refresh cookies, short-lived bearer access tokens, refresh token hashes and family revocation on reuse, double-submit CSRF checks for cookie mutations, global validation, Helmet, CORS allowlisting and role guards. Admin invitations issue a single-use setup token for out-of-band delivery. There is no configured email delivery service yet, so automated forgot-password email delivery is not available. Resource ownership/tenant boundaries are not implemented; this deployment is single-workspace.

Do not expose provider secrets through frontend variables. Do not use public snippets as clinical evidence. Review provider terms, budgets, retention, and API capabilities before enabling collection.

The initial product URL references are seeded inactive until an administrator verifies the live page and explicitly marks them active. A source reference is not treated as confirmation that a current catalog item or product claim is valid.

## Current limitations

- The backend uses MongoDB and Redis in the application but live integration verification is pending.
- Analysis is queued, but semantic similarity clustering, configurable ranking, durable queue recovery controls, provider-level circuit breakers and provider-specific concurrency controls remain incomplete.
- Question group detail, rename, merge and split APIs are available, but remain unverified against a running database and are not wired into the dashboard.
- Collection and benchmark progress are exposed through BullMQ job status; cancellation/resume controls and full stage telemetry are incomplete.
- User session listing/revocation and user detail/update APIs are available. Role changes revoke refresh-token sessions; already-issued access tokens may remain valid until their short expiry.
- No SMTP/email delivery, complete password recovery workflow, full account invitation UI, account audit log viewer, full brand/product CRUD, or complete RBAC resource scoping.
- The dashboard has working API views for core areas, but advanced charts, full filters/pagination, settings, schedules, reports and all requested operations are not complete.
- Generated content requires real collected evidence and a configured Groq key. Three drafts cannot be honestly generated without those prerequisites.
- Automated test coverage does not yet cover all 55 specified edge cases or all live MongoDB/Redis/BullMQ behavior.
- In the 2026-12-20 audit, backend typecheck and production build passed. Jest and Next build could not run because the partial local installation lacks their executables; frontend typecheck also lacks Next declaration files. See `BUILD_LOG.md` for exact output.
- Compose configuration validated with temporary process-only secrets. Docker image build/start and production deployment require verification where Docker Engine is available.

Read `BUILD_LOG.md` before relying on any feature or verification claim.
