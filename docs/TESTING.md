# Testing

| Command | What it runs |
|---|---|
| `bun run typecheck` | TypeScript for the web app and the server. |
| `bun run lint` | ESLint. |
| `bun run test` | Vitest: unit tests beside the code and integration tests in `tests/integration/`. |
| `bun run build` | Production web build. |
| `bun run docs:check` | Markdown style and links. |
| `bun run check` | All of the above. |
| `bun run e2e` | Playwright browser tests in `tests/e2e/`. |

## Services

Integration and browser tests need PostgreSQL and MinIO:

```bash
kiri compose up -d db minio
export TEST_DATABASE_URL=postgresql://wrenchio:<password>@127.0.0.1:5440/wrenchio
bun run test
bun run e2e
```

The tests create their own databases on that server, so the account must be allowed to create
databases. They never touch the database named in the address. Without `TEST_DATABASE_URL` the
integration tests are skipped, so a green run without it proves much less.

| Variable | Default | Meaning |
|---|---|---|
| `TEST_DATABASE_URL` | none | Server for test databases. |
| `TEST_S3_ENDPOINT` | `http://localhost:9010` | Storage for tests. |
| `TEST_S3_BUCKET`, `TEST_S3_ACCESS_KEY_ID`, `TEST_S3_SECRET_ACCESS_KEY` | development values | Storage account. |
| `TEST_LDAP_URL`, `TEST_LDAP_BASE_DN`, `TEST_LDAP_ADMIN_DN`, `TEST_LDAP_ADMIN_PASSWORD` | none | A directory server; LDAP tests are skipped without it. |

The browser tests build the app and start their own server on port 3299. Install the browser once with
`bunx playwright install chromium`.

## Not covered by tests

A real identity provider (tests use a mock), a real reCAPTCHA key, a real SMTP provider, a
production LDAP directory and the 100 MB limit on a whole upload request.
