# WrenchIO project instructions

Self-hosted maintenance management (CMMS). One Bun package: Vite/React web app in `src/`, Express API in
`server/`, PostgreSQL 19, object storage (S3 API). Family member of iCTRL, Waycheck and SafeOps: follow
their conventions, iCTRL first.

## Read order

1. `GLOSSARY.md`: use its words exactly.
2. `SPEC.md`: what the product does.
3. `docs/adr/`: decisions already made. Do not reverse one without asking.
4. The area document you touch: `docs/BACKEND.md`, `docs/FRONTEND.md`, `docs/DATABASE.md`, `docs/TESTING.md`.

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
- No user-visible literal strings. Web: `src/modules/<name>/locales.ts`. Server:
  `server/i18n/messages/<area>.ts`. Always all of `en-CA`, `fr-CA`, `es-419`. Canadian spelling.
- Validate at the boundary with zod. Throw `HttpError` with a message key, never a sentence.
- Format dates, numbers, money and sizes with `src/lib/format.ts`.
- Secrets come from the environment through `server/config.ts`. Never commit `.env`.
- Migrations are generated, reviewed and committed. Never edit one that has shipped.
- Feature branches and pull requests; no direct commits to `main`.
