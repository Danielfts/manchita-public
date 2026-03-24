# AGENTS Guide

## Repo shape and architecture
- Monorepo with two apps: NestJS API in `backend/` and Angular 17 SPA in `frontend/`.
- Backend boots in `backend/src/main.ts` with global `/api` prefix, CORS, validation pipe, and a TypeORM `EntityNotFoundError` filter.
- Main backend composition is in `backend/src/app.module.ts` (global guards + interceptors): JWT guard, roles guard, response wrapper, activity logging.
- Frontend routes are centralized in `frontend/src/app/app.routes.ts` (auth-protected shell + game/chat/journal flows).

## Core data flow to understand first
- Login is `POST /api/auth/login` (public via `@SkipJwt` in `backend/src/app.controller.ts`), then frontend stores `access_token` in `localStorage` (`frontend/src/app/services/auth.service.ts`).
- Most API responses are wrapped as `{ message, data }` by `TransformResponseInterceptor` (`backend/src/interceptors/response.interceptor.ts`), matching `ApiResponse<T>` (`frontend/src/app/domain/api-response.dto.ts`).
- JWT is accepted from either `Authorization: Bearer` or `?token=` query (`backend/src/auth/strategies/jwt.strategy.ts`); query token is used by SSE EventSource clients.
- Streaming chat/game endpoints (`backend/src/chats/chats.controller.ts`, `backend/src/game/game.controller.ts`) send SSE chunks plus a final `"END"` sentinel; frontend parser lives in `frontend/src/app/services/chat.service.ts`.

## LLM and game-specific boundaries
- `LlmService` (`backend/src/llm/llm.service.ts`) owns RAG loading, graph setup, and all invoke methods (`invokeQnA`, `invokeGamified`, `invokeScript`).
- Vector/search + checkpoint infra are created in `backend/src/llm/graphs/llm.ts` (PGVector + LangGraph Postgres checkpointer).
- Game progression logic is in `backend/src/game/game.service.ts`: chapter completion, medals, points, and journal JSONB merge.
- A gamified LLM completion emits `{ type: 'COMPLETE', journalData }`; service code then unlocks chapter, adds medal, awards points, persists journal.

## Developer workflows (verified from scripts/config)
- Backend install/run/test/lint come from `backend/package.json` (`npm run start:dev`, `npm run test`, `npm run test:e2e`, `npm run lint`).
- Frontend run/test/build come from `frontend/package.json` (`npm start`, `npm test`, `npm run build`).
- Local DB helper scripts exist in `backend/standalone-db.sh` and `backend/nuke-standalone-db.sh` (Docker Postgres/pgvector).
- Seed/reset SQL is in `backend/sql/` (`populate.sql`, `populate-chapters.sql`, `truncate.sql`).
- Required env keys are validated by Joi in `backend/src/config/configuration.ts`; templates exist at `.env.template` and `backend/.env.template`.

## Project conventions that differ from default boilerplate
- Use `@RequestUserId()` (`backend/src/shared/decorators/request-user-id.decorator.ts`) instead of manually reading `req.user` in controllers.
- DB naming is snake_case via custom strategy in `backend/src/config/database.ts`.
- Chat and game conversations are persisted as JSON `thread` arrays (`backend/src/chats/entities/chat.entity.ts`, `backend/src/game/entities/game-chat.entity.ts`); `ai-chunk` entries are filtered before save.
- Many service methods use `findOneByOrFail`/`findOneOrFail`; 404 handling relies on Nest exceptions + `NotFoundFilter`.

## High-value gotchas for agents
- `frontend/angular.json` references `src/environments/environment.production.ts`, but only `environment.ts` and `environment.development.ts` are present.
- SSE auth depends on query token support in backend JWT extractor; avoid removing `ExtractJwt.fromUrlQueryParameter('token')` unless frontend SSE auth is redesigned.
- `backend/src/medal/medal.module.ts` uses `imports: [Medal, UsersMedals]` (non-standard for TypeORM; typical pattern is `TypeOrmModule.forFeature(...)`).
- Existing tests are mostly scaffold-level (`*.spec.ts`), so behavior changes usually need targeted tests added near changed modules.

