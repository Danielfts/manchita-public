# Copilot Instructions for Manchita

## Build, test, and lint commands

This repo is a monorepo with separate Node projects in `backend/` and `frontend/`.

### Backend (`backend/`)
- Install: `npm install`
- Dev server: `npm run start:dev`
- Build: `npm run build`
- Lint: `npm run lint`
- Unit tests: `npm run test`
- E2E tests: `npm run test:e2e`
- Single unit test file: `npm run test -- app.controller.spec.ts`
- Single e2e test file: `npm run test:e2e -- test/app.e2e-spec.ts`

### Frontend (`frontend/`)
- Install: `npm install`
- Dev server: `npm start`
- Build (default): `npm run build`
- Build (development config; useful in this repo): `npm run build -- --configuration development`
- Unit tests: `npm test`
- Single test file: `npm test -- --watch=false --include=src/app/path/to/file.spec.ts`

## High-level architecture

- The backend is a NestJS API bootstrapped in `backend/src/main.ts` with:
  - global `/api` prefix,
  - global validation pipe,
  - global TypeORM `EntityNotFoundError` filter.
- `backend/src/app.module.ts` wires key cross-cutting concerns:
  - JWT guard + roles guard,
  - response transformation interceptor,
  - activity logging interceptor.
- The frontend is an Angular 17 SPA. Routing is centered in `frontend/src/app/app.routes.ts` (auth shell + game/chat/journal flows).

- Game/chat interactions use SSE:
  - Backend streams from `chats.controller.ts` and `game.controller.ts`.
  - Streams terminate with a literal `"END"` event.
  - Frontend parses SSE in `frontend/src/app/services/chat.service.ts`.

- Gamified progression flow spans backend + frontend:
  - LLM chapter graphs (ch1..ch10) live in `backend/src/llm/graphs/gamified-graphs/`.
  - Graphs emit custom chapter completion events, mapped to `COMPLETE` in `llm.service.ts`.
  - `backend/src/game/game.service.ts` handles unlock/medal/points/journal persistence before completion is surfaced.
  - Frontend game UI (`game-chat.component.ts` -> `game.component.ts`) handles completion popups and chapter navigation.

- LLM subsystem boundary:
  - `backend/src/llm/llm.service.ts` owns graph selection/invocation (`invokeQnA`, `invokeGamified`, `invokeScript`).
  - Vector store + checkpointer are initialized in `backend/src/llm/graphs/llm.ts`.

## Key conventions in this codebase

- API response shape is standardized to `{ message, data }` by `TransformResponseInterceptor`. Frontend DTOs expect this (`ApiResponse<T>`).
- Use `@RequestUserId()` in controllers instead of manually extracting `req.user`.
- JWT extraction supports both `Authorization: Bearer` and query param `?token=`; query token is required for SSE EventSource flows.
- TypeORM uses snake_case naming strategy (`backend/src/config/database.ts`).
- Chat/game conversation histories are persisted as JSON `thread` arrays; transient `ai-chunk` entries are filtered before persistence.
- Chapter completion behavior is graph-driven; for gamified chapter-end UX changes, update both graph flow and frontend completion handling.
- Frontend game chapter changes should go through `GameComponent.onIndexChange(...)` (stepper-equivalent behavior).

## Repository-specific gotchas

- `frontend/angular.json` references `src/environments/environment.production.ts`, but this file is not present. If production build fails, use development config for local validation.
- Existing tests are mostly scaffold-level; behavior changes usually require targeted tests near the affected feature.
