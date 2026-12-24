# WrenchIO project instructions

Self-hosted maintenance management (CMMS). One Bun package: Vite/React web app in `src/`, Express API in
`server/`, PostgreSQL 19, object storage (S3 API). Family member of iCTRL, Waycheck and SafeOps: follow
their conventions, iCTRL first.

## Source of truth

Six files in `docs/planning/` describe the app. Read the matching one before a change:

- `docs/planning/PRD.md`: before adding, changing or removing a feature.
- `docs/planning/TRD.md`: before changing the stack, architecture, hosting or an integration.
- `docs/planning/FLOW.md`: before changing a screen, a route or what a click does.
- `docs/planning/DESIGN-BRIEF.md`: before changing how something looks.
- `docs/planning/BACKEND-SCHEMA.md`: before changing a table, a role or an access rule.
- `docs/planning/IMPLEMENTATION-PLAN.md`: before choosing what to build, or saying what is built.

Rules:

- Update the matching file in the same pull request as the change.
- If a file and the code disagree, the code is what runs: say so and fix the file.
- Build status lives only in `docs/planning/IMPLEMENTATION-PLAN.md`.

## Read order

1. `GLOSSARY.md`: use its words exactly.
2. The matching file in `docs/planning/`: see above.
3. `docs/adr/`: decisions already made. Do not reverse one without asking.
4. The how-to for the area you touch: `docs/BACKEND.md`, `docs/FRONTEND.md`, `docs/TESTING.md`.

## Commands

```bash
bun run dev           # web and API
bun run db:generate   # after editing server/db/schema.ts
bun run db:migrate
bun run typecheck
bun run lint
bun run test          # set TEST_DATABASE_URL to include the integration tests
bun run e2e
bun run build
bun run check         # everything above except e2e, plus docs
```

## Rules

- Bun only: no npm, pnpm or yarn. A new release waits a day before it can be installed (`bunfig.toml`).
- Containers run on Kiri (`kiri compose …`), never Docker Desktop, Colima or OrbStack.
- Every query on company data is limited to the actor's company (`server/lib/tenant.ts`), and every id a
  request body points at is checked with `assertRefs`. A new endpoint needs a cross-company test.
- PostgreSQL row-level security backs this up (ADR 0010). A new table needs a rule in `server/db/rls.ts`.
  Code outside a signed-in request needs a scope from `server/db/scope.ts`; `systemDb` is only for sign-in,
  global uniqueness, system tables and jobs. Never add a `USING (true)` policy to a company table.
- No user-visible literal strings. Web: `src/modules/<name>/locales.ts`. Server:
  `server/i18n/messages/<area>.ts`. Always all of `en-CA`, `fr-CA`, `es-419`. Canadian spelling.
- Validate at the boundary with zod. Throw `HttpError` with a message key, never a sentence.
- Format dates, numbers, money and sizes with `src/lib/format.ts`.
- Secrets come from the environment through `server/config.ts`. Never commit `.env`.
- Migrations are generated, reviewed and committed. Never edit one that has shipped.
- Feature branches and pull requests; no direct commits to `main`.
