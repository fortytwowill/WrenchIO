import type { NextFunction, Request, Response } from "express";
import { config } from "../config.ts";

const storage = config.S3_PUBLIC_ENDPOINT ? new URL(config.S3_PUBLIC_ENDPOINT).origin : "";
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://tile.openstreetmap.org ${storage}`.trim(),
  "font-src 'self' data:",
  "connect-src 'self'",
  `media-src 'self' blob: ${storage}`.trim(),
  "worker-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");
const https = config.APP_URL.startsWith("https:");

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.set({
    "content-security-policy": CSP,
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(self), microphone=(), geolocation=(self)",
    ...(https ? { "strict-transport-security": "max-age=31536000; includeSubDomains" } : {}),
  });
  // Routes match in any case, so this must too.
  if (req.path.toLowerCase().startsWith("/api/")) res.set("cache-control", "no-store");
  next();
}
