# Technology stack

| Layer | Choice | Same as |
|---|---|---|
| Runtime, package manager, scripts | Bun 1.5 | all siblings |
| Language | TypeScript 7 (`@typescript/native`), 6 API for tools | iCTRL |
| API | Express 5 | iCTRL |
| Validation | zod 4 | all siblings |
| Database | PostgreSQL 19, Drizzle ORM 0.45, postgres.js | all siblings |
| Sign-in | Better Auth 1.7 | all siblings |
| Jobs | pg-boss 12 | Waycheck |
| Web | React 19, Vite 8, react-router 8, TanStack Query 5 | iCTRL |
| UI | Mantine 9, lucide-react, Outfit and JetBrains Mono (self-hosted) | iCTRL, Waycheck |
| Languages | i18next, react-i18next | iCTRL |
| Tests | Vitest 5, Playwright | iCTRL |
| Containers | Kiri | all siblings |

Specific to WrenchIO: `pdfmake` (work order report), `papaparse` (CSV), `ldapts` (LDAP), `leaflet`
(maps, OpenStreetMap tiles), `html5-qrcode` and `qrcode.react` (scan and labels). Bun itself provides
password hashing, the S3 client and image re-encoding.

Versions are the latest stable releases that are at least one day old (`minimumReleaseAge` in
`bunfig.toml`). `react-router` 8 is newer than the siblings' 7.
