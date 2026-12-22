# 0001. One Bun package: Vite SPA and Express API

Status: accepted, 2026-12-22.

The siblings use either a Vite SPA with Express (iCTRL) or Next.js (Waycheck, SafeOps). WrenchIO takes
iCTRL's shape. Offline use needs the whole app cached on the phone, which a single-page app does simply,
and the API is also used by integrations with API keys, so it is a separate HTTP surface anyway.

One `package.json`, `src/` for the web app, `server/` for the API, one container serving both and the
file links. Bun is runtime, package manager and script runner. TypeScript 7 is installed as
`@typescript/native` with the TypeScript 6 API aliased as `typescript`, as in iCTRL, because lint tools
do not support the version 7 API yet.
