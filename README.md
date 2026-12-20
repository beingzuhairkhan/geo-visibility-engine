# Pilgrim GEO/AEO Visibility Engine

A source-traceable system for collecting public search results, grouping buyer questions, drafting evidence-linked content, and measuring visibility in explicitly named AI models.

## Current state

This repository contains a working NestJS/Next.js foundation, a Serper indexed search adapter, and a first authenticated collection slice. See [BUILD_LOG.md](BUILD_LOG.md) for evidence and gaps. It is not production-ready: provider credentials, external-service checks, full analysis and visibility flows, frontend authentication, automated tests, and deployment configuration remain outstanding.

## Local services

1. Copy `.env.example` to `.env` and set strong, distinct JWT secrets plus provider credentials as needed.
2. Run `docker compose up -d mongodb redis`.
3. Install workspace dependencies with `npm install`.
4. Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to independent random values of at least 32 characters. Optionally set `INITIAL_ADMIN_EMAIL` and a 12+ character `INITIAL_ADMIN_PASSWORD` for the initial super-admin bootstrap.
5. Set `SERPER_API_KEY` to enable search collection. The adapter accesses Google indexed results, including results from Reddit, Quora, or Instagram pages; it does not access full platform discussions.
6. Start the backend and frontend with `npm run dev:backend` and `npm run dev:frontend`.

The authenticated API currently includes `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`, and `POST /api/collection/run` (super-admin/admin/analyst). The frontend bootstraps a double-submit token from `GET /api/auth/csrf`; refresh and logout require it in an `x-csrf-token` header. The collection endpoint accepts `{ "queries": ["... "] }`, returns a queue job ID, and supports an optional `Idempotency-Key`; poll `GET /api/collection/jobs/:id` for progress. No sample analytics are seeded. For deployment across origins, configure exact CORS origins and HTTPS; cookies are secure and SameSite=None in production.

No local account or sample analytics are seeded. Provider-derived dashboard values must remain empty until real data is collected.
