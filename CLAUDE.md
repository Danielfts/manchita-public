# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repo shape

Monorepo with two apps and no shared root package.json:
- `backend/` — NestJS 11 API (TypeORM + PostgreSQL/pgvector, LangChain/LangGraph)
- `frontend/` — Angular 17 SPA (Bootstrap + ng-bootstrap, Angular Material, DOMPurify/marked for rendering LLM output)

Run all commands from inside `backend/` or `frontend/` respectively — there is no top-level install script. There is a top-level build: `npm run build` at the repo root builds both apps in sequence (`npm --prefix backend run build` then `npm --prefix frontend run build`); it assumes dependencies are already installed in each app.

## Commands

### Backend (`backend/`)
- Install: `npm install`
- Dev server (watch mode): `npm run start:dev`
- Build: `npm run build`
- Lint (auto-fix): `npm run lint`
- Unit tests: `npm run test`
- Single unit test file: `npm run test -- app.controller.spec.ts`
- E2E tests: `npm run test:e2e`
- Single e2e test file: `npm run test:e2e -- test/app.e2e-spec.ts`
- Local Postgres/pgvector via Docker: `backend/standalone-db.sh` (and `backend/nuke-standalone-db.sh` to reset)
- Seed/reset SQL lives in `backend/sql/`. Fresh-install seeds (bare INSERTs, not re-runnable): `populate.sql`, `populate-chapters.sql`, `populate_medals.sql`. Idempotent scripts, safe against a database that already has data: `activity-views.sql`, `story2-schema.sql`, `populate-chapters-story2.sql`, `populate-medals-story2.sql`, `backfill-story2-unlock.sql`, `backfill-story2-chats.sql`, `fix-chapter-typos.sql`, `update-chapter-images-story2.sql`. Housekeeping: `truncate.sql`, `nuke.sql`, `delete_user.sql`. There is no schema baseline in the repo; to capture one, `pg_dump --schema-only` against the target database.
- Required env vars are validated by Joi in `backend/src/config/configuration.ts`; templates at `.env.template` (root) and `backend/.env.template`

### Frontend (`frontend/`)
- Install: `npm install`
- Dev server: `npm start` (serves at `http://localhost:4200`)
- Build (default): `npm run build`
- Build (development config — useful in this repo, see gotcha below): `npm run build -- --configuration development`
- Unit tests: `npm test`
- Single test file: `npm test -- --watch=false --include=src/app/path/to/file.spec.ts`

## Core data flow

