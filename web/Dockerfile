# Builds the web app and serves it as static files. The API is reached through /api/ on the same
# address (see ../nginx.conf), so nothing about the server is baked into the build.
FROM oven/bun:1.5.0-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM nginx:1.31.9-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
