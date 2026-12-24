# Build stage: every dependency, then the web app into dist/.
FROM oven/bun:1.5.0-alpine AS builder
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

# Runtime stage: production dependencies, the built web app and the server source.
# Bun runs the TypeScript server directly, so there is no server compile step.
FROM oven/bun:1.5.0-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile --production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
# The server shares the language list with the web app.
COPY --from=builder /app/src/i18n/locales.ts ./src/i18n/locales.ts
USER bun
EXPOSE 3201
# Migrations run first; they are a no-op when the database is current.
CMD ["sh", "-c", "bun server/db/migrate.ts && exec env -u MIGRATION_DATABASE_URL -u POSTGRES_PASSWORD bun server/index.ts"]
