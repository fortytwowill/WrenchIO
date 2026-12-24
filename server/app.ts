import compression from "compression";
import cors from "cors";
import express, { type Express, type NextFunction, type Request, type Response, type Router } from "express";
import { toNodeHandler } from "better-auth/node";
import { resolve } from "node:path";
import { config, isProduction, trustedOrigins } from "./config.ts";
import { auth } from "./auth/auth.ts";
import { systemScope, withScope } from "./db/scope.ts";
import { limitPublicRead, requireActor } from "./auth/require-actor.ts";
import { limitAuthBody } from "./lib/auth-body-limit.ts";
import { clientIp, trustProxySetting } from "./lib/client-ip.ts";
import { errorHandler, HttpError, notFound } from "./lib/errors.ts";
import { tryConsume } from "./lib/rate-limit.ts";
import { rejectNulBytes } from "./lib/nul-byte-guard.ts";
import { createOriginGuard } from "./lib/origin-guard.ts";
import { securityHeaders } from "./lib/security-headers.ts";
import { storageProxy } from "./lib/storage-proxy.ts";

interface RouteModule {
  router?: Router;
  publicRouter?: Router;
}

async function rateLimitActor(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (config.RATE_LIMIT_ENABLED !== "false" && !(await tryConsume("authenticated", `user:${req.actor!.id}`))) {
    throw new HttpError(429, "errors.tooManyRequests");
  }
  next();
}

async function routeModules(): Promise<RouteModule[]> {
  const dir = new URL("./routes/", import.meta.url).pathname;
  const files = [...new Bun.Glob("**/*.ts").scanSync(dir)]
    .filter((f) => !f.endsWith(".test.ts") && !f.split("/").pop()!.startsWith("."))
    .sort();
  return Promise.all(files.map((file) => import(/* @vite-ignore */ `./routes/${file}`) as Promise<RouteModule>));
}

export async function createApp(): Promise<Express> {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxySetting());
  app.use(securityHeaders);
  app.use(compression());
  app.get("/health-check", limitPublicRead, (_req, res) => void res.json({ success: true, message: "Service is up and running" }));
  app.use("/storage", limitPublicRead, storageProxy);
  app.use("/api", cors({ origin: trustedOrigins, credentials: true }));
  app.use("/api", createOriginGuard(trustedOrigins));

  const modules = await routeModules();
  const json = express.json({ limit: "2mb" });
  // Better Auth reads the raw body, so it comes before any JSON parser.
  app.use("/api/auth", limitAuthBody, clientIp);
  const authHandler = toNodeHandler(auth);
  app.all(
    /^\/api\/auth\/(sign-in|sign-out|callback|oauth2|error|get-session|request-password-reset|reset-password|verify-email)(\/.*)?$/,
    (req, res, next) => {
      // Better Auth resolves dot segments, so a path that changes when resolved could reach any of its routes.
      if (new URL(req.url, "http://local").pathname !== req.path) return next();
      // Sign-in works across companies, and so do the hooks it runs.
      return withScope(systemScope, () => authHandler(req, res));
    },
  );
  for (const m of modules) if (m.publicRouter) app.use("/api", json, rejectNulBytes, m.publicRouter);

  app.use("/api", requireActor, rateLimitActor, json, rejectNulBytes);
  for (const m of modules) if (m.router) app.use("/api", m.router);
  app.use("/api", () => {
    throw notFound();
  });

  if (isProduction) {
    const dist = resolve(import.meta.dirname, "../dist");
    app.use("/static", express.static(`${dist}/static`, { immutable: true, maxAge: "1y", fallthrough: false }));
    app.use(express.static(dist, { setHeaders: (res) => res.setHeader("cache-control", "no-cache") }));
    app.get(/.*/, (_req, res) => res.set("cache-control", "no-cache").sendFile(`${dist}/index.html`));
  }

  app.use(errorHandler);
  return app;
}
