# web: new front end in the sibling-project stack

React 19, Mantine 9, TanStack Query, react-router 7, Vite 8, Bun. It replaces `frontend/` (React 17, MUI).
It talks to the Atlas Java API (license checks removed in this fork) through `/api/`. AGPL-3.0, like the rest of this repository.

## Run

```bash
# once: a throwaway signing key for the local API (the API wants base64)
echo "JWT_SECRET_KEY=$(openssl rand -base64 64 | tr -d '\n')" > ../dev/.env
kiri compose -f ../dev/compose.yaml up -d --build     # API on :8090, Postgres :5440, MinIO :9010
bun install && bun run dev                    # http://localhost:5190
bun run typecheck && bun run test && bun run build
```

The API refuses browser requests from any other address than `PUBLIC_FRONT_URL` (`http://localhost:5190` in
the dev compose). In production serve this app and `/api/` from one address and set that variable to it.

## Deploy

The root `docker-compose.yml` builds this folder into an image and serves it with the API:
`kiri compose up -d --build`. Addresses the API writes into emails (`/app/...`, `/account/...`) are redirected by
`src/modules/auth/legacy.ts`. Single sign-on is not supported by this app yet.

## Offline

The built app installs on a phone and opens with no signal. Records already viewed stay readable.
Work order status changes and comments made offline are queued and sent later. Everything else needs a
connection. The queue is lost if the sign-in expires before the phone reconnects.

## Adding a module

Create `src/modules/<name>/` with:

- `index.tsx`: default export a `ModuleDef` (`src/app/modules.ts`). It is picked up automatically.
- `locales.ts`: default export `{ en, fr }`. The i18n namespace is the folder name.

Use the shared pieces: `api/hooks.ts`, `components/` (DataList, PageHeader, FormModal, ConfirmButton,
EntitySelect, Files, Field, States), `app/auth.tsx` for permissions, `models/` for API types.
`API.md` lists every endpoint.