- Login is `POST /api/auth/login` (public via `@SkipJwt` in `backend/src/app.controller.ts`); frontend stores `access_token` in `localStorage` via `frontend/src/app/services/auth.service.ts`.
- Backend boots in `backend/src/main.ts` with a global `/api` prefix, global `ValidationPipe`, CORS restricted to `ALLOWED_ORIGIN`, and a global `NotFoundFilter` that converts TypeORM `EntityNotFoundError` into 404s.
- `backend/src/app.module.ts` wires the cross-cutting concerns as global providers: `JwtAuthGuard` + `RolesGuard` (both `APP_GUARD`) and `TransformResponseInterceptor` (`APP_INTERCEPTOR`).
- Most API responses are wrapped as `{ message, data }` by `TransformResponseInterceptor` (`backend/src/interceptors/response.interceptor.ts`), matching `ApiResponse<T>` in `frontend/src/app/domain/api-response.dto.ts`. Frontend services generally unwrap `.data`.
- JWT is accepted from either the `Authorization: Bearer` header or a `?token=` query param (`backend/src/auth/strategies/jwt.strategy.ts`); the query param exists specifically so SSE `EventSource` clients (which can't set headers) can authenticate. Don't remove `ExtractJwt.fromUrlQueryParameter('token')` unless frontend SSE auth is redesigned alongside it.
- Streaming chat/game endpoints (`backend/src/chats/chats.controller.ts`, `backend/src/game/game.controller.ts`) emit SSE chunks and terminate the stream with a literal `"END"` sentinel event. The frontend SSE parser lives in `frontend/src/app/services/chat.service.ts`.
- Frontend routing is centralized in `frontend/src/app/app.routes.ts` (auth-protected shell + game/chat/journal flows).
- Journals live in the `journal` JSONB column of `game` (one key per chapter index), so "a journal" is always scoped to a game, not to a user. Users read their own through `GET /api/games`; ROOT/ADMIN browse other people's through `GET /api/games/journals` and `GET /api/games/journals/:gameId` (`backend/src/game/game.service.ts`). Visibility is **strictly lower rank** — ROOT sees ADMIN and USER, ADMIN sees only USER, nobody sees their own rank — and the actor's role is read from the database, not the JWT, so a demotion takes effect immediately. The frontend pages are `user-journals` (list, under `frontend/src/app/components/user-admin/`) and `JournalDetailComponent` in `adminView` mode (declared via route `data`).
- That rank rule lives in one place, `SupervisionService` (`backend/src/user/supervision.service.ts`), and every cross-user read goes through it: journals, AI conversations and Excel reports. Content the actor may not read 404s rather than 403s. Modules that use it register it as a provider next to `TypeOrmModule.forFeature([User, ...])`.
- ROOT/ADMIN also browse other people's AI conversations: `GET /api/chats/conversations[/:chatId]` (QnA) and `GET /api/games/conversations[/:gameId[/chats/:chatId]]` (game attempts), declared before the parameterised routes. Message counts only include non-empty `human`/`ai` entries (`backend/src/chats/thread.utils.ts`, with a SQL twin), and a game "attempt" number is its creation-order position within the chapter — the same numbering the student's attempt dropdown shows. The frontend is `user-conversations` (list with QnA/game tabs) and `ConversationViewerComponent` (read-only, laid out like the student's sidebar, story tabs, chapter stepper and attempt dropdown; route `data.conversationKind`).
- Excel downloads are built server-side by `backend/src/reports/` (exceljs, streamed): `GET /api/reports/journals[/:gameId]` and `GET /api/reports/conversations[/chats/:chatId | /games/:gameId[/chats/:chatId]]`, where the bulk routes take an optional `?userId=`. Every workbook opens with an "Información" sheet explaining it; timestamps are shifted to `America/Bogota`, and journal chapter titles come from the `chapter` table (story 2 journal keys are indexes 11–20). The frontend fetches them as blobs through `frontend/src/app/services/report.service.ts`.

## Activity tracking

- Time-on-task is measured by heartbeats from the browser, not by API traffic. `ActivityTrackingService` (`frontend/src/app/services/activity-tracking.service.ts`) POSTs `/api/activity/view-ping` every 30s while the tab is visible, on every `NavigationEnd`, and on every `visibilitychange`. The backend credits the *elapsed time between pings*, so changing the heartbeat interval changes the resolution of the measurement but neither the stored totals nor the number of rows.
- Which screen a ping belongs to comes from `AppView`, defined twice and kept in sync by hand: `backend/src/activity/app-view.ts` and `frontend/src/app/domain/app-view.ts`. View ids are **append-only** — they are stored verbatim, so renaming one orphans existing rows. The frontend maps routes to views in `ROUTE_VIEWS` (first match wins, `*` is one segment, `**` is the rest); a route that matches nothing is simply not tracked, which is how `/login` stays out.
- Navigating away pings the view being *left* before the new one. Without that flush a visit shorter than one heartbeat would record zero seconds — which is most visits, now that every screen is tracked.
- `ActivityService` (`backend/src/activity/activity.service.ts`) keeps one row per continuous visit: a ping within 5 minutes of a row's `lastSeenAt` extends it, a longer gap opens a new row. Full per-session detail is deliberate and **not yet size-bounded** — there is no retention or rollup. If the table outgrows the VM, the options are daily buckets keyed on `(user, view, day)`, or a prune/rollup job; the summary endpoint already aggregates in SQL, so either change is confined to `recordPing` plus a migration.
- Cross-user reads (`GET /api/activity/summary/user?userId=`) go through `SupervisionService` like every other supervised read, so a target outside the actor's rank 404s rather than 403s.
- Two tables are **frozen archives** — no code reads or writes them, and both entities stay declared only so `synchronize` (on whenever `NODE_ENV=development`) cannot drop them. Do not delete `backend/src/session/entities/session.entity.ts` or the legacy `mode` column on `ViewActivitySession`; do not "clean up" the `SessionEntity` entry in `AppModule`'s `TypeOrmModule.forFeature`. `session` holds what the retired request-driven interceptor recorded; `mode` holds the three pre-view values, mapped onto view ids by `backend/sql/activity-views.sql`.
- Schema changes do **not** reach a `NODE_ENV=production` server on their own — `synchronize` is off there and no migration runner is wired up (`backend/src/database/migrations/` holds one orphan file, there is no `DataSource` and no npm script). Ship DDL as an idempotent script in `backend/sql/` and run it by hand, as `activity-views.sql` does.

## LLM and gamified-chapter subsystem

- `LlmService` (`backend/src/llm/llm.service.ts`) is the boundary for all LLM work: RAG loading, graph selection, and invocation (`invokeQnA`, `invokeGamified`, `invokeScript`).
- Vector store (PGVector) and the LangGraph Postgres checkpointer are constructed in `backend/src/llm/graphs/llm.ts`.
- Each gamified chapter (ch1–ch10) is its own LangGraph flow under `backend/src/llm/graphs/gamified-graphs/`, sharing `graph-state.ts` (state annotation), `system-prompt.ts`, `journal-extractor.ts`, and `final-continue-confirmation.ts`.
- A completed chapter graph emits `{ type: 'COMPLETE', journalData }`; `LlmService` maps this to a `COMPLETE` event, and `backend/src/game/game.service.ts` then handles chapter unlock, medal award, points, and merging `journalData` into the journal JSONB column — all before completion is surfaced to the client.
- Frontend game UI (`game-chat.component.ts` → `game.component.ts`) handles the completion popup and chapter navigation; chapter-index changes should go through `GameComponent.onIndexChange(...)`. If you change chapter-completion behavior, update both the graph flow and this frontend handling together.

## Conventions that differ from framework defaults

- Use the `@RequestUserId()` decorator (`backend/src/shared/decorators/request-user-id.decorator.ts`) in controllers instead of manually reading `req.user`.
- TypeORM column/table naming is snake_case via a custom `SnakeNamingStrategy` (`backend/src/config/database.ts`), not the default.
- Chat and game conversation histories are persisted as JSON `thread` arrays (`backend/src/chats/entities/chat.entity.ts`, `backend/src/game/entities/game-chat.entity.ts`); transient `ai-chunk` streaming entries are filtered out before persisting.
- Service methods generally use `findOneByOrFail`/`findOneOrFail` and rely on the global `NotFoundFilter` to turn misses into 404s, rather than manual `NotFoundException` throws.
- `backend/src/medal/medal.module.ts` uses `imports: [Medal, UsersMedals]` directly instead of the standard `TypeOrmModule.forFeature([...])` pattern — don't copy this pattern into new modules, but don't "fix" it as a drive-by either.

## Versioning

- The repo has a single, repo-wide semver tracked in the root `package.json` (not per-app — `backend/package.json` and `frontend/package.json` versions are independent and not kept in sync with it). This matches how the app ships: the backend serves the built frontend as static files (`ServeStaticModule` in `backend/src/app.module.ts`), so there is one deployable artifact.
- Releases are cut locally with `commit-and-tag-version` (a maintained fork of the now-deprecated `standard-version`) from the repo root: `npm run release`. It bumps the version in `package.json`, regenerates `CHANGELOG.md` from commits since the last tag, commits both, and creates a local git tag — then push with `git push --follow-tags origin main`.
- Requires commit messages to follow [Conventional Commits](https://conventionalcommits.org) (`feat:`, `fix:`, `chore:`, etc.) — the changelog and version bump (major/minor/patch) are derived from them.

## Gotchas

- Existing backend/frontend tests are mostly scaffold-level (`*.spec.ts` stubs). Behavior changes usually need targeted tests added near the changed module rather than relying on existing coverage.
