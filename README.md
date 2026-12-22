<!-- markdownlint-disable MD033 MD041 -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/wrenchio-logo-dark.svg" />
    <img src=".github/assets/wrenchio-logo.svg" alt="WrenchIO" width="644" />
  </picture>
</p>
<p align="center">
  <img src=".github/assets/wrenchio-banner.jpg" alt="WrenchIO: maintenance management on your own servers. A maintenance technician tightens a pipe flange with a wrench." />
</p>
<!-- markdownlint-enable MD033 MD041 -->

# WrenchIO

Self-hosted maintenance management: work orders, preventive maintenance, assets, locations, meters,
parts, purchasing, vendors, requests from a public portal, and reports. Installs on a phone and keeps
working with no signal. English (Canada), French (Canada) and Spanish (Latin America).

WrenchIO is a fork of [Atlas CMMS](https://github.com/Grashjs/cmms), licensed [AGPL-3.0](LICENSE).
See [NOTICE](NOTICE).

## Run it

Needs [Kiri](https://runkiri.com/) and [Bun](https://bun.sh) 1.5.

```bash
cp .env.example .env      # then fill in the required values
kiri compose up -d --build
```

Open `APP_URL`, sign up, and the first account becomes your company's administrator.

## Develop

```bash
cp .env.example .env      # set APP_URL=http://localhost:5190 and the password in DATABASE_URL
kiri compose up -d db minio mailpit
bun install
bun run db:migrate
bun run dev               # web http://localhost:5190, API http://localhost:3201
```

`bun run check` runs the type check, lint, tests, build and documentation checks.

## Coming from Atlas CMMS

Existing data moves over with `scripts/upgrade-from-atlas.sh`. Read
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#upgrading-from-atlas-cmms) first: passwords and API keys keep
working, several settings were renamed, and the mobile app is gone.

## Documentation

| Document | What it covers |
|---|---|
| [SPEC.md](SPEC.md) | What the product does |
| [GLOSSARY.md](GLOSSARY.md) | Words used in code and screens |
| [AGENTS.md](AGENTS.md) | Rules for people and coding agents working here |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Processes, folders, request flow |
| [docs/TECH-STACK.md](docs/TECH-STACK.md) | Dependencies and why |
| [docs/BACKEND.md](docs/BACKEND.md) | Server conventions |
| [docs/FRONTEND.md](docs/FRONTEND.md) | Web app conventions, design, languages |
| [docs/DATABASE.md](docs/DATABASE.md) | Schema, migrations, backups |
| [docs/API.md](docs/API.md) | HTTP API |
| [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) | Every setting |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Deploy, back up, upgrade, roll back |
| [docs/TESTING.md](docs/TESTING.md) | Test lanes |
| [docs/MIGRATION.md](docs/MIGRATION.md) | Move from Atlas CMMS: checklist, removed and changed behaviour |
| [docs/adr/](docs/adr/) | Decisions and their reasons |
| [SECURITY.md](SECURITY.md) | Reporting and known risks |
